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

function boot() {
  const dom = new JSDOM(HTML, { url: 'http://localhost:8000/', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) {
      w.fetch = () => Promise.reject(new Error('network mocked'));
      w.Element.prototype.scrollTo = function () {};
      w.Element.prototype.scrollIntoView = function () {};
      w.HTMLMediaElement.prototype.play = () => Promise.resolve();
      w.HTMLMediaElement.prototype.pause = () => {};
    } });
  const w = dom.window;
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
  assert.equal(w.eval('SCRIPT[0].blocks[0].lines[0].t'), 'Imported [NAME]');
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