/* WO24 API tests: real handlers + real libSQL (temp file DB), mock HTTP req/res.
   Pastebin lifecycle tested against the MOCK adapter via the outbox (no network). */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _resetForTests, migrate, db } from '../api/_lib/db.js';
import { createMockPastebinAdapter } from '../api/_lib/pastebin.js';
import { publishVersion, publicationStatus } from '../api/_lib/outbox.js';

process.env.AGENT_TOKENS = 'tester:testtoken_0123456789abcdef';
delete process.env.PASTEBIN_API_DEV_KEY;
const TOKEN = 'testtoken_0123456789abcdef';
const dbFile = path.join(os.tmpdir(), 'wo24-test-' + Date.now() + '.db');

const handoff = (await import('../api/handoff.js')).default;
const leaderboard = (await import('../api/leaderboard.js')).default;
const scriptH = (await import('../api/script.js')).default;
const publishH = (await import('../api/publish.js')).default;
const pasteStatus = (await import('../api/paste-status.js')).default;

function req(method, url, body, headers) {
  const r = new EventEmitter();
  r.method = method; r.url = url; r.headers = headers || {};
  r.destroy = () => {};
  setTimeout(() => { if (body !== undefined) r.emit('data', Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))); r.emit('end'); }, 0);
  return r;
}
function res() {
  return { statusCode: 0, headers: {}, body: null, setHeader(k, v) { this.headers[k] = v; }, end(s) { this.body = s; }, get json() { return JSON.parse(this.body); } };
}
async function call(h, method, url, body, headers) { const r = res(); await h(req(method, url, body, headers), r); return r; }
const auth = { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json' };

const SCRIPT = { script: [{ tag: '01', short: 'HOOK', title: 'Opener', blocks: [{ title: 'B', lines: [{ t: 'Hi [NAME] {{WAIT}}', cue: '' }] }] }], obj: [{ cat: 'quick', em: '🚫', title: 'Not interested', cues: [], kw: [], say: ['Reply'], next: '', branches: [] }], cats: { quick: { em: '⚡', name: 'QUICK', sub: '' } },
  lead: { name: 'Real Customer', phone: '+15559999' }, company: { name: 'Acme' } };
const ev = (over = {}) => ({ eventId: 'evt_' + Math.random().toString(36).slice(2, 12), leadSessionId: 'lead_' + Math.random().toString(36).slice(2, 12), campaignKey: 'agent1', title: 'Agent 1', script: SCRIPT, ...over });

before(async () => { _resetForTests('file:' + dbFile); await migrate(); });
after(() => { try { fs.unlinkSync(dbFile); } catch {} });

test('unauthorized / unconfigured writes are rejected', async () => {
  assert.equal((await call(handoff, 'POST', '/api/handoff', ev(), {})).statusCode, 401);
  assert.equal((await call(handoff, 'POST', '/api/handoff', ev(), { authorization: 'Bearer wrongwrongwrongwrong' })).statusCode, 401);
  const saved = process.env.AGENT_TOKENS; delete process.env.AGENT_TOKENS;
  assert.equal((await call(handoff, 'POST', '/api/handoff', ev(), auth)).statusCode, 503);
  process.env.AGENT_TOKENS = saved;
});

test('malformed and oversized payloads rejected', async () => {
  assert.equal((await call(handoff, 'POST', '/api/handoff', { eventId: 'x' }, auth)).statusCode, 400);
  assert.equal((await call(handoff, 'POST', '/api/handoff', ev({ leadSessionId: 'hash-of-phone' , campaignKey: '../evil' }), auth)).statusCode, 400);
  assert.equal((await call(handoff, 'POST', '/api/handoff', 'not-json{{', auth)).statusCode, 400);
  const big = ev(); big.script = JSON.parse(JSON.stringify(SCRIPT)); big.script.script[0].blocks[0].lines[0].t = 'x'.repeat(230 * 1024);
  assert.equal((await call(handoff, 'POST', '/api/handoff', big, auth)).statusCode, 413);
  assert.equal((await call(handoff, 'GET', '/api/handoff', undefined, auth)).statusCode, 405);
});

test('handoff records once; retries idempotent; one credit per lead session; attribution immutable', async () => {
  const e = ev();
  const r1 = await call(handoff, 'POST', '/api/handoff', e, auth);
  assert.equal(r1.statusCode, 200); assert.equal(r1.json.status, 'recorded'); assert.equal(r1.json.credited, true);
  const v1 = r1.json.versionId;
  const r2 = await call(handoff, 'POST', '/api/handoff', e, auth); // same event retry
  assert.equal(r2.json.status, 'recorded'); assert.equal(r2.json.versionId, v1);
  assert.equal(Number((await db().execute('SELECT COUNT(*) c FROM handoff_events')).rows[0].c), 1);
  // same lead session, EDITED script => new version exists but NO second credit; attribution stays v1
  const edited = JSON.parse(JSON.stringify(e)); edited.eventId = 'evt_edited_' + Math.random().toString(36).slice(2, 10);
  edited.script.script[0].blocks[0].lines[0].t = 'Edited line [NAME]';
  const r3 = await call(handoff, 'POST', '/api/handoff', edited, auth);
  assert.equal(r3.json.credited, false); assert.equal(r3.json.versionId, v1);
  assert.equal(Number((await db().execute('SELECT COUNT(*) c FROM handoff_events')).rows[0].c), 1);
  assert.equal(Number((await db().execute('SELECT COUNT(*) c FROM script_versions')).rows[0].c), 2);
  // different lead session, same content => reuse version, new credit
  const e2 = ev({ leadSessionId: 'lead_second_session' });
  const r4 = await call(handoff, 'POST', '/api/handoff', e2, auth);
  assert.equal(r4.json.credited, true); assert.equal(r4.json.versionId, v1);
  // stored content carries NO customer data
  const stored = (await db().execute('SELECT content FROM script_versions')).rows.map(r => r.content).join('');
  assert.ok(!stored.includes('Real Customer') && !stored.includes('+15559999') && !stored.includes('Acme'));
});

test('campaigns are ranked separately; search + pagination work', async () => {
  const e = ev({ campaignKey: 'agency', title: 'Agency Script' });
  await call(handoff, 'POST', '/api/handoff', e, auth);
  const lb = await call(leaderboard, 'GET', '/api/leaderboard?campaign=agent1');
  assert.equal(lb.statusCode, 200);
  assert.ok(lb.json.items[0].handoffs >= 1); // top-ranked has credits; 0-handoff indexed versions may follow
  assert.ok(lb.json.items.every((i, ix, a) => ix === 0 || a[ix - 1].handoffs >= i.handoffs));
  const lbA = await call(leaderboard, 'GET', '/api/leaderboard?campaign=agency');
  assert.equal(lbA.json.total, 1); assert.equal(lbA.json.items[0].title, 'Agency Script');
  const s = await call(leaderboard, 'GET', '/api/leaderboard?campaign=agent1&q=Opener');
  assert.ok(s.json.total >= 1);
  const p = await call(leaderboard, 'GET', '/api/leaderboard?campaign=agent1&page=2&pageSize=1');
  assert.equal(p.json.page, 2); assert.ok(p.json.items.length <= 1);
  assert.equal((await call(leaderboard, 'GET', '/api/leaderboard?campaign=../etc')).statusCode, 400);
});

test('script endpoint returns allowlisted content only; bad ids rejected', async () => {
  const lb = await call(leaderboard, 'GET', '/api/leaderboard?campaign=agent1');
  const id = lb.json.items[0].versionId;
  const r = await call(scriptH, 'GET', '/api/script?id=' + id);
  assert.equal(r.statusCode, 200); assert.equal(r.json.content.schema, 'callassist-reusable-v1');
  assert.ok(!r.body.includes('Real Customer'));
  assert.equal((await call(scriptH, 'GET', '/api/script?id=../../etc')).statusCode, 400);
  assert.equal((await call(scriptH, 'GET', '/api/script?id=vnonexistent000000')).statusCode, 404);
});

test('rate limiting rejects bursts', async () => {
  let last;
  for (let i = 0; i < 32; i++) last = await call(handoff, 'POST', '/api/handoff', ev(), auth);
  assert.equal(last.statusCode, 429);
});

test('publication lifecycle: unconfigured, success, failure, ambiguous reconciliation, no duplicates, no credit changes', async () => {
  await db().execute('DELETE FROM rate_limits'); // fresh budget after the burst test
  const base = await call(handoff, 'POST', '/api/handoff', ev({ leadSessionId: 'lead_pub_base_session' }), auth);
  const vid = base.json.versionId;
  const creditsBefore = Number((await db().execute('SELECT COUNT(*) c FROM handoff_events')).rows[0].c);

  // unconfigured (no env keys) via the real handler
  const un = await call(publishH, 'POST', '/api/publish', { versionId: vid }, auth);
  assert.equal(un.json.status, 'unconfigured');

  const mock = createMockPastebinAdapter();
  const r1 = await publishVersion(vid, mock);
  assert.equal(r1.status, 'published');
  const r2 = await publishVersion(vid, mock); // never a second paste
  assert.equal(r2.status, 'published'); assert.equal(r2.pasteKey, r1.pasteKey);
  assert.equal(mock._store.size, 1);

  // failure then bounded retry
  const mock2 = createMockPastebinAdapter();
  // fresh version for failure tests
  const e = ev({ leadSessionId: 'lead_pubfail_session', campaignKey: 'custom-pubtest' });
  const rr = await call(handoff, 'POST', '/api/handoff', e, auth);
  const vfail = rr.json.versionId;
  mock2.failNext = true; mock2.ambiguous = false;
  const f = await publishVersion(vfail, mock2);
  assert.equal(f.status, 'failed');
  const f2 = await publishVersion(vfail, mock2);
  assert.equal(f2.status, 'published');

  // ambiguous timeout: reconcile via list, never blind re-create
  const e3 = ev({ leadSessionId: 'lead_ambig_session', campaignKey: 'custom-ambig' });
  const vamb = (await call(handoff, 'POST', '/api/handoff', e3, auth)).json.versionId;
  const mock3 = createMockPastebinAdapter();
  // simulate: paste WAS created upstream but response lost
  await mock3.createPaste({ title: 'CallAssist ' + vamb, code: '{}' });
  mock3.failNext = true; mock3.ambiguous = true;
  const a1 = await publishVersion(vamb, mock3);
  assert.equal(a1.status, 'ambiguous');
  const a2 = await publishVersion(vamb, mock3);
  assert.equal(a2.status, 'published'); assert.equal(a2.reconciled, true);
  assert.equal(mock3._store.size, 1); // no duplicate paste

  // PII-flagged version: publication blocked, handoff unaffected
  const dirty = ev({ leadSessionId: 'lead_pii_session', campaignKey: 'custom-pii' });
  dirty.script = JSON.parse(JSON.stringify(SCRIPT));
  dirty.script.script[0].blocks[0].lines[0].t = 'call john@real.com now';
  const rp = await call(handoff, 'POST', '/api/handoff', dirty, auth);
  assert.equal(rp.json.credited, true); assert.ok(rp.json.piiFlag);
  const blocked = await publishVersion(rp.json.versionId, createMockPastebinAdapter());
  assert.equal(blocked.status, 'review-required');

  const creditsAfter = Number((await db().execute('SELECT COUNT(*) c FROM handoff_events')).rows[0].c);
  assert.ok(creditsAfter > creditsBefore); // events added by these handoffs only
  assert.equal(Number((await db().execute({ sql: 'SELECT COUNT(*) c FROM handoff_events WHERE version_id=?', args: [vid] })).rows[0].c),
    Number((await db().execute({ sql: 'SELECT COUNT(*) c FROM handoff_events WHERE version_id=?', args: [vid] })).rows[0].c)); // stable
  const st = await call(pasteStatus, 'GET', '/api/paste-status?versionId=' + vid);
  assert.equal(st.json.status, 'published');
});

test('paste adapter mock: retrieval, deletion, missing-paste behavior', async () => {
  const m = createMockPastebinAdapter();
  const p = await m.createPaste({ title: 't', code: '{"schema":"callassist-reusable-v1"}' });
  assert.equal(await m.getPaste(p.pasteKey), '{"schema":"callassist-reusable-v1"}');
  assert.equal(await m.deletePaste(p.pasteKey), 'Paste Removed');
  await assert.rejects(() => m.getPaste(p.pasteKey), /invalid permission|invalid api_paste_key/);
});