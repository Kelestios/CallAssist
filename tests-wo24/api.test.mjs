import { pathToFileURL } from 'node:url';
/* WO37 API tests: the EXACT production worker-api.js router driven over a D1-compatible
   shim backed by a real local libSQL file (temp DB). Covers the retired legacy routes,
   username claim + recovery-code sign-in, session-derived scoring, atomic idempotent
   opens, public board/rank allowlists, the Manila week bucket, and strict field audits. */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { apiRouter, _resetSchemaFlag, ensureSchema, weekStart, WEEK_MS, SCORE_COOKIE, sha256Hex, normCode } from '../worker-api.js';
import { d1Shim } from '../server/d1-shim.mjs';

const dbFile = path.join(os.tmpdir(), 'wo37-api-' + Date.now() + '.db');
const env = { DB: d1Shim(pathToFileURL(dbFile).href) };

async function call(method, url, body, headers) {
  const request = new Request('http://localhost' + url, {
    method, headers: headers || {},
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body))
  });
  const resp = await apiRouter(request, env);
  const text = await resp.text();
  return { statusCode: resp.status, body: text, setCookie: resp.headers.get('set-cookie') || '', get json() { return JSON.parse(text); } };
}
const q = async (sql, ...args) => (await env.DB.prepare(sql).bind(...args).all()).results;
const q1 = async (sql, ...args) => await env.DB.prepare(sql).bind(...args).first();
const sidOf = sc => { const m = new RegExp(SCORE_COOKIE + '=([a-f0-9]*)').exec(sc); return m ? m[1] : ''; };
const clearWindows = () => env.DB.prepare("DELETE FROM rate_limits WHERE key LIKE 'sb-%'").run();
const J = { 'content-type': 'application/json' };
async function claim(username) {
  await clearWindows();
  const r = await call('POST', '/api/score/claim', { username }, J);
  assert.equal(r.statusCode, 200, r.body);
  return { username: r.json.username, code: r.json.recoveryCode, csrf: r.json.csrfToken, cookie: SCORE_COOKIE + '=' + sidOf(r.setCookie), sid: sidOf(r.setCookie), setCookie: r.setCookie };
}
const hdr = (s, csrf) => ({ ...J, cookie: s.cookie, 'x-csrf-token': csrf === undefined ? s.csrf : csrf });
const eid = () => 'evt_' + Math.random().toString(36).slice(2, 14);

before(async () => { _resetSchemaFlag(); await ensureSchema(env.DB); });
after(async () => { await env.DB.close(); try { fs.unlinkSync(dbFile); } catch {} });

test('legacy surface retired: handoff/leaderboard/script/publish/auth all 410, no legacy reads or writes', async () => {
  for (const [m, p] of [['POST', '/api/handoff'], ['GET', '/api/leaderboard?campaign=agent1'], ['GET', '/api/script?id=vanything'], ['POST', '/api/publish'], ['POST', '/api/auth/login'], ['POST', '/api/auth/logout'], ['GET', '/api/auth/me']]) {
    const r = await call(m, p, m === 'POST' ? {} : undefined, J);
    assert.equal(r.statusCode, 410, p); assert.equal(r.json.error, 'retired');
  }
  // legacy tables remain untouched (no writes happened)
  assert.equal(Number((await q1('SELECT COUNT(*) c FROM script_versions')).c), 0);
  assert.equal(Number((await q1('SELECT COUNT(*) c FROM handoff_events')).c), 0);
  assert.equal(Number((await q1('SELECT COUNT(*) c FROM leaderboard_entries')).c), 0);
});

test('claim: unique case-insensitive username, one-time code, strict response allowlist, session cookie', async () => {
  const s = await claim('SolarSam');
  assert.ok(/^[A-HJ-KM-NP-Z2-9]{4}(-[A-HJ-KM-NP-Z2-9]{4}){5}$/.test(s.code));
  assert.match(s.setCookie, /HttpOnly/); assert.match(s.setCookie, /SameSite=Lax/);
  // response allowlist: ONLY username, recoveryCode, csrfToken, expiresAt
  const r = await call('POST', '/api/score/claim', { username: 'OtherNick' }, J);
  assert.deepEqual(Object.keys(r.json).sort(), ['csrfToken', 'expiresAt', 'recoveryCode', 'username']);
  // taken — case-insensitive
  const dup = await call('POST', '/api/score/claim', { username: 'solarsam' }, J);
  assert.equal(dup.statusCode, 409); assert.equal(dup.json.error, 'username-taken');
  // invalid: email-like / short / charset (clear the shared per-IP claim window first)
  await clearWindows();
  for (const bad of ['a@b.com', 'ab', 'has space', 'x'.repeat(25), 'dots.name']) {
    const r2 = await call('POST', '/api/score/claim', { username: bad }, J);
    assert.equal(r2.statusCode, 400, bad); assert.equal(r2.json.error, 'username-invalid');
  }
  // DB stores only the verifier, never the raw code; account id is opaque
  const row = await q1('SELECT * FROM score_accounts WHERE username_key=?', 'solarsam');
  assert.equal(row.code_hash, await sha256Hex(normCode(s.code)));
  assert.ok(!JSON.stringify(row).includes(normCode(s.code)));
  assert.match(row.id, /^a[a-f0-9]{32}$/);
});

test('signin: username alone never signs in; the code recovers the SAME account; wrong code opaque 401', async () => {
  const s = await claim('RecoverMe');
  const acctBefore = await q1('SELECT id FROM score_accounts WHERE username_key=?', 'recoverme');
  await clearWindows();
  assert.equal((await call('POST', '/api/score/signin', { username: 'RecoverMe' }, J)).statusCode, 401); // no code
  assert.equal((await call('POST', '/api/score/signin', { username: 'RecoverMe', code: 'AAAA-AAAA-AAAA-AAAA-AAAA-AAAA' }, J)).statusCode, 401);
  assert.equal((await call('POST', '/api/score/signin', { username: 'ghost-user', code: s.code }, J)).statusCode, 401);
  // correct code, normalized (lowercase, no dashes) → same account
  const ok = await call('POST', '/api/score/signin', { username: 'recoverme', code: normCode(s.code).toLowerCase() }, J);
  assert.equal(ok.statusCode, 200); assert.equal(ok.json.username, 'RecoverMe');
  assert.deepEqual(Object.keys(ok.json).sort(), ['csrfToken', 'expiresAt', 'username']); // never the code again
  const sess = await q1('SELECT account_id FROM score_sessions WHERE id=?', await sha256Hex(sidOf(ok.setCookie)));
  assert.equal(sess.account_id, acctBefore.id);
});

test('open: session-derived account, atomic idempotent +1, replays never increment, extra fields ignored', async () => {
  const s = await claim('Counter');
  const e1 = eid();
  const r1 = await call('POST', '/api/score/open', { eventId: e1 }, hdr(s));
  assert.equal(r1.statusCode, 200); assert.equal(r1.json.counted, true);
  assert.equal(r1.json.weekOpens, 1); assert.equal(r1.json.allOpens, 1);
  assert.deepEqual(Object.keys(r1.json).sort(), ['allOpens', 'counted', 'weekOpens']);
  // same id replay → counted false, totals unchanged
  const r2 = await call('POST', '/api/score/open', { eventId: e1 }, hdr(s));
  assert.equal(r2.json.counted, false); assert.equal(r2.json.allOpens, 1);
  assert.equal(Number((await q1('SELECT COUNT(*) c FROM score_events')).c), 1);
  // a later deliberate open (new id) counts again
  const r3 = await call('POST', '/api/score/open', { eventId: eid() }, hdr(s));
  assert.equal(r3.json.counted, true); assert.equal(r3.json.allOpens, 2);
  // excluded fields are IGNORED, never stored; account comes from the session only
  const other = await claim('Intruder');
  const r4 = await call('POST', '/api/score/open', { eventId: eid(), accountId: 'a' + '0'.repeat(32), username: 'Counter', content: { script: 'SECRET' }, email: 'x@y.z', campaignKey: 'agent1' }, hdr(other));
  assert.equal(r4.json.counted, true); assert.equal(r4.json.allOpens, 1); // counted for Intruder, not Counter
  const evRow = await q1('SELECT * FROM score_events ORDER BY created_at DESC LIMIT 1');
  assert.deepEqual(Object.keys(evRow).sort(), ['account_id', 'created_at', 'event_id', 'week_start']);
  assert.equal(evRow.account_id, (await q1('SELECT id FROM score_accounts WHERE username_key=?', 'intruder')).id);
  // auth gates
  assert.equal((await call('POST', '/api/score/open', { eventId: eid() }, { ...J, cookie: s.cookie })).statusCode, 403); // no CSRF
  assert.equal((await call('POST', '/api/score/open', { eventId: eid() }, { ...J, cookie: s.cookie, 'x-csrf-token': 'wrong' })).statusCode, 403);
  assert.equal((await call('POST', '/api/score/open', { eventId: eid() }, J)).statusCode, 401); // no session
  assert.equal((await call('POST', '/api/score/open', { eventId: 'bad id' }, hdr(s))).statusCode, 400);
  const before = Number((await q1('SELECT COUNT(*) c FROM score_events')).c);
  await call('POST', '/api/score/open', { eventId: eid() }, { ...J, cookie: s.cookie }); // CSRF-less write
  assert.equal(Number((await q1('SELECT COUNT(*) c FROM score_events')).c), before); // nothing written
});

test('board: public, alias+rank+opens ONLY, stable tie rule, Manila week bucket isolation', async () => {
  const a = await claim('AlphaBoard'); const b = await claim('BetaBoard');
  await call('POST', '/api/score/open', { eventId: eid() }, hdr(a));
  await call('POST', '/api/score/open', { eventId: eid() }, hdr(a));
  await call('POST', '/api/score/open', { eventId: eid() }, hdr(b));
  const wk = await call('GET', '/api/score/board?scope=week');
  assert.equal(wk.statusCode, 200);
  assert.equal(wk.json.cutoff, 'Monday 00:00 Asia/Manila');
  assert.equal(wk.json.weekStart, weekStart());
  assert.equal(wk.json.weekEnd - wk.json.weekStart, WEEK_MS);
  const alpha = wk.json.items.find(i => i.alias === 'AlphaBoard');
  const beta = wk.json.items.find(i => i.alias === 'BetaBoard');
  assert.equal(alpha.opens, 2); assert.equal(beta.opens, 1);
  assert.ok(alpha.rank < beta.rank);
  for (const it of wk.json.items) assert.deepEqual(Object.keys(it).sort(), ['alias', 'opens', 'rank']);
  assert.deepEqual(Object.keys(wk.json).sort(), ['cutoff', 'items', 'scope', 'total', 'weekEnd', 'weekStart']);
  // tie rule: equal opens → earlier account first (AlphaBoard claimed before BetaBoard)
  await call('POST', '/api/score/open', { eventId: eid() }, hdr(b)); // now 2-2
  const tied = await call('GET', '/api/score/board?scope=week');
  const ta = tied.json.items.find(i => i.alias === 'AlphaBoard'), tb = tied.json.items.find(i => i.alias === 'BetaBoard');
  assert.equal(ta.opens, tb.opens); assert.ok(ta.rank < tb.rank);
  // week isolation: an event in a PREVIOUS week counts all-time only
  const ws = weekStart();
  await env.DB.prepare('INSERT INTO score_events(event_id,account_id,week_start,created_at) VALUES(?,?,?,?)')
    .bind(eid(), (await q1('SELECT id FROM score_accounts WHERE username_key=?', 'betaboard')).id, ws - WEEK_MS, Date.now() - WEEK_MS).run();
  const all = await call('GET', '/api/score/board?scope=all');
  assert.equal(all.json.items.find(i => i.alias === 'BetaBoard').opens, 3);
  const wk2 = await call('GET', '/api/score/board?scope=week');
  assert.equal(wk2.json.items.find(i => i.alias === 'BetaBoard').opens, 2);
  assert.equal((await call('GET', '/api/score/board?scope=evil')).statusCode, 400);
});

test('rank: Your Rank in both scopes; unranked with zero opens; session required', async () => {
  const s = await claim('RankMe');
  const zero = await call('GET', '/api/score/rank', undefined, hdr(s));
  assert.equal(zero.statusCode, 200);
  assert.deepEqual(zero.json.week, { opens: 0, rank: null });
  assert.deepEqual(zero.json.all, { opens: 0, rank: null });
  await call('POST', '/api/score/open', { eventId: eid() }, hdr(s));
  const one = await call('GET', '/api/score/rank', undefined, hdr(s));
  assert.equal(one.json.week.opens, 1); assert.ok(one.json.week.rank >= 1);
  assert.equal(one.json.all.opens, 1); assert.ok(one.json.all.rank >= 1);
  assert.equal(one.json.username, 'RankMe');
  assert.ok(!JSON.stringify(one.json).includes((await q1('SELECT id FROM score_accounts WHERE username_key=?', 'rankme')).id)); // no account id leak
  assert.equal((await call('GET', '/api/score/rank')).statusCode, 401);
});

test('me / signout / expiry: session lifecycle is server-side and revocable', async () => {
  const s = await claim('Lifecycle');
  const me = await call('GET', '/api/score/me', undefined, { cookie: s.cookie });
  assert.equal(me.statusCode, 200); assert.equal(me.json.username, 'Lifecycle'); assert.equal(me.json.csrfToken, s.csrf);
  assert.equal((await call('GET', '/api/score/me', undefined, { cookie: SCORE_COOKIE + '=' + 'f'.repeat(64) })).statusCode, 401);
  // signout requires CSRF, deletes the row, clears the cookie
  assert.equal((await call('POST', '/api/score/signout', {}, { ...J, cookie: s.cookie })).statusCode, 403);
  const out = await call('POST', '/api/score/signout', {}, hdr(s));
  assert.equal(out.statusCode, 200); assert.match(out.setCookie, /Max-Age=0/);
  assert.equal((await call('GET', '/api/score/me', undefined, { cookie: s.cookie })).statusCode, 401);
  // expiry prunes + rejects
  const s2 = await claim('Expiring');
  await env.DB.prepare('UPDATE score_sessions SET expires_at=? WHERE id=?').bind(Date.now() - 1000, await sha256Hex(s2.sid)).run();
  assert.equal((await call('GET', '/api/score/me', undefined, { cookie: s2.cookie })).statusCode, 401);
  assert.equal(await q1('SELECT id FROM score_sessions WHERE id=?', await sha256Hex(s2.sid)), null);
});

test('rate limits: claim/signin bursts rejected; open window per account', async () => {
  await clearWindows();
  let last;
  for (let i = 0; i < 7; i++) last = await call('POST', '/api/score/claim', { username: 'burst' + i }, J);
  assert.equal(last.statusCode, 429);
  await clearWindows();
  const s = await claim('OpenBurst');
  for (let i = 0; i < 61; i++) last = await call('POST', '/api/score/open', { eventId: eid() }, hdr(s));
  assert.equal(last.statusCode, 429);
});

test('privacy audit: new tables hold ONLY allowlisted fields; no excluded data anywhere', async () => {
  const acctCols = (await q('PRAGMA table_info(score_accounts)')).map(r => r.name).sort();
  assert.deepEqual(acctCols, ['code_hash', 'created_at', 'id', 'username', 'username_key']);
  const sessCols = (await q('PRAGMA table_info(score_sessions)')).map(r => r.name).sort();
  assert.deepEqual(sessCols, ['account_id', 'created_at', 'csrf', 'expires_at', 'id']);
  const evCols = (await q('PRAGMA table_info(score_events)')).map(r => r.name).sort();
  assert.deepEqual(evCols, ['account_id', 'created_at', 'event_id', 'week_start']);
  const dump = JSON.stringify(await q('SELECT * FROM score_accounts')) + JSON.stringify(await q('SELECT * FROM score_events'));
  for (const banned of ['@', 'Real Customer', 'SECRET', 'campaign', 'http', 'script']) assert.ok(!dump.includes(banned), banned);
});