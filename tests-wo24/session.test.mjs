/* WO37 session-security tests: the EXACT production worker-api.js router over the D1
   shim (local libSQL temp DB). Covers cookie flags, hashed-id storage, one-time recovery
   code secrecy, server-side validation, revocability, independent devices, CSRF, and
   schema.sql <-> SCHEMA_SQL parity. */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { apiRouter, _resetSchemaFlag, ensureSchema, SCHEMA_SQL, sha256Hex, SCORE_COOKIE, normCode } from '../worker-api.js';
import { d1Shim } from '../server/d1-shim.mjs';

const dbFile = path.join(os.tmpdir(), 'wo37-sess-' + Date.now() + '.db');
const env = { DB: d1Shim(pathToFileURL(dbFile).href) };

async function call(method, url, body, headers, origin = 'http://localhost') {
  const request = new Request(origin + url, {
    method, headers: headers || {},
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body))
  });
  const resp = await apiRouter(request, env);
  const text = await resp.text();
  return { statusCode: resp.status, body: text, setCookie: resp.headers.get('set-cookie') || '', get json() { return JSON.parse(text); } };
}
const q1 = async (sql, ...args) => await env.DB.prepare(sql).bind(...args).first();
const sidOf = sc => { const m = new RegExp(SCORE_COOKIE + '=([a-f0-9]*)').exec(sc); return m ? m[1] : ''; };
const clearWindows = () => env.DB.prepare("DELETE FROM rate_limits WHERE key LIKE 'sb-%'").run();
const J = { 'content-type': 'application/json' };
async function claim(username) {
  await clearWindows();
  const r = await call('POST', '/api/score/claim', { username }, J);
  assert.equal(r.statusCode, 200, r.body);
  return { code: r.json.recoveryCode, csrf: r.json.csrfToken, sid: sidOf(r.setCookie), cookie: SCORE_COOKIE + '=' + sidOf(r.setCookie), setCookie: r.setCookie };
}

before(async () => { _resetSchemaFlag(); await ensureSchema(env.DB); });
after(async () => { await env.DB.close(); try { fs.unlinkSync(dbFile); } catch {} });

test('schema.sql statements are identical to worker-api.js SCHEMA_SQL', () => {
  const sqlFile = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'schema.sql'), 'utf8');
  const norm = s => s.replace(/\s+/g, ' ').replace(/\s*\(\s*/g, '(').replace(/\s*\)\s*/g, ') ').trim();
  const fromFile = sqlFile.replace(/--[^\n]*/g, '').split(';').map(norm).filter(Boolean);
  const fromRouter = SCHEMA_SQL.map(norm);
  assert.deepEqual(fromFile, fromRouter);
});

test('cookie: HttpOnly + SameSite=Lax + Path=/; Secure on https only; raw sid never in D1', async () => {
  const s = await claim('CookieFlags');
  assert.match(s.setCookie, /HttpOnly/);
  assert.match(s.setCookie, /SameSite=Lax/);
  assert.match(s.setCookie, /Path=\//);
  assert.ok(!/Secure/.test(s.setCookie)); // http dev origin
  assert.equal(await q1('SELECT id FROM score_sessions WHERE id=?', s.sid), null); // raw id absent
  const row = await q1('SELECT id, csrf FROM score_sessions WHERE id=?', await sha256Hex(s.sid));
  assert.ok(row); assert.equal(row.csrf, s.csrf);
  assert.notEqual(row.csrf, s.sid);
  // https request → Secure
  await clearWindows();
  const https = await call('POST', '/api/score/claim', { username: 'SecureFlags' }, J, 'https://example.workers.dev');
  assert.match(https.setCookie, /Secure/);
});

test('recovery code: shown once at claim, only its hash stored, never echoed by signin/me', async () => {
  const s = await claim('CodeSecrecy');
  const raw = normCode(s.code);
  const acct = await q1('SELECT code_hash FROM score_accounts WHERE username_key=?', 'codesecrecy');
  assert.equal(acct.code_hash, await sha256Hex(raw));
  const dump = JSON.stringify(await q1('SELECT * FROM score_accounts WHERE username_key=?', 'codesecrecy'));
  assert.ok(!dump.includes(raw));
  await clearWindows();
  const si = await call('POST', '/api/score/signin', { username: 'CodeSecrecy', code: s.code }, J);
  assert.equal(si.statusCode, 200);
  assert.ok(!si.body.includes(raw)); // never re-shown
  const me = await call('GET', '/api/score/me', undefined, { cookie: SCORE_COOKIE + '=' + sidOf(si.setCookie) });
  assert.ok(!me.body.includes(raw));
  assert.ok(!me.body.includes(sidOf(si.setCookie))); // session id invisible to JS responses
});

test('server-side validation: garbage/tampered cookie 401; identity never from the request', async () => {
  assert.equal((await call('GET', '/api/score/me', undefined, { cookie: SCORE_COOKIE + '=' + 'z'.repeat(64) })).statusCode, 401);
  assert.equal((await call('GET', '/api/score/me', undefined, { cookie: SCORE_COOKIE + '=not-hex' })).statusCode, 401);
  const s = await claim('SessionAuthority');
  // a valid session for ANOTHER account cannot score as SessionAuthority via body fields
  const other = await claim('OtherDevice');
  const r = await call('POST', '/api/score/open', { eventId: 'evt_authority_1', username: 'SessionAuthority' }, { ...J, cookie: other.cookie, 'x-csrf-token': other.csrf });
  assert.equal(r.statusCode, 200);
  const ev = await q1('SELECT account_id FROM score_events WHERE event_id=?', 'evt_authority_1');
  assert.equal(ev.account_id, (await q1('SELECT id FROM score_accounts WHERE username_key=?', 'otherdevice')).id);
});

test('revocable + independent devices: signout kills only that session; same account keeps scoring', async () => {
  const s1 = await claim('TwoDevices');
  await clearWindows();
  const s2 = await call('POST', '/api/score/signin', { username: 'TwoDevices', code: s1.code }, J);
  const cookie2 = SCORE_COOKIE + '=' + sidOf(s2.setCookie);
  // device 1 signs out
  assert.equal((await call('POST', '/api/score/signout', {}, { ...J, cookie: s1.cookie, 'x-csrf-token': s1.csrf })).statusCode, 200);
  assert.equal((await call('GET', '/api/score/me', undefined, { cookie: s1.cookie })).statusCode, 401);
  // device 2 still valid and scores under the SAME account
  const me2 = await call('GET', '/api/score/me', undefined, { cookie: cookie2 });
  assert.equal(me2.statusCode, 200);
  const r = await call('POST', '/api/score/open', { eventId: 'evt_two_devices' }, { ...J, cookie: cookie2, 'x-csrf-token': s2.json.csrfToken });
  assert.equal(r.json.counted, true);
  const acct = await q1('SELECT id FROM score_accounts WHERE username_key=?', 'twodevices');
  assert.equal((await q1('SELECT account_id FROM score_events WHERE event_id=?', 'evt_two_devices')).account_id, acct.id);
});

test('CSRF: session writes without the token are 403 and write nothing', async () => {
  const s = await claim('CsrfGuard');
  const before = await q1('SELECT COUNT(*) c FROM score_events');
  assert.equal((await call('POST', '/api/score/open', { eventId: 'evt_csrf_less' }, { ...J, cookie: s.cookie })).statusCode, 403);
  assert.equal((await call('POST', '/api/score/open', { eventId: 'evt_csrf_wrong' }, { ...J, cookie: s.cookie, 'x-csrf-token': 'wrong' })).statusCode, 403);
  assert.equal((await q1('SELECT COUNT(*) c FROM score_events')).c, before.c);
  assert.equal((await call('POST', '/api/score/signout', {}, { ...J, cookie: s.cookie })).statusCode, 403);
});