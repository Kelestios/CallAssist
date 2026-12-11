/* WO37 frontend tests: real index.html in jsdom with mocked fetch/window.open.
   Covers the preserved booking surface (Copy all, URL builder, preflight, launch
   counting edges), the new scoreboard UI (claim/sign-in/board/states), the local
   alias vs private name separation, and regressions. The legacy Explore directory /
   consent / handoff tests are retired with their features. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const HTML = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8');
const windows = [];
after(() => windows.forEach(w => { try { w.close(); } catch {} }));
const wait = ms => new Promise(r => setTimeout(r, ms));

function boot(seedDaily = true) {
  const dom = new JSDOM(HTML, { url: 'http://localhost:8000/', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) {
      w.fetch = () => Promise.reject(new Error('network mocked'));
      w.Element.prototype.scrollTo = function () {};
      w.Element.prototype.scrollIntoView = function () {};
      w.HTMLMediaElement.prototype.play = () => Promise.resolve();
      w.HTMLMediaElement.prototype.pause = () => {};
    } });
  const w = dom.window;
  // Seed the daily keys + a local alias so long-running tests are deterministic;
  // boot(false) exercises the first-visit daily sequence.
  if (seedDaily) w.eval("store.set('introSeen',true);store.set('themePickDay',dayKey());store.set('agentNameDay',dayKey());store.set('sfxPickDay',dayKey());SET.alias='Joe';saveSet()");
  w.document.getElementById('gSkip').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  // WO29: booking navigation is gated on a saved calendar link — seed one for flow tests.
  w.eval('CAL.url="https://booking.example.com/widget/bookings/test-campaign";saveCal()');
  windows.push(w);
  return w;
}
const click = (w, sel) => w.document.querySelector(sel).dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const setLead = (w, obj) => w.eval(`Object.assign(S.lead, ${JSON.stringify(obj)})`);
function mockFetch(w, routes) {
  w.__fetchLog = [];
  w.fetch = (url, opts) => {
    w.__fetchLog.push({ url: String(url), opts });
    for (const [prefix, resp] of Object.entries(routes))
      if (String(url).startsWith(prefix)) return Promise.resolve({ ok: resp.status < 400, status: resp.status, json: () => Promise.resolve(resp.body) });
    return Promise.reject(new Error('unmocked'));
  };
}
function mockOpen(w, blocked) {
  w.__opened = [];
  w.open = () => { if (blocked) return null; const win = { location: {}, close() {} }; w.__opened.push(win); return win; };
}
const CSRF = 'c'.repeat(48);
const CODE = 'ABCD-EFGH-JKMN-PQRS-TUVW-XY23';
function scoreRoutes(extra) {
  return Object.assign({
    '/api/score/me': { status: 401, body: { error: 'no-session' } },
    '/api/score/claim': { status: 200, body: { username: 'SolarSam', recoveryCode: CODE, csrfToken: CSRF, expiresAt: Date.now() + 86400000 } },
    '/api/score/signin': { status: 200, body: { username: 'SolarSam', csrfToken: CSRF, expiresAt: Date.now() + 86400000 } },
    '/api/score/signout': { status: 200, body: { status: 'signed-out' } },
    '/api/score/open': { status: 200, body: { counted: true, weekOpens: 1, allOpens: 1 } },
    '/api/score/board': { status: 200, body: { scope: 'week', cutoff: 'Monday 00:00 Asia/Manila', weekStart: Date.now(), weekEnd: Date.now() + 604800000, total: 0, items: [] } },
    '/api/score/rank': { status: 200, body: { username: 'SolarSam', week: { opens: 1, rank: 1 }, all: { opens: 1, rank: 1 } } }
  }, extra || {});
}
async function signIn(w) {
  w.eval(`SB.username='SolarSam';SB.csrf='${CSRF}'`);
}

/* ── preserved: Copy all + URL builder (unchanged surfaces) ── */

test('Copy all: populated fields once, Label: Value, campaign order, zero kept, no debug/internal data', () => {
  const w = boot();
  setLead(w, { name: "Test O'Neil & Sons", phone: '+15551234567', bill: 0, notes: 'Gate code 4411', date: '2026-12-02', time: '08:00' });
  const t = w.eval('qualCopyText()');
  const lines = t.split('\n');
  const labels = w.eval('FIELDS.map(f=>f.l)');
  const expectOrder = lines.map(l => l.split(':')[0]);
  const filtered = labels.filter(l => expectOrder.includes(l));
  assert.equal(JSON.stringify(expectOrder), JSON.stringify(filtered));
  assert.ok(t.includes("Full Name: Test O'Neil & Sons"));
  assert.ok(t.includes('Average monthly bill: 0'));
  assert.ok(t.includes('Additional notes: Gate code 4411'));
  assert.ok(t.includes('Date Time: 2026-12-02 08:00'));
  for (const banned of ['Verdict', 'Gates', 'Context', 'Custom tokens', 'Concerns', 'Company:', 'Agent:', 'APPOINTMENT', '—', 'Time confirmed'])
    assert.ok(!t.includes(banned), banned);
  assert.equal(lines.filter(l => l.startsWith('Full Name')).length, 1);
});

test('Copy all: partial answers allowed; empty desk gives honest feedback', () => {
  const w = boot();
  setLead(w, { phone: '555-0100' });
  assert.equal(w.eval('qualCopyText()'), 'Phone: 555-0100');
  const w2 = boot();
  assert.equal(w2.eval('qualCopyText()'), '');
  click(w2, '#btnCopyQual');
  assert.ok([...w2.document.querySelectorAll('.toast')].some(t => /Nothing to copy/i.test(t.textContent)));
});

test('URL builder: fixed destination, verified keys only, encoding, sensitive excluded by default', () => {
  const w = boot();
  setLead(w, { name: "Test O'Neil & Sons Ünïcode", phone: '+15551234567', address: "1 Test St, O'Fallon & Co", email: 'synthetic@example.com', company: 'PG&E Test', bill: '$286', homeType: 'Single-family', roofType: 'Shingle', shading: 'Yes', hasSolar: 'No', credit: '720', notes: 'private note' });
  const p = JSON.parse(w.eval('JSON.stringify(buildBookingPlan({}))'));
  const u = new URL(p.url);
  assert.equal(u.origin + u.pathname, 'https://api.leadconnectorhq.com/widget/bookings/northvelvetpath');
  assert.equal(u.searchParams.get('full_name'), "Test O'Neil & Sons Ünïcode");
  assert.equal(u.searchParams.get('phone'), '+15551234567');
  assert.equal(u.searchParams.get('electricity_provider'), 'PG&E Test');
  assert.equal(u.searchParams.get('average_monthly_electric_bill_(number)'), '286');
  assert.equal(u.searchParams.get('home_type'), 'Single Family Home');
  assert.equal(u.searchParams.get('roof_type'), 'Shingles');
  assert.equal(u.searchParams.get('roof_shading_(yes/no)'), 'Yes');
  assert.equal(u.searchParams.get('customer_have_solar_already?_(yes/no)'), 'No');
  assert.equal(u.searchParams.get('single_line_35lsp'), w.eval('SET.agent')); // Setter fallback = private real name
  assert.equal(u.searchParams.get('credit_score:'), null);
  assert.equal(u.searchParams.get('extra_notes:'), null);
  assert.ok(p.url.includes('%26') && p.url.includes('%27'));
  const p2 = JSON.parse(w.eval('JSON.stringify(buildBookingPlan({includeCredit:true,includeNotes:true}))'));
  const u2 = new URL(p2.url);
  assert.equal(u2.searchParams.get('credit_score:'), '720');
  assert.equal(u2.searchParams.get('extra_notes:'), 'private note');
});

test('URL builder: unsupported dropdown values and bad numerics omitted, empty fields omitted', () => {
  const w = boot();
  setLead(w, { homeType: 'Condo', roofType: 'Flat', bill: 'a lot', shading: 'maybe', email: '' });
  const p = JSON.parse(w.eval('JSON.stringify(buildBookingPlan({}))'));
  const u = new URL(p.url);
  assert.equal(u.searchParams.get('home_type'), null);
  assert.equal(u.searchParams.get('roof_type'), null);
  assert.equal(u.searchParams.get('average_monthly_electric_bill_(number)'), null);
  assert.equal(u.searchParams.get('roof_shading_(yes/no)'), null);
  assert.equal(u.searchParams.get('email'), null);
  setLead(w, { bill: 0 });
  const p2 = JSON.parse(w.eval('JSON.stringify(buildBookingPlan({}))'));
  assert.equal(new URL(p2.url).searchParams.get('average_monthly_electric_bill_(number)'), '0');
});

/* ── WO37 counting: deliberate launches only, idempotent retries, honest failures ── */

test('preflight cancel: no window, no point; confirm: opens the calendar and counts once when signed in', async () => {
  const w = boot(); mockOpen(w, false); await signIn(w);
  mockFetch(w, scoreRoutes());
  setLead(w, { name: 'Synth Lead' });
  click(w, '#btnBookCal');
  assert.equal(w.document.getElementById('bookPop').hidden, false);
  assert.ok(w.document.getElementById('bookList').textContent.includes('Synth Lead'));
  assert.ok(w.document.getElementById('bookScorePrivacy').textContent.includes('not</b> a booked appointment') || /not.*booked appointment/i.test(w.document.getElementById('bookScorePrivacy').textContent));
  click(w, '#bookCancel');
  assert.equal(w.document.getElementById('bookPop').hidden, true);
  assert.equal(w.__opened.length, 0);
  assert.equal(w.__fetchLog.filter(f => f.url === '/api/score/open').length, 0);
  click(w, '#btnBookCal');
  click(w, '#bookGo');
  await wait(50);
  assert.equal(w.__opened.length, 1);
  assert.ok(String(w.__opened[0].location.href).startsWith('https://api.leadconnectorhq.com/widget/bookings/northvelvetpath?'));
  const opens = w.__fetchLog.filter(f => f.url === '/api/score/open');
  assert.equal(opens.length, 1);
  const body = JSON.parse(opens[0].opts.body);
  assert.deepEqual(Object.keys(body), ['eventId']); // ONLY the event id is sent
  assert.equal(opens[0].opts.headers['x-csrf-token'], CSRF);
  assert.equal(w.eval('SB.last.status'), 'recorded');
  assert.equal(w.document.getElementById('bookPop').hidden, true);
});

test('rapid double-click counts once; a later deliberate reopen gets its own point', async () => {
  const w = boot(); mockOpen(w, false); await signIn(w);
  mockFetch(w, scoreRoutes());
  click(w, '#btnBookCal');
  click(w, '#bookGo'); click(w, '#bookGo'); // rapid double-click
  await wait(50);
  assert.equal(w.__opened.length, 1);
  assert.equal(w.__fetchLog.filter(f => f.url === '/api/score/open').length, 1);
  const ev1 = w.eval('SB.last.eventId');
  // deliberate reopen = new action, new event id, new point
  click(w, '#btnBookCal'); click(w, '#bookGo');
  await wait(50);
  assert.equal(w.__opened.length, 2);
  const opens = w.__fetchLog.filter(f => f.url === '/api/score/open');
  assert.equal(opens.length, 2);
  assert.notEqual(JSON.parse(opens[1].opts.body).eventId, ev1);
});

test('blocked popup: fallback link shown, point only after the fallback click', async () => {
  const w = boot(); mockOpen(w, true); await signIn(w);
  mockFetch(w, scoreRoutes());
  click(w, '#btnBookCal'); click(w, '#bookGo'); await wait(30);
  assert.equal(w.document.getElementById('bookFallback').hidden, false);
  assert.equal(w.__fetchLog.filter(f => f.url === '/api/score/open').length, 0);
  const a = w.document.getElementById('bookFallbackLink');
  assert.ok(a.href.startsWith('https://api.leadconnectorhq.com/widget/bookings/northvelvetpath'));
  a.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await wait(50);
  assert.equal(w.eval('SB.last.status'), 'recorded');
});

test('signed out: calendar still opens, honest not-recorded note, no scoring request', async () => {
  const w = boot(); mockOpen(w, false);
  mockFetch(w, scoreRoutes());
  click(w, '#btnBookCal'); click(w, '#bookGo'); await wait(30);
  assert.equal(w.__opened.length, 1);
  assert.equal(w.eval('SB.last.status'), 'signed-out');
  assert.equal(w.__fetchLog.filter(f => f.url === '/api/score/open').length, 0);
  assert.match(w.document.getElementById('bookScoreNote').textContent, /no point is recorded/i);
});

test('missing calendar link: nothing opens, no point, prompt to link', async () => {
  const w = boot(); mockOpen(w, false); await signIn(w);
  mockFetch(w, scoreRoutes());
  w.eval("CAL.url='';saveCal()");
  click(w, '#btnBookCal'); click(w, '#bookGo'); await wait(30);
  assert.equal(w.__opened.length, 0);
  assert.equal(w.__fetchLog.filter(f => f.url === '/api/score/open').length, 0);
  assert.ok([...w.document.querySelectorAll('.toast')].some(t => /Link Campaign Calendar/i.test(t.textContent)));
});

test('scoring failure: calendar stays open; bounded retries REUSE the same event id; 401 honest failure', async () => {
  const w = boot(); mockOpen(w, false); await signIn(w);
  mockFetch(w, scoreRoutes({ '/api/score/open': { status: 500, body: { error: 'write-failed' } } }));
  click(w, '#btnBookCal'); click(w, '#bookGo'); await wait(30);
  assert.equal(w.__opened.length, 1); // calendar opened despite scoring failure
  assert.equal(w.eval('SB.last.status'), 'pending');
  const ev1 = w.eval('SB.last.eventId');
  await wait(3200); // first retry at ~3s
  const opens = w.__fetchLog.filter(f => f.url === '/api/score/open');
  assert.equal(opens.length, 2);
  assert.equal(JSON.parse(opens[1].opts.body).eventId, ev1); // SAME id
  assert.equal(w.__opened.length, 1); // never reopened
  // 401 → failed + honest note, no retry loop
  const w2 = boot(); mockOpen(w2, false); await signIn(w2);
  mockFetch(w2, scoreRoutes({ '/api/score/open': { status: 401, body: { error: 'session-invalid' } } }));
  click(w2, '#btnBookCal'); click(w2, '#bookGo'); await wait(40);
  assert.equal(w2.eval('SB.last.status'), 'failed');
  assert.match(w2.document.getElementById('bookScoreNote').textContent, /NOT recorded/i);
  assert.equal(w2.__opened.length, 1);
  assert.equal(w2.__fetchLog.filter(f => f.url === '/api/score/open').length, 1);
});

/* ── WO37 scoreboard UI: claim / sign-in / board / states / sign-out ── */

test('claim: code shown once, CSRF memory-only, no secrets in localStorage, board loads', async () => {
  const w = boot();
  mockFetch(w, scoreRoutes());
  click(w, '#btnScore'); await wait(40);
  assert.equal(w.document.getElementById('scoreDrawer').classList.contains('open'), true);
  assert.equal(w.document.getElementById('sbSignedOut').hidden, false);
  // privacy explanation present at claim
  assert.match(w.document.getElementById('sbAuthCard').textContent, /never your real name/i);
  w.document.getElementById('sbUser').value = 'SolarSam';
  click(w, '#sbClaimBtn'); await wait(40);
  assert.equal(w.eval('SB.username'), 'SolarSam');
  assert.equal(w.eval('SB.csrf'), CSRF);
  assert.equal(w.document.getElementById('sbCodeShow').hidden, false);
  assert.equal(w.document.getElementById('sbCodeVal').textContent, CODE); // shown once
  assert.equal(w.document.getElementById('sbSignedIn').hidden, false);
  const lf = w.__fetchLog.find(f => f.url === '/api/score/claim');
  assert.deepEqual(Object.keys(JSON.parse(lf.opts.body)), ['username']); // only username sent
  // no secrets in localStorage
  const dump = Object.keys(w.localStorage).map(k => k + '=' + w.localStorage.getItem(k)).join('\n');
  assert.ok(!dump.includes(CSRF)); assert.ok(!dump.includes(CODE));
  // dismiss the code display clears it
  click(w, '#sbCodeDone');
  assert.equal(w.document.getElementById('sbCodeShow').hidden, true);
  assert.equal(w.document.getElementById('sbCodeVal').textContent, '');
  // taken username → honest error, stays signed out
  const w2 = boot();
  mockFetch(w2, scoreRoutes({ '/api/score/claim': { status: 409, body: { error: 'username-taken' } } }));
  click(w2, '#btnScore'); await wait(30);
  w2.document.getElementById('sbUser').value = 'Taken';
  click(w2, '#sbClaimBtn'); await wait(40);
  assert.match(w2.document.getElementById('sbAuthErr').textContent, /taken/i);
  assert.equal(w2.eval('SB.username'), null);
});

test('sign-in: username + code required; wrong code honest error; sign-out clears state', async () => {
  const w = boot();
  mockFetch(w, scoreRoutes());
  click(w, '#btnScore'); await wait(30);
  w.document.getElementById('sbSignUser').value = 'SolarSam';
  click(w, '#sbSigninBtn'); await wait(30); // no code
  assert.match(w.document.getElementById('sbAuthErr').textContent, /recovery code/i);
  assert.equal(w.__fetchLog.filter(f => f.url === '/api/score/signin').length, 0);
  w.document.getElementById('sbSignCode').value = CODE;
  click(w, '#sbSigninBtn'); await wait(40);
  assert.equal(w.eval('SB.username'), 'SolarSam');
  const si = w.__fetchLog.find(f => f.url === '/api/score/signin');
  assert.deepEqual(Object.keys(JSON.parse(si.opts.body)).sort(), ['code', 'username']);
  // sign out
  click(w, '#sbSignOut'); await wait(40);
  assert.equal(w.eval('SB.username'), null);
  assert.equal(w.eval('SB.csrf'), null);
  assert.equal(w.document.getElementById('sbSignedOut').hidden, false);
  const lo = w.__fetchLog.find(f => f.url === '/api/score/signout');
  assert.equal(lo.opts.headers['x-csrf-token'], CSRF);
  // wrong code
  const w2 = boot();
  mockFetch(w2, scoreRoutes({ '/api/score/signin': { status: 401, body: { error: 'signin-failed' } } }));
  click(w2, '#btnScore'); await wait(30);
  w2.document.getElementById('sbSignUser').value = 'SolarSam';
  w2.document.getElementById('sbSignCode').value = 'WRONG-CODE';
  click(w2, '#sbSigninBtn'); await wait(40);
  assert.match(w2.document.getElementById('sbAuthErr').textContent, /Sign-in failed/i);
  assert.equal(w2.eval('SB.username'), null);
});

test('board: tabs, top-three medals, ranked list, Your Rank, empty + error states', async () => {
  const w = boot(); await signIn(w);
  const items = [
    { alias: 'Alpha', rank: 1, opens: 9 }, { alias: 'Beta', rank: 2, opens: 5 },
    { alias: 'Gamma', rank: 3, opens: 2 }, { alias: 'SolarSam', rank: 4, opens: 1 }
  ];
  mockFetch(w, scoreRoutes({
    '/api/score/me': { status: 200, body: { username: 'SolarSam', csrfToken: CSRF, expiresAt: Date.now() + 86400000 } },
    '/api/score/board': { status: 200, body: { scope: 'week', cutoff: 'Monday 00:00 Asia/Manila', weekStart: 1, weekEnd: 604800001, total: 4, items } },
    '/api/score/rank': { status: 200, body: { username: 'SolarSam', week: { opens: 1, rank: 4 }, all: { opens: 3, rank: 2 } } }
  }));
  click(w, '#btnScore'); await wait(60);
  const top = w.document.getElementById('sbTop3').textContent;
  assert.ok(top.includes('🥇') && top.includes('🥈') && top.includes('🥉'));
  assert.ok(top.includes('Alpha') && top.includes('9 opens'));
  const list = w.document.getElementById('sbList').textContent;
  assert.ok(list.includes('Alpha') && list.includes('SolarSam') && list.includes('#4'));
  assert.ok(!list.includes('campaign') && !list.includes('script')); // alias/rank/opens only
  const you = w.document.getElementById('sbYou').textContent;
  assert.ok(you.includes('SolarSam (you)') && you.includes('1'));
  assert.match(w.document.getElementById('sbCutoff').textContent, /Monday 00:00 \(Asia\/Manila\)/);
  // All Time tab refetches with scope=all and shows the all-time Your Rank
  click(w, '#sbTabAll'); await wait(50);
  assert.equal(w.eval('SB.scope'), 'all');
  assert.ok(w.__fetchLog.some(f => f.url.includes('scope=all')));
  assert.equal(w.document.getElementById('sbTabAll').getAttribute('aria-selected'), 'true');
  assert.ok(w.document.getElementById('sbYou').textContent.includes('3'));
  // empty state
  const w2 = boot();
  mockFetch(w2, scoreRoutes());
  click(w2, '#btnScore'); await wait(50);
  assert.match(w2.document.getElementById('sbStatus').textContent, /No opens recorded yet/i);
  // error state + retry
  const w3 = boot();
  mockFetch(w3, scoreRoutes({ '/api/score/board': { status: 500, body: { error: 'internal' } } }));
  click(w3, '#btnScore'); await wait(50);
  assert.match(w3.document.getElementById('sbStatus').textContent, /unavailable/i);
  assert.ok(w3.document.getElementById('sbRetry'));
  mockFetch(w3, scoreRoutes());
  click(w3, '#sbRetry'); await wait(50);
  assert.match(w3.document.getElementById('sbStatus').textContent, /No opens recorded yet/i);
});

/* ── preserved: daily alias sequence (WO35/36) — now a LOCAL display alias ── */

test('daily sequence: alias -> theme -> sound -> spotlight intro, once/day each', async () => {
  const w = boot(false);
  await wait(950);
  const d = w.document;
  assert.equal(d.getElementById('agentNamePop').hidden, false);
  assert.equal(d.getElementById('themePick').hidden, true);
  assert.equal(d.getElementById('sfxPick').hidden, true);
  assert.equal(d.getElementById('tourLayer').hidden, true);
  assert.equal(d.getElementById('anName').value, ''); // never prefilled from the real name
  assert.ok(d.querySelector('#agentNamePop .lbl').textContent.includes('ALIAS'));
  assert.ok(d.getElementById('agentNamePop').textContent.includes('never your real name'));
  d.getElementById('anName').value = 'SolarSam';
  click(w, '#anGo');
  assert.equal(w.eval('SET.alias'), 'SolarSam');
  assert.equal(w.eval('SET.agent'), 'Joe'); // private call name untouched
  assert.equal(JSON.parse(w.localStorage.getItem('gceleste.v24.set')).alias, 'SolarSam');
  assert.equal(d.getElementById('agentAlias').value, 'SolarSam');
  assert.equal(JSON.parse(w.localStorage.getItem('gceleste.v24.agentNameDay')), w.eval('dayKey()'));
  assert.equal(d.getElementById('themePick').hidden, false);
  click(w, '#tpSkip');
  // WO43: theme hands off to the sound picker, not straight to the intro
  assert.equal(d.getElementById('sfxPick').hidden, false);
  assert.equal(d.getElementById('tourLayer').hidden, true);
  assert.equal(d.querySelectorAll('#spList .sp-opt').length, 7);
  click(w, '#spSkip');
  // sound hands off to the spotlight tour (no card)
  assert.equal(d.getElementById('tourLayer').hidden, false);
  assert.equal(w.eval('TOUR_ON'), true);
  assert.ok(d.getElementById('tourTitle').textContent.includes('Two views'));
  click(w, '#tourNext');
  assert.ok(d.getElementById('tourTitle').textContent.includes('Stage rail'));
  click(w, '#tourX');
  assert.equal(d.getElementById('tourLayer').hidden, true);
  assert.equal(JSON.parse(w.localStorage.getItem('gceleste.v24.introSeen')), true);
  w.eval('maybeAgentName()');
  assert.equal(d.getElementById('agentNamePop').hidden, true);
  // returning visitor: prefilled alias; Esc keeps it; empty confirm keeps it; Enter confirms
  const w2 = boot(false);
  w2.eval("SET.alias='KeepMe';SET.agent='Real Person'");
  await wait(950);
  const d2 = w2.document;
  assert.equal(d2.getElementById('anName').value, 'KeepMe');
  d2.dispatchEvent(new w2.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(w2.eval('SET.alias'), 'KeepMe');
  assert.equal(w2.eval('SET.agent'), 'Real Person');
  assert.equal(d2.getElementById('themePick').hidden, false);
  w2.eval("store.set('agentNameDay','');showAgentName()");
  d2.getElementById('anName').value = '';
  click(w2, '#anGo');
  assert.equal(w2.eval('SET.alias'), 'KeepMe');
  w2.eval("store.set('agentNameDay','');showAgentName()");
  d2.getElementById('anName').value = 'EnterAlias';
  d2.getElementById('anName').dispatchEvent(new w2.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.equal(w2.eval('SET.alias'), 'EnterAlias');
});

test('local alias vs private name vs claimed username: separation + export/import', async () => {
  const w = boot();
  w.eval("SET.agent='Real Person';SET.alias='SolarSam'");
  // Setter prefill keeps the PRIVATE real name; the scoreboard never sees it
  const plan = JSON.parse(w.eval('JSON.stringify(buildBookingPlan({}))'));
  assert.equal(new URL(plan.url).searchParams.get('single_line_35lsp'), 'Real Person');
  // Settings alias input commits locally
  const al = w.document.getElementById('agentAlias');
  al.value = 'NewAlias';
  al.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(w.eval('SET.alias'), 'NewAlias');
  assert.equal(w.eval('SET.agent'), 'Real Person');
  // claim prefill uses the local alias only if it fits the username charset
  mockFetch(w, scoreRoutes());
  click(w, '#btnScore'); await wait(30);
  assert.equal(w.document.getElementById('sbUser').value, 'NewAlias');
  // export carries settings.alias; SET_FROM string/empty/absent semantics
  const exp = JSON.parse(w.eval('JSON.stringify(fullProfile())'));
  assert.equal(exp.settings.alias, 'NewAlias');
  assert.equal(exp.settings.agent, 'Real Person');
  w.eval("SET_FROM({alias:'ImportedAlias'})");
  assert.equal(w.eval('SET.alias'), 'ImportedAlias');
  w.eval("SET_FROM({alias:123})");
  assert.equal(w.eval('SET.alias'), 'ImportedAlias');
  w.eval("SET_FROM({alias:''})");
  assert.equal(w.eval('SET.alias'), '');
  w.eval("SET_FROM({})");
  assert.equal(w.eval('SET.alias'), '');
});

/* ── regressions + retired-surface audit ── */

test('regressions: decks, export shape, F2 pins, hotkeys, read-only calendar, Terms', () => {
  const w = boot();
  assert.equal(w.eval('P.name'), 'Agency Script');
  assert.equal(w.eval('OBJ.length'), 24);
  w.eval("activate('builtin')");
  assert.equal(w.eval('SCRIPT.length'), 9);
  assert.equal(w.eval('OBJ.length'), 50);
  assert.equal(w.eval("OBJ.filter(o=>o.cat==='catmx16zjsqovyq').length"), 2);
  assert.equal(w.eval('S.pins.length'), 5);
  const keys = Object.keys(JSON.parse(w.eval('JSON.stringify(fullProfile())'))).sort();
  assert.deepEqual(keys, ['type', 'version', 'exported', 'name', 'kind', 'em', 'script', 'obj', 'cats', 'fields', 'gates', 'rules', 'pivPins', 'pivHide', 'pivOrd', 'pins', 'company', 'settings', 'calendar', 'views', 'cbs', 'mind', 'flow'].sort()); // WO42: 'flow' added; WO41: 'cbs'; WO40: 'shift' retired
  const pins = w.eval('S.pins.length');
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
  assert.equal(w.eval('S.pins.length'), pins);
  assert.ok(w.document.getElementById('btnHotkeys'));
  assert.equal(typeof w.eval('calRefresh'), 'function');
  assert.equal(w.eval('GHL_KNOWN && Object.keys(GHL_KNOWN).length'), 0);
  // Terms describes the scoreboard, not script sharing
  click(w, '#btnTerms');
  const terms = w.document.getElementById('termsPop').textContent;
  assert.ok(terms.includes('nickname') && terms.includes('Calendar Opens'));
  assert.ok(!terms.includes('Assembly script') && !terms.includes('Explore'));
  click(w, '#termsDismiss');
  assert.equal(w.document.getElementById('termsPop').hidden, true);
});

test('retired surface gone: no Explore directory, consent block, record popup or legacy token UI', () => {
  const w = boot();
  for (const id of ['btnExplore', 'exploreDrawer', 'exList', 'exSearch', 'exToken', 'exImportTa', 'exLoadPop', 'exWeekPop', 'recSignPop', 'bookRecord', 'bookRecFirst', 'bookRecItems', 'exAuthCard'])
    assert.equal(w.document.getElementById(id), null, id);
  assert.ok(w.document.getElementById('btnScore'));
  assert.ok(w.document.getElementById('scoreDrawer'));
  assert.equal(w.eval('typeof exLoadList'), 'undefined');
  assert.equal(w.eval('typeof wo24SendHandoff'), 'undefined');
  assert.equal(w.eval('typeof authSignIn'), 'undefined');
  // no legacy API calls on boot
  const w2 = boot();
  mockFetch(w2, scoreRoutes());
  w2.eval('sbMe()');
  return wait(30).then(() => {
    assert.ok(!w2.__fetchLog.some(f => /\/api\/(handoff|leaderboard|script|publish|auth)/.test(f.url)));
  });
});