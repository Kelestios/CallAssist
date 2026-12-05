/* WO32 API tests: the EXACT production worker-api.js router driven over a D1-compatible
   shim backed by a real local libSQL file (temp DB). No Pastebin — publish marks shared. */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { apiRouter, _resetSchemaFlag, weekStart, weekStartFor } from '../worker-api.js';
import { d1Shim } from '../server/d1-shim.mjs';

const TOKEN = 'testtoken_0123456789abcdef';
const dbFile = path.join(os.tmpdir(), 'wo32-test-' + Date.now() + '.db');
const env = { DB: d1Shim('file:' + dbFile), AGENT_TOKENS: 'tester:' + TOKEN };
const auth = { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json' };

async function call(method, url, body, headers, e = env) {
  const request = new Request('http://localhost' + url, {
    method, headers: headers || {},
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body))
  });
  const resp = await apiRouter(request, e);
  const text = await resp.text();
  return { statusCode: resp.status, body: text, get json() { return JSON.parse(text); } };
}
const q = async (sql, ...args) => (await env.DB.prepare(sql).bind(...args).all()).results;
const q1 = async (sql, ...args) => await env.DB.prepare(sql).bind(...args).first();

const SCRIPT = {
  script: [{ tag: '01', short: 'HOOK', title: 'Opener', blocks: [{ title: 'B', lines: [{ t: 'Hi [NAME] {{WAIT}}', cue: '' }] }] }],
  obj: [{ cat: 'quick', em: '🚫', title: 'Not interested', cues: [], kw: [], say: ['Reply'], next: '', branches: [] }],
  cats: { quick: { em: '⚡', name: 'QUICK', sub: '' } },
  mind: [{ t: 'INTEREST', h: 0, lines: [{ t: 'Homeowner at [ADDRESS]?', cue: 'OPEN' }] }],
  lead: { name: 'Real Customer', phone: '+15559999' }, company: { name: 'Acme' }
};
const ev = (over = {}) => ({ eventId: 'evt_' + Math.random().toString(36).slice(2, 12), leadSessionId: 'lead_' + Math.random().toString(36).slice(2, 12), campaignKey: 'agent1', title: 'Agent 1', content: SCRIPT, recordAs: 'file', ...over });

before(async () => { _resetSchemaFlag(); });
after(async () => { await env.DB.close(); try { fs.unlinkSync(dbFile); } catch {} });

test('unauthorized / unconfigured writes are rejected', async () => {
  assert.equal((await call('POST', '/api/handoff', ev(), {})).statusCode, 401);
  assert.equal((await call('POST', '/api/handoff', ev(), { authorization: 'Bearer wrongwrongwrongwrong' })).statusCode, 401);
  const noTok = { DB: env.DB, AGENT_TOKENS: '' };
  assert.equal((await call('POST', '/api/handoff', ev(), auth, noTok)).statusCode, 503);
});

test('malformed and oversized payloads rejected', async () => {
  assert.equal((await call('POST', '/api/handoff', { eventId: 'x' }, auth)).statusCode, 400);
  assert.equal((await call('POST', '/api/handoff', ev({ leadSessionId: 'hash-of-phone', campaignKey: '../evil' }), auth)).statusCode, 400);
  assert.equal((await call('POST', '/api/handoff', 'not-json{{', auth)).statusCode, 400);
  const big = ev(); big.content = JSON.parse(JSON.stringify(SCRIPT)); big.content.script[0].blocks[0].lines[0].t = 'x'.repeat(230 * 1024);
  assert.equal((await call('POST', '/api/handoff', big, auth)).statusCode, 413);
  assert.equal((await call('GET', '/api/handoff', undefined, auth)).statusCode, 405);
});

test('handoff records once; retries idempotent; one credit per lead session; attribution immutable', async () => {
  const e = ev();
  const r1 = await call('POST', '/api/handoff', e, auth);
  assert.equal(r1.statusCode, 200); assert.equal(r1.json.status, 'recorded'); assert.equal(r1.json.credited, true);
  const v1 = r1.json.versionId;
  const r2 = await call('POST', '/api/handoff', e, auth);
  assert.equal(r2.json.status, 'recorded'); assert.equal(r2.json.versionId, v1);
  assert.equal(Number((await q1('SELECT COUNT(*) c FROM handoff_events')).c), 1);
  const edited = JSON.parse(JSON.stringify(e)); edited.eventId = 'evt_edited_' + Math.random().toString(36).slice(2, 10);
  edited.content.script[0].blocks[0].lines[0].t = 'Edited line [NAME]';
  const r3 = await call('POST', '/api/handoff', edited, auth);
  assert.equal(r3.json.credited, false); assert.equal(r3.json.versionId, v1);
  assert.equal(Number((await q1('SELECT COUNT(*) c FROM handoff_events')).c), 1);
  assert.equal(Number((await q1('SELECT COUNT(*) c FROM script_versions')).c), 2);
  const e2 = ev({ leadSessionId: 'lead_second_session' });
  const r4 = await call('POST', '/api/handoff', e2, auth);
  assert.equal(r4.json.credited, true); assert.equal(r4.json.versionId, v1);
  const stored = (await q('SELECT content FROM script_versions')).map(r => r.content).join('');
  assert.ok(!stored.includes('Real Customer') && !stored.includes('+15559999') && !stored.includes('Acme'));
  assert.ok(stored.includes('INTEREST')); // mind IS stored (consented)
});

test('WO32 consent: partial content stores only checked parts; empty content = opaque credit', async () => {
  // only objections consented
  const onlyObj = ev({ leadSessionId: 'lead_onlyobj', campaignKey: 'custom-consent', content: { obj: SCRIPT.obj, cats: SCRIPT.cats } });
  const ro = await call('POST', '/api/handoff', onlyObj, auth);
  assert.equal(ro.json.credited, true);
  const co = (await call('GET', '/api/script?id=' + ro.json.versionId)).json.content;
  assert.equal(co.script.length, 0); assert.equal(co.obj.length, 1); assert.equal(co.mind, null);
  // master unchecked → empty content → opaque credit, NO version
  const opaque = ev({ leadSessionId: 'lead_opaque', campaignKey: 'custom-consent', content: {} });
  const rop = await call('POST', '/api/handoff', opaque, auth);
  assert.equal(rop.json.credited, true); assert.equal(rop.json.versionId, null);
  assert.equal(Number((await q1('SELECT COUNT(*) c FROM handoff_events WHERE lead_session_id=?', 'lead_opaque')).c), 1);
  assert.equal((await q1('SELECT version_id FROM handoff_events WHERE lead_session_id=?', 'lead_opaque')).version_id, null);
  // agent name consented → stored as column, not in content
  const named = ev({ leadSessionId: 'lead_named', campaignKey: 'custom-named', content: { ...SCRIPT, agentName: 'Joe Agent' } });
  const rn = await call('POST', '/api/handoff', named, auth);
  const row = await q1('SELECT agent_name, content FROM script_versions WHERE id=?', rn.json.versionId);
  assert.equal(row.agent_name, 'Joe Agent');
  assert.ok(!row.content.includes('Joe Agent')); // name is a column, never in the template content
});

test('campaigns ranked separately; search + pagination; campaignHandoffs counts opaque credits; weekly shape', async () => {
  const e = ev({ campaignKey: 'agency', title: 'Agency Script' });
  await call('POST', '/api/handoff', e, auth);
  const lb = await call('GET', '/api/leaderboard?campaign=agent1');
  assert.equal(lb.statusCode, 200);
  assert.ok(lb.json.items[0].handoffs >= 1);
  assert.ok(lb.json.items.every((i, ix, a) => ix === 0 || a[ix - 1].handoffs >= i.handoffs));
  // WO34: weekly entry shape — label, entryKey, updatedAt, week window
  assert.equal(lb.json.week, 0);
  assert.ok(lb.json.weekStart > 0 && lb.json.weekEnd > lb.json.weekStart);
  assert.ok(lb.json.items[0].label && lb.json.items[0].entryKey && lb.json.items[0].updatedAt > 0);
  const lbA = await call('GET', '/api/leaderboard?campaign=agency');
  assert.equal(lbA.json.total, 1); assert.equal(lbA.json.items[0].title, 'Agency Script');
  const s = await call('GET', '/api/leaderboard?campaign=agent1&q=Opener');
  assert.ok(s.json.total >= 1);
  const p = await call('GET', '/api/leaderboard?campaign=agent1&page=2&pageSize=1');
  assert.equal(p.json.page, 2); assert.ok(p.json.items.length <= 1);
  assert.equal((await call('GET', '/api/leaderboard?campaign=../etc')).statusCode, 400);
  assert.equal((await call('GET', '/api/leaderboard?campaign=agent1&week=5')).statusCode, 400);
  assert.equal((await call('GET', '/api/leaderboard?campaign=agent1&week=-1')).statusCode, 400);
  const cc = await call('GET', '/api/leaderboard?campaign=custom-consent');
  assert.equal(cc.json.campaignHandoffs, 2); // onlyobj + opaque
});

test('script endpoint returns allowlisted v2 content; bad ids rejected', async () => {
  const lb = await call('GET', '/api/leaderboard?campaign=agent1');
  const id = lb.json.items[0].versionId;
  const r = await call('GET', '/api/script?id=' + id);
  assert.equal(r.statusCode, 200); assert.equal(r.json.content.schema, 'callassist-reusable-v2');
  assert.ok(!r.body.includes('Real Customer'));
  assert.equal((await call('GET', '/api/script?id=../../etc')).statusCode, 400);
  assert.equal((await call('GET', '/api/script?id=vnonexistent000000')).statusCode, 404);
});

test('rate limiting rejects bursts', async () => {
  let last;
  for (let i = 0; i < 32; i++) last = await call('POST', '/api/handoff', ev(), auth);
  assert.equal(last.statusCode, 429);
});

test('WO32 publish marks shared in D1; PII blocked; idempotent; never touches credits', async () => {
  await env.DB.prepare('DELETE FROM rate_limits').run();
  const base = await call('POST', '/api/handoff', ev({ leadSessionId: 'lead_pub_base' }), auth);
  const vid = base.json.versionId;
  const before = Number((await q1('SELECT COUNT(*) c FROM handoff_events')).c);
  const r1 = await call('POST', '/api/publish', { versionId: vid }, auth);
  assert.equal(r1.json.status, 'shared');
  assert.equal(Number((await q1('SELECT shared FROM script_versions WHERE id=?', vid)).shared), 1);
  const r2 = await call('POST', '/api/publish', { versionId: vid }, auth); // idempotent
  assert.equal(r2.json.status, 'shared');
  const lb = await call('GET', '/api/leaderboard?campaign=agent1');
  assert.equal(lb.json.items.find(i => i.versionId === vid).publication, 'shared');
  // PII-flagged version blocked
  const dirty = ev({ leadSessionId: 'lead_pii', campaignKey: 'custom-pii' });
  dirty.content = JSON.parse(JSON.stringify(SCRIPT));
  dirty.content.script[0].blocks[0].lines[0].t = 'call john@real.com now';
  const rp = await call('POST', '/api/handoff', dirty, auth);
  assert.equal(rp.json.credited, true); assert.ok(rp.json.piiFlag);
  const blocked = await call('POST', '/api/publish', { versionId: rp.json.versionId }, auth);
  assert.equal(blocked.json.status, 'review-required');
  assert.equal(Number((await q1('SELECT shared FROM script_versions WHERE id=?', rp.json.versionId)).shared), 0);
  assert.equal((await call('POST', '/api/publish', { versionId: 'vnonexistent000000' }, auth)).statusCode, 404);
  const after = Number((await q1('SELECT COUNT(*) c FROM handoff_events')).c);
  assert.ok(after > before); // only the handoffs added events; publish added none
});
/* ── WO34: weekly identity-keyed leaderboard entries ── */

test('WO34 weekStart: Friday 00:00 PT boundaries, DST-safe; weekStartFor walks weeks', () => {
  // Sun 2026-12-06 (PST) -> Fri 2026-12-04 00:00 PST = 08:00Z
  assert.equal(weekStart(Date.UTC(2026, 11, 6, 12)), Date.UTC(2026, 11, 4, 8));
  // Fri 2026-12-04 07:59Z = Thu 23:59 PT -> previous Friday Nov 27 08:00Z
  assert.equal(weekStart(Date.UTC(2026, 11, 4, 7, 59)), Date.UTC(2026, 10, 27, 8));
  // Fri 2026-12-04 08:00Z = Fri 00:00 PT -> same instant
  assert.equal(weekStart(Date.UTC(2026, 11, 4, 8)), Date.UTC(2026, 11, 4, 8));
  // DST fall-back: Sun 2026-11-01 -> Fri Oct 30 00:00 PDT = 07:00Z
  assert.equal(weekStart(Date.UTC(2026, 10, 1, 12)), Date.UTC(2026, 9, 30, 7));
  // DST spring-forward: Sun 2026-03-08 -> Fri Mar 6 00:00 PST = 08:00Z
  assert.equal(weekStart(Date.UTC(2026, 2, 8, 12)), Date.UTC(2026, 2, 6, 8));
  // walking back across the fall-back boundary keeps exact LA midnights
  const now = Date.UTC(2026, 10, 6, 12); // Fri Nov 6 PST
  assert.equal(weekStartFor(now, 0), Date.UTC(2026, 10, 6, 8));
  assert.equal(weekStartFor(now, 1), Date.UTC(2026, 9, 30, 7)); // Oct 30 PDT
  assert.equal(weekStartFor(now, 4), Date.UTC(2026, 9, 9, 7)); // Oct 9 PDT
});

test('WO34 overwrite: same agent first name = ONE entry, +1 per credited handoff, latest content wins', async () => {
  await env.DB.prepare('DELETE FROM rate_limits').run();
  const a = ev({ campaignKey: 'custom-weekly', recordAs: 'agent', firstName: 'Maria', leadSessionId: 'lead_maria_1' });
  const r1 = await call('POST', '/api/handoff', a, auth);
  assert.equal(r1.json.credited, true);
  const b = ev({ campaignKey: 'custom-weekly', recordAs: 'agent', firstName: 'Maria', leadSessionId: 'lead_maria_2' });
  b.content = JSON.parse(JSON.stringify(SCRIPT));
  b.content.script[0].blocks[0].lines[0].t = 'Maria updated line [NAME]';
  const r2 = await call('POST', '/api/handoff', b, auth);
  assert.equal(r2.json.credited, true);
  const lb = await call('GET', '/api/leaderboard?campaign=custom-weekly');
  assert.equal(lb.json.total, 1); // overwritten, not duplicated
  assert.equal(lb.json.items[0].label, 'Maria');
  assert.equal(lb.json.items[0].entryKey, 'agent:maria');
  assert.equal(lb.json.items[0].handoffs, 2);
  assert.equal(lb.json.items[0].versionId, r2.json.versionId); // latest content
  assert.ok(lb.json.items[0].preview.includes('Maria updated line'));
  assert.ok(lb.json.items[0].updatedAt >= lb.json.items[0].createdAt);
  // duplicate replay + non-credited same-session event never increment
  await call('POST', '/api/handoff', b, auth);
  const c = ev({ campaignKey: 'custom-weekly', recordAs: 'agent', firstName: 'Maria', leadSessionId: 'lead_maria_2' });
  const r3 = await call('POST', '/api/handoff', c, auth);
  assert.equal(r3.json.credited, false);
  const lb2 = await call('GET', '/api/leaderboard?campaign=custom-weekly');
  assert.equal(lb2.json.items[0].handoffs, 2);
});

test('WO34 identity keys: same file name merges; agent vs file are separate entries; validation', async () => {
  const f1 = ev({ campaignKey: 'custom-keys', recordAs: 'file', title: 'Solar Line', leadSessionId: 'lead_file_1' });
  const f2 = ev({ campaignKey: 'custom-keys', recordAs: 'file', title: 'Solar Line', leadSessionId: 'lead_file_2' });
  await call('POST', '/api/handoff', f1, auth);
  await call('POST', '/api/handoff', f2, auth);
  const g1 = ev({ campaignKey: 'custom-keys', recordAs: 'agent', firstName: 'Joe', leadSessionId: 'lead_joe_1' });
  await call('POST', '/api/handoff', g1, auth);
  const lb = await call('GET', '/api/leaderboard?campaign=custom-keys');
  assert.equal(lb.json.total, 2);
  const file = lb.json.items.find(i => i.entryKey === 'file:solar-line');
  const agent = lb.json.items.find(i => i.entryKey === 'agent:joe');
  assert.equal(file.handoffs, 2); assert.equal(file.label, 'Solar Line');
  assert.equal(agent.handoffs, 1);
  assert.equal(file.handoffs >= agent.handoffs, true); // ranked by handoffs
  // validation
  assert.equal((await call('POST', '/api/handoff', ev({ recordAs: 'banana' }), auth)).statusCode, 400);
  assert.equal((await call('POST', '/api/handoff', ev({ recordAs: 'agent', firstName: '' }), auth)).statusCode, 400);
  assert.equal((await call('POST', '/api/handoff', ev({ recordAs: 'agent' }), auth)).statusCode, 400);
});

test('WO34 opaque entries + weekly buckets: week=1..4 serve past weeks only', async () => {
  // master-unchecked style: recordAs present, empty content -> entry with no version
  const o = ev({ campaignKey: 'custom-opaque-week', recordAs: 'agent', firstName: 'Opie', leadSessionId: 'lead_opie_1', content: {} });
  const ro = await call('POST', '/api/handoff', o, auth);
  assert.equal(ro.json.credited, true); assert.equal(ro.json.versionId, null);
  const lb = await call('GET', '/api/leaderboard?campaign=custom-opaque-week');
  assert.equal(lb.json.total, 1);
  assert.equal(lb.json.items[0].versionId, null);
  assert.equal(lb.json.items[0].handoffs, 1);
  // later consented handoff under the same key attaches content
  const o2 = ev({ campaignKey: 'custom-opaque-week', recordAs: 'agent', firstName: 'Opie', leadSessionId: 'lead_opie_2' });
  await call('POST', '/api/handoff', o2, auth);
  const lb2 = await call('GET', '/api/leaderboard?campaign=custom-opaque-week');
  assert.equal(lb2.json.total, 1);
  assert.ok(lb2.json.items[0].versionId);
  assert.equal(lb2.json.items[0].handoffs, 2);
  // seed entries into the previous 4 weeks directly; they must appear ONLY under their week
  const now = Date.now();
  for (let w = 1; w <= 4; w++) {
    const ws = weekStartFor(now, w);
    await env.DB.prepare('INSERT INTO leaderboard_entries(campaign_key,entry_key,week_start,label,version_id,handoffs,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
      .bind('custom-weeks-hist', 'agent:past' + w, ws, 'Past ' + w, null, w, ws, ws).run();
  }
  const cur = await call('GET', '/api/leaderboard?campaign=custom-weeks-hist');
  assert.equal(cur.json.total, 0);
  for (let w = 1; w <= 4; w++) {
    const r = await call('GET', '/api/leaderboard?campaign=custom-weeks-hist&week=' + w);
    assert.equal(r.json.week, w);
    assert.equal(r.json.total, 1);
    assert.equal(r.json.items[0].label, 'Past ' + w);
    assert.equal(r.json.items[0].handoffs, w);
  }
});
