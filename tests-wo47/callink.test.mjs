/* WO47 mocked (jsdom) suite — paste-to-connect calendar links, client-only:
   a permanent LeadConnector booking link (.../widget/booking/<id>) carries its Calendar ID,
   so it connects live with NO slug resolution and NOTHING stored on any server; a bare ID
   pasted into the link field is accepted; branded slug links still route to the (origin-locked)
   resolver with upgraded guidance; GHL_KNOWN ships EMPTY (no campaign defaults). Real-browser
   live read-only free-slots scrape lives in tests-live/wo47-e2e.mjs. §4.16: compare via JSON. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const HTML = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8');
const windows = [];
after(() => windows.forEach(w => { try { w.close(); } catch {} }));

const SOUTH_ID = 'K2mE8hRFPNJjTAvS0JPy';
const NORTH_ID = 'HsnCG1cFP5kgDX57I5tC';
const SOUTH_PERM = 'https://api.leadconnectorhq.com/widget/booking/' + SOUTH_ID;
const NORTH_PERM = 'https://api.leadconnectorhq.com/widget/booking/' + NORTH_ID;
const SOUTH_SLUG = 'https://api.leadconnectorhq.com/widget/bookings/southvelvetpath';

function make(seed) {
  const dom = new JSDOM(HTML, { url: 'http://localhost:8000/', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) {
      w.fetch = () => Promise.reject(new Error('network mocked'));
      w.Element.prototype.scrollTo = function () {};
      w.Element.prototype.scrollIntoView = function () {};
      w.HTMLMediaElement.prototype.play = () => Promise.resolve();
      w.HTMLMediaElement.prototype.pause = () => {};
      w.URL.createObjectURL = () => 'blob:mock';
      w.open = () => ({ opener: {}, close() {} });
      if (seed) seed(w);
    } });
  const w = dom.window;
  w.eval("store.set('introSeen',true);store.set('themePickDay',dayKey());store.set('agentNameDay',dayKey());store.set('sfxPickDay',dayKey());SET.alias='Joe';saveSet()");
  w.document.getElementById('gSkip').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  w.eval("$('#gate').hidden=true;$('#app').classList.add('on')");
  windows.push(w);
  return w;
}
const boot = () => make(null);
const ev = (w, code) => w.eval(code);
const j = (w, code) => JSON.parse(ev(w, 'JSON.stringify(' + code + ')'));

test('WO47: ghlBookingId extracts the ID from a permanent link (query/slash variants), rejects slug/garbage', () => {
  const w = boot();
  assert.equal(ev(w, `ghlBookingId(${JSON.stringify(SOUTH_PERM)})`), SOUTH_ID);
  assert.equal(ev(w, `ghlBookingId(${JSON.stringify(SOUTH_PERM + '?foo=1')})`), SOUTH_ID);
  assert.equal(ev(w, `ghlBookingId(${JSON.stringify(SOUTH_PERM + '/')})`), SOUTH_ID);
  assert.equal(ev(w, `ghlBookingId(${JSON.stringify(SOUTH_SLUG)})`), '', 'slug link is not a permanent link');
  assert.equal(ev(w, `ghlBookingId('https://example.com/widget/booking/abc')`), '', 'too-short token rejected');
  assert.equal(ev(w, `ghlBookingId('')`), '');
});

test('WO47: ghlSlug still parses branded slugs and does not match a permanent link', () => {
  const w = boot();
  assert.equal(ev(w, `ghlSlug(${JSON.stringify(SOUTH_SLUG)})`), 'southvelvetpath');
  assert.equal(ev(w, `ghlSlug(${JSON.stringify(SOUTH_PERM)})`), '');
});

test('WO47: GHL_KNOWN ships EMPTY — no south/north campaign defaults baked in', () => {
  const w = boot();
  assert.deepEqual(j(w, 'GHL_KNOWN'), {});
  assert.equal(ev(w, `ghlKnown('southvelvetpath')`), null);
  assert.equal(ev(w, `ghlKnown('northvelvetpath')`), null);
});

test('WO47: ghlAutoFill connects a permanent link offline (no fetch) and never overrides a set ID', () => {
  const w = boot();
  ev(w, `CAL.url=${JSON.stringify(SOUTH_PERM)};CAL.ghlId='';saveCal()`);
  assert.equal(ev(w, 'ghlAutoFill()'), true);
  assert.equal(ev(w, 'CAL.ghlId'), SOUTH_ID);
  // a second call must not override an ID the agent set
  ev(w, `CAL.ghlId=${JSON.stringify(NORTH_ID)};saveCal()`);
  assert.equal(ev(w, 'ghlAutoFill()'), false);
  assert.equal(ev(w, 'CAL.ghlId'), NORTH_ID, 'agent-set ID preserved');
});

test('WO47: calSave with a permanent link sets the ID from the URL, no resolver needed', async () => {
  const w = boot();
  ev(w, 'calPanelSet(true)');
  w.document.getElementById('calUrlIn').value = SOUTH_PERM;
  await ev(w, 'calSave()');
  assert.equal(ev(w, 'CAL.ghlId'), SOUTH_ID);
  assert.equal(ev(w, 'CAL.url'), SOUTH_PERM);
  assert.equal(ev(w, 'ghlId()'), SOUTH_ID);
});

test('WO47: a bare Calendar ID pasted into the link field is accepted (availability only)', async () => {
  const w = boot();
  ev(w, 'calPanelSet(true)');
  w.document.getElementById('calUrlIn').value = SOUTH_ID;
  await ev(w, 'calSave()');
  assert.equal(ev(w, 'CAL.ghlId'), SOUTH_ID);
  assert.equal(ev(w, 'CAL.url'), '', 'no booking link fabricated from a bare ID');
});

test('WO47: a branded slug link still routes to the resolver and shows permanent-link guidance on failure', async () => {
  const w = boot();
  ev(w, 'calPanelSet(true)');
  w.document.getElementById('calUrlIn').value = SOUTH_SLUG;
  await ev(w, 'calSave()');
  assert.equal(ev(w, 'ghlId()'), '', 'slug cannot resolve from a mocked/origin-locked browser');
  const msg = ev(w, "($('#calChk')||{}).textContent||''");
  assert.ok(/permanent/i.test(msg) && /widget\/booking/.test(msg), 'fallback teaches the permanent link: ' + msg);
});

test('WO47: the permanent-link ID rides calExport and re-imports via calApplyJ + auto-fill', () => {
  const w = boot();
  ev(w, `CAL.url=${JSON.stringify(SOUTH_PERM)};CAL.ghlId=${JSON.stringify(SOUTH_ID)};saveCal()`);
  const ex = j(w, 'calExport()');
  assert.equal(ex.ghlId, SOUTH_ID);
  assert.equal(ex.url, SOUTH_PERM);
  // import a file that has the permanent URL but NO explicit id -> auto-fill recovers it
  ev(w, `calApplyJ({url:${JSON.stringify(SOUTH_PERM)},ghlId:''})`);
  assert.equal(ev(w, 'CAL.ghlId'), SOUTH_ID, 'auto-fill recovers the ID from the permanent URL on import');
});

test('WO47: legacy slug file with no ID imports clean and stays link-only (no crash, no invented ID)', () => {
  const w = boot();
  ev(w, `calApplyJ({url:${JSON.stringify(SOUTH_SLUG)},ghlId:''})`);
  assert.equal(ev(w, 'CAL.url'), SOUTH_SLUG);
  assert.equal(ev(w, 'ghlId()'), '');
});

test('WO47: switching permanent links replaces the ID with the new link’s own ID', async () => {
  const w = boot();
  ev(w, 'calPanelSet(true)');
  w.document.getElementById('calUrlIn').value = SOUTH_PERM;
  await ev(w, 'calSave()');
  assert.equal(ev(w, 'CAL.ghlId'), SOUTH_ID);
  ev(w, 'calPanelSet(true)');
  w.document.getElementById('calUrlIn').value = NORTH_PERM;
  await ev(w, 'calSave()');
  assert.equal(ev(w, 'CAL.ghlId'), NORTH_ID, 'new permanent link’s ID wins');
  assert.equal(ev(w, 'CAL.url'), NORTH_PERM);
});

test('WO47: panel + saved-line guidance mention the permanent link form', () => {
  const w = boot();
  ev(w, `CAL.url=${JSON.stringify(SOUTH_SLUG)};CAL.ghlId='';saveCal();calPanelSet(true)`);
  const html = ev(w, 'calPanelHTML()');
  assert.ok(/widget\/booking/.test(html), 'panel note teaches the permanent link');
  const line = ev(w, 'calSavedLine()');
  assert.ok(/permanent/i.test(line), 'saved line teaches the permanent link: ' + line);
});
