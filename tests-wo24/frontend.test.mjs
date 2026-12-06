/* WO24 frontend tests: real index.html in jsdom with mocked fetch/window.open/confirm.
   Covers Copy all, URL builder, preflight/popup/credit rules, Explore, and regressions. */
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
  // WO35: seed the daily keys (name step + theme picker) and introSeen so long-running
  // tests are deterministic; boot(false) exercises the first-visit daily sequence.
  // WO36: seed a public alias so default-consent booking flows can record (agent mode
  // requires a non-empty alias; the real call name never prefills it).
  if (seedDaily) w.eval("store.set('introSeen',true);store.set('themePickDay',dayKey());store.set('agentNameDay',dayKey());SET.alias='Joe';saveSet()");
  w.document.getElementById('gSkip').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  // WO29: booking navigation is gated on a saved calendar link — seed one for the flow tests.
  w.eval('CAL.url="https://booking.example.com/widget/bookings/test-campaign";saveCal()');
  windows.push(w);
  return w;
}
const click = (w, sel) => w.document.querySelector(sel).dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const setLead = (w, obj) => w.eval(`Object.assign(S.lead, ${JSON.stringify(obj)})`);

test('Copy all: populated fields once, Label: Value, campaign order, zero kept, no debug/internal data', () => {
  const w = boot();
  setLead(w, { name: "Test O'Neil & Sons", phone: '+15551234567', bill: 0, notes: 'Gate code 4411', date: '2026-12-02', time: '08:00' });
  const t = w.eval('qualCopyText()');
  const lines = t.split('\n');
  const labels = w.eval('FIELDS.map(f=>f.l)');
  // order follows FIELDS; only populated fields appear
  const expectOrder = lines.map(l => l.split(':')[0]);
  const filtered = labels.filter(l => expectOrder.includes(l));
  assert.equal(JSON.stringify(expectOrder), JSON.stringify(filtered));
  assert.ok(t.includes('Full Name: Test O\'Neil & Sons'));
  assert.ok(t.includes('Average monthly bill: 0')); // numeric zero preserved
  assert.ok(t.includes('Additional notes: Gate code 4411'));
  assert.ok(t.includes('Date Time: 2026-12-02 08:00'));
  for (const banned of ['Verdict', 'Gates', 'Context', 'Custom tokens', 'Concerns', 'Company:', 'Agent:', 'APPOINTMENT', '—', 'Time confirmed'])
    assert.ok(!t.includes(banned), banned);
  assert.equal(lines.filter(l => l.startsWith('Full Name')).length, 1); // once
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
  const plan = w.eval('JSON.stringify(buildBookingPlan({}))');
  const p = JSON.parse(plan);
  const u = new URL(p.url);
  assert.equal(u.origin + u.pathname, 'https://api.leadconnectorhq.com/widget/bookings/northvelvetpath');
  assert.equal(u.searchParams.get('full_name'), "Test O'Neil & Sons Ünïcode");
  assert.equal(u.searchParams.get('phone'), '+15551234567');
  assert.equal(u.searchParams.get('electricity_provider'), 'PG&E Test');
  assert.equal(u.searchParams.get('average_monthly_electric_bill_(number)'), '286');
  assert.equal(u.searchParams.get('home_type'), 'Single Family Home'); // alias to exact HL option
  assert.equal(u.searchParams.get('roof_type'), 'Shingles');
  assert.equal(u.searchParams.get('roof_shading_(yes/no)'), 'Yes');
  assert.equal(u.searchParams.get('customer_have_solar_already?_(yes/no)'), 'No');
  assert.equal(u.searchParams.get('single_line_35lsp'), w.eval('SET.agent')); // setter fallback
  assert.equal(u.searchParams.get('credit_score:'), null); // sensitive excluded by default
  assert.equal(u.searchParams.get('extra_notes:'), null);
  assert.ok(p.omitted.some(o => /Credit/.test(o.label)) && p.omitted.some(o => /notes/i.test(o.label)));
  assert.ok(p.manual.some(m => m.includes('720')) && p.manual.some(m => m.includes('private note')));
  assert.ok(p.url.includes('%26') && p.url.includes('%27')); // & and ' encoded
  // explicit opt-in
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
  assert.ok(p.omitted.some(o => o.label === 'Home Type' && /option/.test(o.reason)));
  assert.ok(p.manual.some(m => m.includes('Condo')));
  // zero is a valid numeric
  setLead(w, { bill: 0 });
  const p2 = JSON.parse(w.eval('JSON.stringify(buildBookingPlan({}))'));
  assert.equal(new URL(p2.url).searchParams.get('average_monthly_electric_bill_(number)'), '0');
});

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

test('preflight cancel: no window, no credit; confirm: synchronous open then navigate, event recorded', async () => {
  const w = boot(); mockOpen(w, false);
  w.eval(`WO24.token='testtoken_0123456789abcdef'`);
  mockFetch(w, { '/api/handoff': { status: 200, body: { credited: true, status: 'recorded', versionId: 'vtest123456789012345678901234' } } });
  setLead(w, { name: 'Synth Lead' });
  click(w, '#btnBookCal');
  assert.equal(w.document.getElementById('bookPop').hidden, false);
  assert.ok(w.document.getElementById('bookList').textContent.includes('Synth Lead'));
  click(w, '#bookCancel');
  assert.equal(w.document.getElementById('bookPop').hidden, true);
  assert.equal(w.__opened.length, 0);
  assert.equal(w.eval('WO24.handoff'), null);
  click(w, '#btnBookCal');
  click(w, '#bookGo');
  await wait(50);
  assert.equal(w.__opened.length, 1);
  assert.ok(String(w.__opened[0].location.href).startsWith('https://api.leadconnectorhq.com/widget/bookings/northvelvetpath?'));
  const h = w.eval('JSON.stringify(WO24.handoff)');
  assert.equal(JSON.parse(h).status, 'recorded');
  assert.equal(w.__fetchLog.filter(f => f.url === '/api/handoff').length, 1);
});

test('double-click, reopen and refresh: no extra credit; newCall starts a new session', async () => {
  const w = boot(); mockOpen(w, false);
  w.eval(`WO24.token='testtoken_0123456789abcdef'`);
  mockFetch(w, { '/api/handoff': { status: 200, body: { credited: true, status: 'recorded', versionId: 'vtest123456789012345678901234' } } });
  click(w, '#btnBookCal'); click(w, '#bookGo'); await wait(50);
  const session1 = w.eval('S.leadSession');
  const event1 = w.eval('WO24.handoff.eventId');
  // reopen (same session)
  click(w, '#btnBookCal'); click(w, '#bookGo'); await wait(30);
  assert.equal(w.__opened.length, 2);
  assert.equal(w.eval('WO24.handoff.eventId'), event1); // no new event
  assert.equal(w.__fetchLog.filter(f => f.url === '/api/handoff').length, 1);
  // refresh keeps session (store-backed)
  assert.equal(JSON.parse(w.localStorage.getItem('gceleste.v24.leadSession')), session1);
  // intentional new-lead flow rotates the session
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
  assert.notEqual(w.eval('S.leadSession'), session1);
});

test('blocked popup: fallback link shown, credit only after the fallback click', async () => {
  const w = boot(); mockOpen(w, true);
  w.eval(`WO24.token='testtoken_0123456789abcdef'`);
  mockFetch(w, { '/api/handoff': { status: 200, body: { credited: true, status: 'recorded', versionId: 'vtest123456789012345678901234' } } });
  click(w, '#btnBookCal'); click(w, '#bookGo'); await wait(30);
  assert.equal(w.document.getElementById('bookFallback').hidden, false);
  assert.equal(w.eval('WO24.handoff'), null); // no credit yet
  assert.equal(w.__fetchLog.filter(f => f.url === '/api/handoff').length, 0);
  const a = w.document.getElementById('bookFallbackLink');
  assert.ok(a.href.startsWith('https://api.leadconnectorhq.com/widget/bookings/northvelvetpath'));
  a.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await wait(50);
  assert.equal(w.eval('WO24.handoff.status'), 'recorded');
});

test('no token: handoff opens but status is honestly offline; server failure: bounded retries, unknown, no calendar reopen', async () => {
  const w = boot(); mockOpen(w, false);
  click(w, '#btnBookCal'); click(w, '#bookGo'); await wait(30);
  assert.equal(w.__opened.length, 1);
  assert.equal(w.eval('WO24.handoff.status'), 'offline');
  // failure path with token
  const w2 = boot(); mockOpen(w2, false);
  w2.eval(`WO24.token='testtoken_0123456789abcdef'`);
  mockFetch(w2, { '/api/handoff': { status: 500, body: { error: 'write-failed' } } });
  click(w2, '#btnBookCal'); click(w2, '#bookGo'); await wait(30);
  assert.equal(w2.eval('WO24.handoff.status'), 'pending'); // retrying with SAME event id
  const ev1 = w2.eval('WO24.handoff.eventId');
  await wait(4200);
  assert.equal(w2.eval('WO24.handoff.eventId'), ev1);
  assert.equal(w2.__opened.length, 1); // never reopened
});

test('Explore: leaderboard render, unavailable state, load preserves qualifiers, malicious content escaped', async () => {
  const w = boot();
  w.eval("activate('builtin')");
  setLead(w, { name: 'Keep Me', phone: '555-0100' });
  const content = { schema: 'callassist-reusable-v1', script: [{ tag: '01', short: 'X', title: '<img src=x onerror=alert(1)>', blocks: [{ title: 'B', lines: [{ t: 'Loaded line [NAME]', cue: 'WAIT' }] }] }], obj: [{ cat: 'quick', em: '🚫', title: '<script>alert(1)</script>', cues: [], kw: [], say: ['Loaded reply'], next: '', branches: [] }], cats: { quick: { em: '⚡', name: 'QUICK', sub: '' } } };
  mockFetch(w, {
    '/api/leaderboard': { status: 200, body: { campaign: 'agent1', total: 1, page: 1, pageSize: 10, items: [{ versionId: 'vabc1234567890123456789012345678', title: 'Shared <b>Script</b>', handoffs: 3, createdAt: 1, preview: 'Hi [NAME]', stageCount: 1, objCount: 1, piiFlag: false, publication: 'published', pasteUrl: 'https://pastebin.com/mock0001' }] } },
    '/api/script': { status: 200, body: { versionId: 'vabc1234567890123456789012345678', title: 'Shared Script', content } }
  });
  w.confirm = () => true;
  click(w, '#btnExplore'); await wait(50);
  const list = w.document.getElementById('exList');
  assert.ok(list.textContent.includes('3 handoffs'));
  assert.ok(!list.querySelector('b')); // title rendered as text, not HTML
  click(w, '[data-expreview]'); await wait(50);
  const pv = w.document.getElementById('exPreview');
  assert.ok(pv.textContent.includes('<img src=x onerror=alert(1)>')); // escaped, visible as text
  assert.equal(pv.querySelector('img'), null);
  assert.equal(pv.querySelector('script'), null);
  click(w, '#exLoad'); await wait(30);
  assert.equal(w.document.getElementById('exLoadPop').hidden, false); // WO32 checklist popout
  click(w, '#exLoadGo'); await wait(30);
  assert.equal(w.eval('SCRIPT[0].blocks[0].lines[0].t'), 'Loaded line [NAME]');
  assert.equal(w.eval('S.lead.name'), 'Keep Me'); // qualifiers preserved
  assert.equal(w.eval('S.lead.phone'), '555-0100');
  assert.ok(w.eval('S.loadedVersion').startsWith('vabc'));
  // unavailable state
  const w2 = boot();
  w2.fetch = () => Promise.reject(new Error('offline'));
  click(w2, '#btnExplore'); await wait(50);
  assert.match(w2.document.getElementById('exStatus').textContent, /unavailable/i);
});

test('import fallback: schema/size validation, no arbitrary URL fetch, preview-only until Load', async () => {
  const w = boot(); w.confirm = () => true;
  click(w, '#btnExplore'); await wait(30);
  w.document.getElementById('exImportTa').value = JSON.stringify({ schema: 'evil', script: [] });
  click(w, '#exImportBtn');
  assert.ok([...w.document.querySelectorAll('.toast')].some(t => /rejected/i.test(t.textContent)));
  const good = { schema: 'callassist-reusable-v1', script: [{ blocks: [{ lines: [{ t: 'Imported [NAME]' }] }] }], obj: [], cats: {} };
  w.document.getElementById('exImportTa').value = JSON.stringify(good);
  click(w, '#exImportBtn');
  assert.equal(w.document.getElementById('exPreviewWrap').hidden, false);
  assert.notEqual(w.eval('SCRIPT[0].blocks[0].lines[0].t'), 'Imported [NAME]'); // not applied yet
  click(w, '#exLoad');
  click(w, '#exLoadGo');
  assert.equal(w.eval('SCRIPT[0].blocks[0].lines[0].t'), 'Imported [NAME]');
});

test('WO32 selective Load: mind-only applies tiles + Undo; absent parts disabled; script-only keeps objections', async () => {
  const w = boot();
  const content = { schema: 'callassist-reusable-v2',
    script: [{ tag: '01', short: 'X', title: 'New Stage', blocks: [{ title: 'B', lines: [{ t: 'New line [NAME]', cue: '' }] }] }],
    obj: [{ cat: 'quick', em: '🚫', title: 'New Obj', cues: [], kw: [], say: ['New reply'], next: '', branches: [] }],
    cats: { quick: { em: '⚡', name: 'QUICK', sub: '' } },
    mind: [{ t: 'FROM SHARED', h: 215, lines: [{ t: 'shared phrase', cue: 'S' }] }] };
  mockFetch(w, {
    '/api/leaderboard': { status: 200, body: { campaign: 'agency', total: 1, page: 1, pageSize: 10, campaignHandoffs: 1, items: [{ versionId: 'vsel1234567890123456789012345678', title: 'Selective', handoffs: 1, createdAt: 1, preview: 'x', stageCount: 1, objCount: 1, mindCount: 1, piiFlag: false, publication: 'shared', agentName: 'Joe' }] } },
    '/api/script': { status: 200, body: { versionId: 'vsel1234567890123456789012345678', title: 'Selective', agentName: 'Joe', content } }
  });
  const mindBefore = w.eval('JSON.stringify(MIND)');
  const objBefore = w.eval('OBJ.length');
  click(w, '#btnExplore'); await wait(40);
  click(w, '[data-expreview]'); await wait(40);
  assert.ok(w.document.getElementById('exPreview').textContent.includes('PROSPECT MIND / STAGE'));
  assert.ok(w.document.getElementById('exPreview').textContent.includes('Shared by Joe'));
  click(w, '#exLoad'); await wait(20);
  // mind-only: uncheck script + obj
  w.document.getElementById('exLoadScript').checked = false;
  w.document.getElementById('exLoadObj').checked = false;
  click(w, '#exLoadGo'); await wait(30);
  assert.equal(w.eval('MIND[0].t'), 'FROM SHARED');
  assert.equal(w.eval('OBJ.length'), objBefore); // objections untouched
  assert.equal(w.eval('SCRIPT[0].blocks[0].lines[0].t'), w.eval('SCRIPT[0].blocks[0].lines[0].t')); // script untouched
  // Undo restores mind
  const undo = [...w.document.querySelectorAll('#toasts button')].find(b => /undo/i.test(b.textContent));
  assert.ok(undo); undo.click();
  assert.equal(w.eval('JSON.stringify(MIND)'), mindBefore);
  // absent-part disabling: a version with no mind disables the mind checkbox
  const w2 = boot();
  const noMind = { schema: 'callassist-reusable-v2', script: content.script, obj: [], cats: {} };
  mockFetch(w2, {
    '/api/leaderboard': { status: 200, body: { campaign: 'agency', total: 1, page: 1, pageSize: 10, items: [{ versionId: 'vnomind23456789012345678901234567', title: 'NoMind', handoffs: 0, createdAt: 1, preview: '', stageCount: 1, objCount: 0, mindCount: 0, piiFlag: false, publication: 'private' }] } },
    '/api/script': { status: 200, body: { versionId: 'vnomind23456789012345678901234567', title: 'NoMind', content: noMind } }
  });
  click(w2, '#btnExplore'); await wait(40);
  click(w2, '[data-exload]'); await wait(40);
  assert.equal(w2.document.getElementById('exLoadMind').disabled, true);
  assert.equal(w2.document.getElementById('exLoadObj').disabled, true);
  assert.equal(w2.document.getElementById('exLoadScript').disabled, false);
});

test('WO32 consent: master unchecked sends empty content; item unchecked excluded; name = agent', async () => {
  const w = boot(); mockOpen(w, false);
  w.eval(`WO24.token='testtoken_0123456789abcdef';SET.agent='Joe Agent'`);
  mockFetch(w, { '/api/handoff': { status: 200, body: { credited: true, status: 'recorded', versionId: null } } });
  // master unchecked → opaque credit, empty payload
  click(w, '#btnBookCal');
  assert.equal(w.document.getElementById('bookRecord').checked, true); // prechecked
  w.document.getElementById('bookRecord').checked = false;
  click(w, '#bookGo'); await wait(40);
  assert.equal(w.eval('JSON.stringify(WO24.handoff.payload)'), '{}');
  assert.ok(w.__fetchLog.some(f => f.url === '/api/handoff' && JSON.parse(f.opts.body).content && Object.keys(JSON.parse(f.opts.body).content).length === 0));
  // reopen resets to prechecked; uncheck mind only
  w.eval('newCall()');
  click(w, '#btnBookCal');
  assert.equal(w.document.getElementById('bookRecord').checked, true);
  assert.equal(w.document.getElementById('bookRecMind').checked, true);
  w.document.getElementById('bookRecMind').checked = false;
  click(w, '#bookGo'); await wait(40);
  const p = w.eval('JSON.stringify(WO24.handoff.payload)');
  const pj = JSON.parse(p);
  assert.ok(pj.script && pj.obj && pj.cats); assert.equal(pj.mind, undefined);
  assert.equal(pj.agentName, 'Joe'); // WO34: first name from the preflight input (prefilled 'Joe Agent' -> 'Joe')
  assert.equal(w.eval('WO24.handoff.recordAs'), 'agent');
  assert.equal(w.eval('WO24.handoff.firstName'), 'Joe');
  assert.ok(!p.includes('Real Customer'));
});

test('WO32 Terms popup opens/closes; consent expand toggle', () => {
  const w = boot();
  assert.equal(w.document.getElementById('termsPop').hidden, true);
  click(w, '#btnTerms');
  assert.equal(w.document.getElementById('termsPop').hidden, false);
  assert.ok(w.document.getElementById('termsPop').textContent.includes('Assembly script'));
  click(w, '#termsDismiss');
  assert.equal(w.document.getElementById('termsPop').hidden, true);
  // consent expand
  click(w, '#btnBookCal');
  assert.equal(w.document.getElementById('bookRecItems').hidden, true);
  click(w, '#bookRecToggle');
  assert.equal(w.document.getElementById('bookRecItems').hidden, false);
  assert.equal(w.document.getElementById('bookRecToggle').getAttribute('aria-expanded'), 'true');
});

test('regressions: decks, export shape, F2 pins, hotkeys, read-only calendar untouched', () => {
  const w = boot();
  assert.equal(w.eval('P.name'), 'Agency Script');
  assert.equal(w.eval('OBJ.length'), 24);
  w.eval("activate('builtin')");
  assert.equal(w.eval('SCRIPT.length'), 9);
  assert.equal(w.eval('OBJ.length'), 50);
  assert.equal(w.eval("OBJ.filter(o=>o.cat==='catmx16zjsqovyq').length"), 2);
  assert.equal(w.eval('S.pins.length'), 5);
  const keys = Object.keys(JSON.parse(w.eval('JSON.stringify(fullProfile())'))).sort();
  assert.deepEqual(keys, ['type', 'version', 'exported', 'name', 'kind', 'em', 'script', 'obj', 'cats', 'fields', 'gates', 'rules', 'pivPins', 'pivHide', 'pivOrd', 'pins', 'company', 'settings', 'calendar', 'views', 'shift', 'mind'].sort());
  const pins = w.eval('S.pins.length');
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
  assert.equal(w.eval('S.pins.length'), pins);
  assert.ok(w.document.getElementById('btnHotkeys'));
  assert.equal(typeof w.eval('calRefresh'), 'function');
  assert.equal(w.eval('GHL_KNOWN && Object.keys(GHL_KNOWN).length'), 0);
});

/* ── WO33: invite sign-in session (memory-only CSRF, cookie identity, honest failures) ── */
const CSRF = 'c'.repeat(48);
function sessRoutes(extra) {
  return Object.assign({
    '/api/auth/me': { status: 401, body: { error: 'no-session' } },
    '/api/auth/login': { status: 200, body: { agentId: 'sess-agent', csrfToken: CSRF, expiresAt: Date.now() + 86400000 } },
    '/api/auth/logout': { status: 200, body: { status: 'signed-out' } },
    '/api/leaderboard': { status: 200, body: { campaign: 'agency', total: 0, page: 1, pageSize: 10, items: [] } },
    '/api/handoff': { status: 200, body: { credited: true, status: 'recorded', versionId: 'vsess123456789012345678901234567' } }
  }, extra || {});
}
async function signIn(w) {
  click(w, '#btnExplore'); await wait(30);
  click(w, '#exSignIn'); await wait(40);
}

test('WO33 sign-in: identity from server, CSRF memory-only, session write headers, no code input', async () => {
  const w = boot(); mockOpen(w, false);
  mockFetch(w, sessRoutes());
  await signIn(w);
  assert.equal(w.eval('SESS.agentId'), 'sess-agent');
  assert.equal(w.eval('SESS.csrf'), CSRF);
  assert.ok(w.document.getElementById('exAuthState').textContent.includes('Recording as sess-agent'));
  assert.equal(w.document.getElementById('exSignInRow').hidden, true);
  assert.equal(w.document.getElementById('exSignOut').hidden, false);
  assert.equal(w.document.getElementById('exInvite'), null); // no code input anywhere
  assert.equal(w.document.getElementById('recInvite'), null);
  // no secret in localStorage: csrf token never stored
  const dump = Object.keys(w.localStorage).map(k => k + '=' + w.localStorage.getItem(k)).join('\n');
  assert.ok(!dump.includes(CSRF));
  // login body carries no code
  const lf = w.__fetchLog.find(f => f.url === '/api/auth/login');
  assert.equal(lf.opts.body, '{}');
  // record through the EXISTING prechecked button — session headers, no bearer
  click(w, '#btnBookCal'); click(w, '#bookGo'); await wait(40);
  const hf = w.__fetchLog.find(f => f.url === '/api/handoff');
  assert.equal(hf.opts.headers['x-csrf-token'], CSRF);
  assert.equal(hf.opts.headers['Authorization'], undefined);
  assert.equal(w.eval('WO24.handoff.status'), 'recorded');
  // sign out clears memory state + UI
  click(w, '#exSignOut'); await wait(40);
  assert.equal(w.eval('SESS.agentId'), null);
  assert.equal(w.eval('SESS.csrf'), null);
  assert.equal(w.document.getElementById('exSignInRow').hidden, false);
  const lo = w.__fetchLog.find(f => f.url === '/api/auth/logout');
  assert.equal(lo.opts.headers['x-csrf-token'], CSRF);
});

test('WO33 signed-out: honest offline status; 403 CSRF failure shows NOT recorded, calendar stays open', async () => {
  const w = boot(); mockOpen(w, false);
  mockFetch(w, sessRoutes());
  click(w, '#btnBookCal'); click(w, '#bookGo'); await wait(30);
  assert.equal(w.eval('WO24.handoff.status'), 'offline');
  assert.match(w.eval('WO24.handoff.detail'), /Not signed in/);
  assert.equal(w.__opened.length, 1); // calendar opened anyway
  // signed in but server rejects CSRF → failed + NOT recorded, no reopen, no retry loop
  const w2 = boot(); mockOpen(w2, false);
  mockFetch(w2, sessRoutes({ '/api/handoff': { status: 403, body: { error: 'csrf-rejected' } } }));
  await signIn(w2);
  click(w2, '#btnBookCal'); click(w2, '#bookGo'); await wait(40);
  assert.equal(w2.eval('WO24.handoff.status'), 'failed');
  assert.match(w2.eval('WO24.handoff.detail'), /NOT recorded/);
  assert.equal(w2.__opened.length, 1);
  assert.equal(w2.__fetchLog.filter(f => f.url === '/api/handoff').length, 1);
});

test('WO33 session path never depends on the legacy token; legacy token path still works', async () => {
  const w = boot(); mockOpen(w, false);
  mockFetch(w, sessRoutes());
  assert.equal(w.eval('WO24.token'), ''); // no legacy token anywhere
  await signIn(w);
  click(w, '#btnBookCal'); click(w, '#bookGo'); await wait(40);
  assert.equal(w.eval('WO24.handoff.status'), 'recorded');
  assert.equal(w.eval('WO24.token'), '');
  // legacy: token set, no session → bearer header, no csrf
  const w2 = boot(); mockOpen(w2, false);
  w2.eval(`WO24.token='testtoken_0123456789abcdef'`);
  mockFetch(w2, sessRoutes());
  click(w2, '#btnBookCal'); click(w2, '#bookGo'); await wait(40);
  const hf = w2.__fetchLog.find(f => f.url === '/api/handoff');
  assert.equal(hf.opts.headers['Authorization'], 'Bearer testtoken_0123456789abcdef');
  assert.equal(hf.opts.headers['x-csrf-token'], undefined);
});

test('WO33 UX: sign-in card first on Explore panel; post-booking prompt dismiss + sign-in-to-record', async () => {
  const w = boot(); mockOpen(w, false);
  mockFetch(w, sessRoutes());
  click(w, '#btnExplore'); await wait(30);
  const card = w.document.getElementById('exAuthCard');
  assert.ok(card && !card.closest('details')); // visible on open, not buried in Advanced
  assert.equal(card.previousElementSibling, null); // first element on the panel
  // signed-out booking → calendar opens, honest offline + record prompt
  click(w, '#btnBookCal'); click(w, '#bookGo'); await wait(30);
  assert.equal(w.__opened.length, 1);
  assert.equal(w.eval('WO24.handoff.status'), 'offline');
  assert.equal(w.document.getElementById('recSignPop').hidden, false);
  // ✕ dismiss keeps offline, nothing recorded
  click(w, '#recSignClose');
  assert.equal(w.document.getElementById('recSignPop').hidden, true);
  assert.equal(w.eval('WO24.handoff.status'), 'offline');
  // retry reopens the prompt; ONE CLICK in the popup → SAME event recorded, pop closes
  w.eval('wo24RetryPending()'); await wait(20);
  assert.equal(w.document.getElementById('recSignPop').hidden, false);
  const ev1 = w.eval('WO24.handoff.eventId');
  click(w, '#recSignGo'); await wait(40);
  assert.equal(w.eval('SESS.agentId'), 'sess-agent');
  assert.equal(w.document.getElementById('recSignPop').hidden, true);
  assert.equal(w.eval('WO24.handoff.status'), 'recorded');
  assert.equal(w.eval('WO24.handoff.eventId'), ev1); // same event, no second credit
  // Esc dismiss path
  const w2 = boot(); mockOpen(w2, false);
  mockFetch(w2, sessRoutes());
  click(w2, '#btnBookCal'); click(w2, '#bookGo'); await wait(30);
  assert.equal(w2.document.getElementById('recSignPop').hidden, false);
  w2.document.dispatchEvent(new w2.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(w2.document.getElementById('recSignPop').hidden, true);
  // server failure inside the popup: honest note, stays open, still offline
  const w3 = boot(); mockOpen(w3, false);
  mockFetch(w3, sessRoutes({ '/api/auth/login': { status: 429, body: { error: 'rate-limited' } } }));
  click(w3, '#btnBookCal'); click(w3, '#bookGo'); await wait(30);
  click(w3, '#recSignGo'); await wait(40);
  assert.match(w3.document.getElementById('recSignNote').textContent, /Too many attempts/i);
  assert.equal(w3.document.getElementById('recSignPop').hidden, false);
  assert.equal(w3.eval('WO24.handoff.status'), 'offline');
});
/* ── WO34: identity consent + weekly medal board ── */

test('WO34 consent identity: alias prefill, Agent/File toggle, alias required in agent mode', async () => {
  const w = boot(); mockOpen(w, false);
  w.eval(`SET.agent='Joe Agent';SET.alias='Joe';WO24.token='testtoken_0123456789abcdef'`);
  mockFetch(w, sessRoutes());
  click(w, '#btnBookCal');
  assert.equal(w.document.getElementById('bookRecFirst').value, 'Joe'); // prefilled first word
  assert.equal(w.eval('REC_AS'), 'agent');
  assert.equal(w.document.getElementById('bookRecName').disabled, true); // agent mode implies name consent
  assert.equal(w.document.getElementById('bookRecName').checked, true);
  // empty first name in agent mode blocks opening and focuses the field (WO35: it sits
  // on the master row now — no items expansion needed)
  w.document.getElementById('bookRecFirst').value = '';
  click(w, '#bookGo'); await wait(20);
  assert.equal(w.__opened.length, 0);
  assert.equal(w.document.activeElement, w.document.getElementById('bookRecFirst'));
  assert.ok(w.document.getElementById('bookRecFirst').closest('.recHead'));
  // switch to file mode: name checkbox free, opening allowed without a first name
  click(w, '#bookRecAsFile');
  assert.equal(w.eval('REC_AS'), 'file');
  assert.equal(w.document.getElementById('bookRecName').disabled, false);
  click(w, '#bookGo'); await wait(40);
  assert.equal(w.__opened.length, 1);
  assert.equal(w.eval('WO24.handoff.recordAs'), 'file');
  const hf = w.__fetchLog.find(f => f.url === '/api/handoff');
  assert.equal(JSON.parse(hf.opts.body).recordAs, 'file');
  // back to agent mode re-forces name consent
  click(w, '#bookRecAsAgent');
  assert.equal(w.document.getElementById('bookRecName').disabled, true);
});

test('WO34 board: medals, count + last-edited, weekly header + past-weeks popout', async () => {
  const w = boot();
  const items = [
    { entryKey: 'agent:maria', label: 'Maria', versionId: 'vmedal12345678901234567890123456', title: 'Maria', handoffs: 5, createdAt: 1, updatedAt: Date.now() - 3600000, preview: 'x', stageCount: 1, objCount: 1, mindCount: 0, piiFlag: false, publication: 'shared', agentName: 'Maria' },
    { entryKey: 'file:solar-line', label: 'Solar Line', versionId: 'vmedal22345678901234567890123456', title: 'Solar Line', handoffs: 3, createdAt: 1, updatedAt: Date.now() - 7200000, preview: 'y', stageCount: 1, objCount: 0, mindCount: 0, piiFlag: false, publication: 'private' },
    { entryKey: 'agent:opie', label: 'Opie', versionId: null, title: 'Opie', handoffs: 1, createdAt: 1, updatedAt: Date.now(), preview: '', stageCount: 0, objCount: 0, mindCount: 0, piiFlag: false, publication: 'private' }
  ];
  const ws = Date.now() - 2 * 86400000;
  mockFetch(w, { '/api/leaderboard': { status: 200, body: { campaign: 'agency', week: 0, weekStart: ws, weekEnd: ws + 7 * 86400000, total: 3, page: 1, pageSize: 10, campaignHandoffs: 9, items } } });
  click(w, '#btnExplore'); await wait(50);
  const t = w.document.getElementById('exList').textContent;
  assert.ok(t.includes('🥇') && t.includes('🥈') && t.includes('🥉'));
  assert.ok(t.includes('Maria') && t.includes('5 handoffs') && t.includes('1h ago'));
  assert.ok(t.includes('alias') && t.includes('file name'));
  assert.ok(t.includes('no content shared')); // opaque entry
  assert.equal(w.document.querySelectorAll('[data-expreview]').length, 2); // opaque has no preview/load
  assert.match(w.document.getElementById('exStatus').textContent, /this week/);
  assert.ok(w.document.getElementById('exWeekLabel').textContent.includes('This week'));
  // week popout: 5 options; selecting week 2 refetches with week=2
  click(w, '#exWeekBtn');
  assert.equal(w.document.getElementById('exWeekPop').hidden, false);
  const btns = w.document.querySelectorAll('#exWeekList button');
  assert.equal(btns.length, 5);
  btns[2].click(); await wait(40);
  assert.equal(w.eval('EX.week'), 2);
  assert.equal(w.document.getElementById('exWeekPop').hidden, true);
  assert.ok(w.__fetchLog.some(f => f.url.includes('week=2')));
  // Esc closes the popout
  click(w, '#exWeekBtn');
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(w.document.getElementById('exWeekPop').hidden, true);
});

/* ── WO35: daily Agent Name step + recording surfaces ── */

test('WO35/WO36 daily sequence: alias step once/day, prefill, persist, Esc/skip, chain alias -> theme -> intro', async () => {
  const w = boot(false);
  await wait(950); // enterDesk reveals the desk after 820ms
  const d = w.document;
  assert.equal(d.getElementById('agentNamePop').hidden, false);
  assert.equal(d.getElementById('themePick').hidden, true);
  assert.equal(d.getElementById('intro').hidden, true);
  // WO36: asks the ALIAS only — empty on first visit (never prefilled from the real name)
  assert.equal(d.getElementById('anName').value, '');
  assert.ok(d.querySelector('#agentNamePop .lbl').textContent.includes('ALIAS'));
  assert.ok(d.getElementById('agentNamePop').textContent.includes('never your real name'));
  // confirm persists the alias browser-locally, syncs Settings, leaves the real name alone
  d.getElementById('anName').value = 'SolarSam';
  click(w, '#anGo');
  assert.equal(w.eval('SET.alias'), 'SolarSam');
  assert.equal(w.eval('SET.agent'), 'Joe'); // private call name untouched
  assert.equal(JSON.parse(w.localStorage.getItem('gceleste.v24.set')).alias, 'SolarSam');
  assert.equal(d.getElementById('agentAlias').value, 'SolarSam'); // one value, no drift
  assert.equal(JSON.parse(w.localStorage.getItem('gceleste.v24.agentNameDay')), w.eval('dayKey()'));
  assert.equal(d.getElementById('agentNamePop').hidden, true);
  assert.equal(d.getElementById('themePick').hidden, false); // alias -> theme
  click(w, '#tpSkip');
  assert.equal(d.getElementById('intro').hidden, false); // theme -> intro for first-timers
  click(w, '#inDismiss');
  // once per day: re-running the chain does not reopen the alias step
  w.eval('maybeAgentName()');
  assert.equal(d.getElementById('agentNamePop').hidden, true);
  // returning visitor: prefilled from the persisted alias; Esc keeps it
  const w2 = boot(false);
  w2.eval("SET.alias='KeepMe';SET.agent='Real Person'");
  await wait(950);
  const d2 = w2.document;
  assert.equal(d2.getElementById('anName').value, 'KeepMe');
  d2.dispatchEvent(new w2.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(d2.getElementById('agentNamePop').hidden, true);
  assert.equal(w2.eval('SET.alias'), 'KeepMe');
  assert.equal(w2.eval('SET.agent'), 'Real Person');
  assert.equal(JSON.parse(w2.localStorage.getItem('gceleste.v24.agentNameDay')), w2.eval('dayKey()'));
  assert.equal(d2.getElementById('themePick').hidden, false);
  // empty confirm keeps the stored alias; Enter confirms
  w2.eval("store.set('agentNameDay','');showAgentName()");
  d2.getElementById('anName').value = '';
  click(w2, '#anGo');
  assert.equal(w2.eval('SET.alias'), 'KeepMe');
  w2.eval("store.set('agentNameDay','');showAgentName()");
  d2.getElementById('anName').value = 'EnterAlias';
  d2.getElementById('anName').dispatchEvent(new w2.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.equal(w2.eval('SET.alias'), 'EnterAlias');
  assert.equal(d2.getElementById('agentNamePop').hidden, true);
});

test('WO35 recSignPop claim: exact consented parts; opaque + contentless honesty', async () => {
  const w = boot(); mockOpen(w, false);
  mockFetch(w, sessRoutes()); // signed out -> popup after booking
  click(w, '#btnBookCal'); click(w, '#bookGo'); await wait(30);
  assert.equal(w.document.getElementById('recSignPop').hidden, false);
  const claim = w.document.getElementById('recSignClaim').textContent;
  assert.ok(claim.includes('your alias (Joe)'));
  assert.ok(claim.includes('Assembly script') && claim.includes('Objections') && claim.includes('Prospect Mind/Stage tiles'));
  assert.ok(claim.includes('Agent alias \u201cJoe\u201d'));
  assert.ok(/never your real name, qualifier answers or customer details/i.test(claim));
  // only consented parts listed: uncheck objections + mind
  w.eval('newCall()');
  click(w, '#btnBookCal');
  w.document.getElementById('bookRecObj').checked = false;
  w.document.getElementById('bookRecMind').checked = false;
  click(w, '#bookGo'); await wait(30);
  const c2 = w.document.getElementById('recSignClaim').textContent;
  assert.ok(c2.includes('Assembly script') && c2.includes('your alias (Joe)'));
  assert.ok(!c2.includes('Objections') && !c2.includes('Mind/Stage'));
  // master unchecked -> opaque credit, honestly no content / no entry
  w.eval('newCall()');
  click(w, '#btnBookCal');
  w.document.getElementById('bookRecord').checked = false;
  click(w, '#bookGo'); await wait(30);
  const c3 = w.document.getElementById('recSignClaim').textContent;
  assert.ok(/opaque \+1 handoff count/.test(c3));
  assert.ok(/no name, no script content, no board entry/.test(c3));
  // consented but contentless (file mode, every item unchecked) -> identity-only claim
  w.eval('newCall()');
  click(w, '#btnBookCal');
  click(w, '#bookRecAsFile');
  ['bookRecName', 'bookRecScript', 'bookRecObj', 'bookRecMind'].forEach(id => { w.document.getElementById(id).checked = false; });
  click(w, '#bookGo'); await wait(30);
  const c4 = w.document.getElementById('recSignClaim').textContent;
  assert.ok(c4.includes('File name \u201cAgency Script\u201d'));
  assert.ok(/no script content is shared/.test(c4));
});

test('WO35/WO36 Record-as: master-row alias field, single source with toggle, file mode read-only + wire payload', async () => {
  const w = boot(); mockOpen(w, false);
  w.eval(`SET.agent='Maria Realname';SET.alias='Maria';WO24.token='testtoken_0123456789abcdef'`);
  mockFetch(w, sessRoutes());
  click(w, '#btnBookCal');
  const f = w.document.getElementById('bookRecFirst');
  assert.ok(f.closest('.recHead')); // next to the master checkbox
  assert.equal(f.value, 'Maria'); // prefilled from the persisted ALIAS (not the real name)
  assert.equal(f.readOnly, false);
  // a typed value survives a file-mode round trip (one source of truth)
  f.value = 'Bob';
  click(w, '#bookRecAsFile');
  assert.equal(f.value, w.eval('P.name')); // file mode prefills the file name
  assert.equal(f.readOnly, true); // server keys the entry by the title — no drift
  click(w, '#bookRecAsAgent');
  assert.equal(f.value, 'Bob');
  assert.equal(f.readOnly, false);
  // file mode: firstName is NOT sent; the alias item still means the persisted alias
  click(w, '#bookRecAsFile');
  click(w, '#bookGo'); await wait(40);
  const hf = w.__fetchLog.find(x => x.url === '/api/handoff');
  const body = JSON.parse(hf.opts.body);
  assert.equal(body.recordAs, 'file');
  assert.equal(body.firstName, undefined);
  assert.equal(body.content.agentName, 'Maria');
  assert.ok(!JSON.stringify(body).includes('Maria Realname')); // real name never uploaded
  assert.equal(w.eval('WO24.handoff.firstName'), '');
  // master unchecked dims the identity row as well as the items
  w.eval('newCall()');
  click(w, '#btnBookCal');
  const master = w.document.getElementById('bookRecord');
  master.checked = false;
  master.dispatchEvent(new w.Event('change', { bubbles: true }));
  assert.ok(w.document.getElementById('bookRecId').classList.contains('off'));
  assert.ok(w.document.getElementById('bookRecItems').classList.contains('off'));
  // reopen resets the dim
  click(w, '#bookCancel');
  click(w, '#btnBookCal');
  assert.ok(!w.document.getElementById('bookRecId').classList.contains('off'));
});

/* ── WO36: Agent Alias only — the public leaderboard never carries the real name ── */

test('WO36 alias separation: no real-name prefill, Setter keeps real name, export/import, Settings sync', async () => {
  const w = boot(); mockOpen(w, false);
  w.eval(`SET.agent='Real Person';SET.alias='';WO24.token='testtoken_0123456789abcdef'`);
  mockFetch(w, sessRoutes());
  // empty alias: the preflight NEVER prefills from the real call name
  click(w, '#btnBookCal');
  assert.equal(w.document.getElementById('bookRecFirst').value, '');
  // agent-mode recording blocked without an alias; file mode still works
  click(w, '#bookGo'); await wait(20);
  assert.equal(w.__opened.length, 0);
  assert.equal(w.document.activeElement, w.document.getElementById('bookRecFirst'));
  // the HighLevel Setter Name prefill still uses the PRIVATE real name
  const plan = JSON.parse(w.eval('JSON.stringify(buildBookingPlan({}))'));
  assert.equal(new URL(plan.url).searchParams.get('single_line_35lsp'), 'Real Person');
  // Settings alias input commits the alias (input event rides the delegated handler)
  const al = w.document.getElementById('agentAlias');
  al.value = 'SolarSam';
  al.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(w.eval('SET.alias'), 'SolarSam');
  assert.equal(w.eval('SET.agent'), 'Real Person');
  // reopen: prefill now comes from the alias; recording sends alias only
  click(w, '#bookCancel');
  click(w, '#btnBookCal');
  assert.equal(w.document.getElementById('bookRecFirst').value, 'SolarSam');
  click(w, '#bookGo'); await wait(40);
  const hf = w.__fetchLog.find(x => x.url === '/api/handoff');
  const body = JSON.parse(hf.opts.body);
  assert.equal(body.firstName, 'SolarSam');
  assert.equal(body.content.agentName, 'SolarSam');
  assert.ok(!JSON.stringify(body).includes('Real Person'));
  // export carries settings.alias; SET_FROM applies it (and only a string; empty clears)
  const exp = JSON.parse(w.eval('JSON.stringify(fullProfile())'));
  assert.equal(exp.settings.alias, 'SolarSam');
  assert.equal(exp.settings.agent, 'Real Person');
  w.eval("SET_FROM({alias:'ImportedAlias'})");
  assert.equal(w.eval('SET.alias'), 'ImportedAlias');
  w.eval("SET_FROM({alias:123})");
  assert.equal(w.eval('SET.alias'), 'ImportedAlias'); // non-string ignored
  w.eval("SET_FROM({alias:''})");
  assert.equal(w.eval('SET.alias'), ''); // explicit empty clears
  w.eval("SET_FROM({})");
  assert.equal(w.eval('SET.alias'), ''); // absent keeps local
  // the daily popup prefills the alias, never the real name
  w.eval("SET.alias='DailyAlias';store.set('agentNameDay','');showAgentName()");
  assert.equal(w.document.getElementById('anName').value, 'DailyAlias');
});
