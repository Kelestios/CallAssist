/* WO49 mocked (jsdom) suite — readability fonts in the edit-mode content-font selector:
   OpenDyslexic + Atkinson Hyperlegible embedded as base64 OFL woff2 (zero network assets),
   plus system Verdana and Comic Sans. Registry grows 7 -> 11; boot/import validation is
   derived from FONTS so new keys ride settings.font both ways; legacy files unaffected.
   Real font loading + computed-style proof lives in tests-live/wo49-e2e.mjs. §4.16: compare via JSON. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const HTML = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8');
const windows = [];
after(() => windows.forEach(w => { try { w.close(); } catch {} }));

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
const choose = (w, id, v) => { const el = w.document.getElementById(id); el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };

test('WO49: registry offers 11 fonts incl. the four readability additions with sane stacks', () => {
  const w = make();
  const keys = w.eval('Object.keys(FONTS)');
  assert.equal(keys.length, 11, '11 curated fonts');
  for (const k of ['opendyslexic', 'atkinson', 'verdana', 'comic']) assert.ok(keys.includes(k), k + ' present');
  assert.match(w.eval('FONTS.opendyslexic.stack'), /^"OpenDyslexic"/, 'OpenDyslexic leads its stack');
  assert.match(w.eval('FONTS.atkinson.stack'), /^"Atkinson Hyperlegible"/, 'Atkinson leads its stack');
  assert.match(w.eval('FONTS.verdana.stack'), /^Verdana/);
  assert.match(w.eval('FONTS.comic.stack'), /^"Comic Sans MS"/);
  assert.match(w.eval('FONTS.opendyslexic.label'), /OpenDyslexic/);
});

test('WO49: both embedded faces are data: woff2 (no network src), correct bytes, OFL licenses present', () => {
  const faces = [...HTML.matchAll(/@font-face\{font-family:'([^']+)';[^}]*src:url\(data:font\/woff2;base64,([A-Za-z0-9+/=]+)\) format\('woff2'\)\}/g)];
  assert.equal(faces.length, 2, 'two embedded faces');
  const byName = Object.fromEntries(faces.map(m => [m[1], Buffer.from(m[2], 'base64')]));
  assert.ok(byName['OpenDyslexic'] && byName['Atkinson Hyperlegible'], 'both families embedded');
  assert.equal(byName['OpenDyslexic'].subarray(0, 4).toString('ascii'), 'wOF2');
  assert.equal(byName['Atkinson Hyperlegible'].subarray(0, 4).toString('ascii'), 'wOF2');
  assert.equal(byName['OpenDyslexic'].length, 115280, 'OpenDyslexic payload bytes');
  assert.equal(byName['Atkinson Hyperlegible'].length, 17208, 'Atkinson payload bytes');
  assert.ok(!/@font-face[^}]*src:url\((?!data:)/.test(HTML), 'no external font URLs');
  assert.ok(HTML.includes('SIL OPEN FONT LICENSE'), 'OFL text embedded');
  assert.ok(HTML.includes('OpenDyslexic') && HTML.includes('Atkinson Hyperlegible'), 'attributions present');
});

test('WO49: both selectors offer 11 options; default stays selected on a fresh boot', () => {
  const w = make();
  const a = w.document.getElementById('fontSel'), f = w.document.getElementById('fontSelFlow');
  assert.equal(a.options.length, 11);
  assert.equal(f.options.length, 11);
  assert.equal(a.value, 'default');
  assert.equal(w.eval('SET.font'), 'default');
  assert.ok([...a.options].some(o => o.value === 'opendyslexic' && /OpenDyslexic/.test(o.textContent)));
});

test('WO49: choosing OpenDyslexic sets model + --contentFont, syncs both selects, persists', () => {
  const w = make();
  choose(w, 'fontSel', 'opendyslexic');
  assert.equal(w.eval('SET.font'), 'opendyslexic');
  assert.equal(w.document.documentElement.style.getPropertyValue('--contentFont'), w.eval('FONTS.opendyslexic.stack'));
  assert.equal(w.document.getElementById('fontSelFlow').value, 'opendyslexic', 'flow select synced');
  assert.equal(w.eval("store.get('set',{}).font"), 'opendyslexic', 'persisted to store');
  assert.equal(w.eval('fullProfile().settings.font'), 'opendyslexic', 'rides Save Work export');
});

test('WO49: a saved OpenDyslexic choice survives boot; a junk saved font falls back to default', () => {
  const w1 = make(w => w.localStorage.setItem('gceleste.v24.set', JSON.stringify({ font: 'opendyslexic' })));
  assert.equal(w1.eval('SET.font'), 'opendyslexic');
  assert.equal(w1.document.getElementById('fontSel').value, 'opendyslexic');
  const w2 = make(w => w.localStorage.setItem('gceleste.v24.set', JSON.stringify({ font: 'not-a-font' })));
  assert.equal(w2.eval('SET.font'), 'default');
});

test('WO49: SET_FROM imports every new key, rejects unknown fonts, and keeps current on absence', () => {
  const w = make();
  for (const k of ['opendyslexic', 'atkinson', 'verdana', 'comic']) {
    w.eval(`SET_FROM({font:'${k}'})`);
    assert.equal(w.eval('SET.font'), k, k + ' imported');
  }
  w.eval("SET_FROM({font:'comic-sans-evil'})");
  assert.equal(w.eval('SET.font'), 'comic', 'unknown font ignored');
  w.eval('SET_FROM({})');
  assert.equal(w.eval('SET.font'), 'comic', 'absent font keeps local choice');
});

test('WO49: flow edit toolbar selector carries the new fonts and applies them (edit-only surface)', () => {
  const w = make();
  const f = w.document.getElementById('fontSelFlow');
  assert.equal(f.hidden, true, 'hidden outside edit');
  w.document.getElementById('btnViewFlow').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  w.document.getElementById('btnFlowEdit').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.equal(f.hidden, false, 'visible in flow edit');
  choose(w, 'fontSelFlow', 'atkinson');
  assert.equal(w.eval('SET.font'), 'atkinson');
  assert.equal(w.document.getElementById('fontSel').value, 'atkinson', 'assembly select synced');
  assert.equal(w.document.documentElement.style.getPropertyValue('--contentFont'), w.eval('FONTS.atkinson.stack'));
});
