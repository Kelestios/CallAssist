/* WO33 session-auth tests: the EXACT production worker-api.js router over the D1 shim
   (local libSQL temp DB). Covers open enrollment (no code), optional invite codes,
   persistent sessions, expiry, CSRF, session-derived identity on handoff, legacy bearer
   migration, logout, rate limits, and schema.sql <-> SCHEMA_SQL parity. */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apiRouter, _resetSchemaFlag, SCHEMA_SQL, sha256Hex, SESSION_COOKIE } from '../worker-api.js';
import { d1Shim } from '../server/d1-shim.mjs';

const INVITE = 'invitecode_0123456789abcdef';
const LEGACY = 'legacytoken_0123456789abcdef';
const dbFile = path.join(os.tmpdir(), 'wo33-test-' + Date.now() + '.db');
const env = { DB: d1Shim('file:' + dbFile), AGENT_TOKENS: 'legacy-agent:' + LEGACY, INVITE_CODES: 'sess-agent:' + INVITE };
const legacyAuth = { authorization: 'Bearer ' + LEGACY, 'content-type': 'application/json' };

async function call(method, url, body, headers, e = env) {
  const request = new Request('http://localhost' + url, {
    method, headers: headers || {},
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body))
  });
  const resp = await apiRouter(request, e);
  const text = await resp.text();
  return { statusCode: resp.status, body: text, setCookie: resp.headers.get('set-cookie') || '', get json() { return JSON.parse(text); } };
}
const q1 = async (sql, ...args) => await env.DB.prepare(sql).bind(...args).first();
const sidOf = setCookie => { const m = new RegExp(SESSION_COOKIE + '=([a-f0-9]*)').exec(setCookie); return m ? m[1] : ''; };
const clearLoginWindow = () => env.DB.prepare('DELETE FROM rate_limits WHERE key=?').bind('login:local').run();
async function login() {
  await clearLoginWindow(); // per-IP login window is shared across tests
  const r = await call('POST', '/api/auth/login', { code: INVITE }, { 'content-type': 'application/json' });
  assert.equal(r.statusCode, 200);
  return { sid: sidOf(r.setCookie), csrf: r.json.csrfToken, cookie: SESSION_COOKIE + '=' + sidOf(r.setCookie) };
}
const sessHeaders = (s, csrf) => ({ 'content-type': 'application/json', cookie: s.cookie, 'x-csrf-token': csrf === undefined ? s.csrf : csrf });

const CONTENT = {
  script: [{ tag: '01', short: 'HOOK', title: 'Opener', blocks: [{ title: 'B', lines: [{ t: 'Hi [NAME]', cue: '' }] }] }],
  obj: [], cats: {}, mind: null
};
const ev = (over = {}) => ({ eventId: 'evt_' + Math.random().toString(36).slice(2, 12), leadSessionId: 'lead_' + Math.random().toString(36).slice(2, 12), campaignKey: 'agent1', title: 'Agent 1', content: CONTENT, ...over });

before(async () => { _resetSchemaFlag(); });
after(async () => { await env.DB.close(); try { fs.unlinkSync(dbFile); } catch {} });

test('schema.sql statements are identical to worker-api.js SCHEMA_SQL', () => {
  const sqlFile = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'schema.sql'), 'utf8');
  const norm = s => s.replace(/\s+/g, ' ').replace(/\s*\(\s*/g, '(').replace(/\s*\)\s*/g, ') ').trim();
  const fromFile = sqlFile.replace(/--[^\n]*/g, '').split(';').map(norm).filter(Boolean);
  const fromRouter = SCHEMA_SQL.map(norm);
  assert.deepEqual(fromFile, fromRouter);
});

test('login: unconfigured 503; malformed/wrong invite 401 (opaque, never echoes the code)', async () => {
  const noInv = { DB: env.DB, AGENT_TOKENS: env.AGENT_TOKENS, INVITE_CODES: '' };
  assert.equal((await call('POST', '/api/auth/login', { code: INVITE }, { 'content-type': 'application/json' }, noInv)).statusCode, 503);
  const bad = await call('POST', '/api/auth/login', { code: 'x' }, { 'content-type': 'application/json' });
  assert.equal(bad.statusCode, 401); assert.equal(bad.json.error, 'invalid-invite');
  const wrong = await call('POST', '/api/auth/login', { code: 'wronginvite_0123456789' }, { 'content-type': 'application/json' });
  assert.equal(wrong.statusCode, 401);
  assert.ok(!wrong.body.includes('wronginvite_0123456789') && !wrong.body.includes(INVITE));
  assert.equal((await call('GET', '/api/auth/login')).statusCode, 405);
});

test('login: session cookie HttpOnly+SameSite, opaque id; D1 stores only its hash; csrf distinct', async () => {
  const r = await call('POST', '/api/auth/login', { code: INVITE }, { 'content-type': 'application/json' });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json.agentId, 'sess-agent');
  assert.ok(r.json.csrfToken && /^[a-f0-9]{48}$/.test(r.json.csrfToken));
  assert.ok(/HttpOnly/.test(r.setCookie) && /SameSite=Lax/.test(r.setCookie) && /Path=\//.test(r.setCookie));
  const sid = sidOf(r.setCookie);
  assert.ok(/^[a-f0-9]{64}$/.test(sid));
  assert.notEqual(sid, r.json.csrfToken);
  assert.ok(!r.body.includes(sid)); // raw session id never in the body
  assert.equal(await q1('SELECT id FROM sessions WHERE id=?', sid), null); // raw id NOT stored
  const row = await q1('SELECT agent_id, csrf FROM sessions WHERE id=?', await sha256Hex(sid));
  assert.equal(row.agent_id, 'sess-agent');
  assert.equal(row.csrf, r.json.csrfToken);
});

test('open enrollment: no code → pseudonymous session; works with NO INVITE_CODES configured', async () => {
  await clearLoginWindow();
  const noInv = { DB: env.DB, AGENT_TOKENS: env.AGENT_TOKENS }; // no INVITE_CODES at all
  const r = await call('POST', '/api/auth/login', {}, { 'content-type': 'application/json' }, noInv);
  assert.equal(r.statusCode, 200);
  assert.match(r.json.agentId, /^agent-[a-f0-9]{12}$/);
  const s = { cookie: SESSION_COOKIE + '=' + sidOf(r.setCookie), csrf: r.json.csrfToken };
  const e = ev({ campaignKey: 'custom-open' });
  const h = await call('POST', '/api/handoff', e, sessHeaders(s));
  assert.equal(h.json.credited, true);
  assert.equal((await q1('SELECT agent_id FROM handoff_events WHERE event_id=?', e.eventId)).agent_id, r.json.agentId);
  const r2 = await call('POST', '/api/auth/login', {}, { 'content-type': 'application/json' }, noInv);
  assert.notEqual(r2.json.agentId, r.json.agentId); // distinct pseudonym per enrollment
});

test('me: valid session returns identity+csrf; no/garbage cookie 401', async () => {
  const s = await login();
  const me = await call('GET', '/api/auth/me', undefined, { cookie: s.cookie });
  assert.equal(me.statusCode, 200);
  assert.equal(me.json.agentId, 'sess-agent');
  assert.equal(me.json.csrfToken, s.csrf);
  assert.equal((await call('GET', '/api/auth/me')).statusCode, 401);
  assert.equal((await call('GET', '/api/auth/me', undefined, { cookie: SESSION_COOKIE + '=' + 'f'.repeat(64) })).statusCode, 401);
});

test('handoff via session: identity derived SERVER-SIDE, never from client-supplied name', async () => {
  const s = await login();
  const e = ev({ content: { ...CONTENT, agentName: 'Mallory Impersonator' } });
  const r = await call('POST', '/api/handoff', e, sessHeaders(s));
  assert.equal(r.statusCode, 200); assert.equal(r.json.credited, true);
  const row = await q1('SELECT agent_id FROM handoff_events WHERE event_id=?', e.eventId);
  assert.equal(row.agent_id, 'sess-agent'); // NOT Mallory, NOT a typed name
  const v = await q1('SELECT agent_name FROM script_versions WHERE id=?', r.json.versionId);
  assert.equal(v.agent_name, 'Mallory Impersonator'); // display name is consent content only
});

test('CSRF: session write without/with wrong x-csrf-token rejected 403, nothing written', async () => {
  const s = await login();
  const before = Number((await q1('SELECT COUNT(*) c FROM handoff_events')).c);
  const e = ev();
  const noCsrf = await call('POST', '/api/handoff', e, { 'content-type': 'application/json', cookie: s.cookie });
  assert.equal(noCsrf.statusCode, 403); assert.equal(noCsrf.json.error, 'csrf-rejected');
  const wrongCsrf = await call('POST', '/api/handoff', e, sessHeaders(s, 'a'.repeat(48)));
  assert.equal(wrongCsrf.statusCode, 403);
  assert.equal(Number((await q1('SELECT COUNT(*) c FROM handoff_events')).c), before);
});

test('unauthenticated writes rejected; legacy bearer still accepted; invalid cookie never falls back', async () => {
  assert.equal((await call('POST', '/api/handoff', ev(), { 'content-type': 'application/json' })).statusCode, 401);
  const e = ev();
  const legacy = await call('POST', '/api/handoff', e, legacyAuth);
  assert.equal(legacy.statusCode, 200); assert.equal(legacy.json.credited, true);
  assert.equal((await q1('SELECT agent_id FROM handoff_events WHERE event_id=?', e.eventId)).agent_id, 'legacy-agent');
  // stale/invalid session cookie + valid bearer => session authority wins, 401 (no silent fallback)
  const stale = await call('POST', '/api/handoff', ev(), { ...legacyAuth, cookie: SESSION_COOKIE + '=' + 'e'.repeat(64) });
  assert.equal(stale.statusCode, 401); assert.equal(stale.json.error, 'session-invalid');
});

test('duplicate clicks via session count once; same eventId idempotent; new lead session new credit', async () => {
  const s = await login();
  const e = ev();
  const r1 = await call('POST', '/api/handoff', e, sessHeaders(s));
  const r2 = await call('POST', '/api/handoff', e, sessHeaders(s));
  assert.equal(r1.json.credited, true);
  assert.equal(r2.json.status, 'recorded'); // same event replay = idempotent
  assert.equal(Number((await q1('SELECT COUNT(*) c FROM handoff_events WHERE lead_session_id=?', e.leadSessionId)).c), 1);
  const e2 = ev({ leadSessionId: e.leadSessionId }); // different event, same lead session
  const r3 = await call('POST', '/api/handoff', e2, sessHeaders(s));
  assert.equal(r3.json.credited, false); assert.equal(r3.json.status, 'duplicate');
  assert.equal(Number((await q1('SELECT COUNT(*) c FROM handoff_events WHERE lead_session_id=?', e.leadSessionId)).c), 1);
});

test('expired session: me + handoff 401, row pruned', async () => {
  const s = await login();
  await env.DB.prepare('UPDATE sessions SET expires_at=? WHERE id=?').bind(Date.now() - 1000, await sha256Hex(s.sid)).run();
  assert.equal((await call('GET', '/api/auth/me', undefined, { cookie: s.cookie })).statusCode, 401);
  const r = await call('POST', '/api/handoff', ev(), sessHeaders(s));
  assert.equal(r.statusCode, 401); assert.equal(r.json.error, 'session-invalid');
  assert.equal(await q1('SELECT id FROM sessions WHERE id=?', await sha256Hex(s.sid)), null);
});

test('logout: CSRF enforced; deletes session, clears cookie; me afterwards 401', async () => {
  const s = await login();
  assert.equal((await call('POST', '/api/auth/logout', undefined, { cookie: s.cookie })).statusCode, 403);
  const out = await call('POST', '/api/auth/logout', undefined, sessHeaders(s));
  assert.equal(out.statusCode, 200); assert.equal(out.json.status, 'signed-out');
  assert.ok(/Max-Age=0/.test(out.setCookie));
  assert.equal((await call('GET', '/api/auth/me', undefined, { cookie: s.cookie })).statusCode, 401);
  assert.equal((await call('POST', '/api/auth/logout', undefined, sessHeaders(s))).statusCode, 401);
});

test('publish via session works; CSRF-less publish rejected; public reads stay open', async () => {
  const s = await login();
  const base = await call('POST', '/api/handoff', ev({ leadSessionId: 'lead_sess_pub' }), sessHeaders(s));
  const vid = base.json.versionId;
  assert.equal((await call('POST', '/api/publish', { versionId: vid }, { 'content-type': 'application/json', cookie: s.cookie })).statusCode, 403);
  const pub = await call('POST', '/api/publish', { versionId: vid }, sessHeaders(s));
  assert.equal(pub.json.status, 'shared');
  // public reads: no cookie, no bearer
  assert.equal((await call('GET', '/api/leaderboard?campaign=agent1')).statusCode, 200);
  assert.equal((await call('GET', '/api/script?id=' + vid)).statusCode, 200);
});

test('login rate limiting rejects bursts (run last: shares the login:local window)', async () => {
  await env.DB.prepare('DELETE FROM rate_limits WHERE key=?').bind('login:local').run();
  let last;
  for (let i = 0; i < 12; i++) last = await call('POST', '/api/auth/login', { code: 'wronginvite_0123456789' }, { 'content-type': 'application/json' });
  assert.equal(last.statusCode, 429);
});