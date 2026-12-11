/* WO42g mocked (jsdom) suite: convert-save removal, two-line Additional notes
   placeholder (engineer note + pain points) that clears on typing, and the additive
   placeholder migration for saved profiles. Real-browser checks: tests-live/wo42-e2e.mjs.
   §4.16: jsdom cross-realm objects fail deepEqual — compare via JSON. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const HTML = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8');
const windows = [];
after(() => windows.forEach(w => { try { w.close(); } catch {} }));

function boot(seed) {
  const dom = new JSDOM(HTML, { url: 'http://localhost:8000/', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) {
      w.fetch = () => Promise.reject(new Error('network mocked'));
      w.Element.prototype.scrollTo = function () {};
      w.Element.prototype.scrollIntoView = function () {};
      w.HTMLMediaElement.prototype.play = () => Promise.resolve();
      w.HTMLMediaElement.prototype.pause = () => {};
      if (seed) seed(w);
    } });
  const w = dom.window;
  w.eval("store.set('introSeen',true);store.set('themePickDay',dayKey());store.set('agentNameDay',dayKey());store.set('sfxPickDay',dayKey());SET.alias='Joe';saveSet()");
  w.document.getElementById('gSkip').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  w.eval("$('#gate').hidden=true;$('#app').classList.add('on')");
  windows.push(w);
  return w;
}
const ev = (w, code) => w.eval(code);

test('WO42g: convert-save button, prompt and handler are gone', () => {
  const w = boot();
  assert.equal(w.document.getElementById('btnFlowConvert'), null);
  assert.equal(ev(w, 'typeof FLOW_PROMPT'), 'undefined');
  assert.equal(ev(w, 'typeof flowConvert'), 'undefined');
  assert.ok(!/Convert save/.test(w.document.getElementById('flowTools').innerHTML));
});

test('WO42g: Additional notes placeholder lists engineer note + pain points on two lines', () => {
  const w = boot();
  const t = w.document.getElementById('qf_notes');
  assert.ok(t, 'notes textarea rendered');
  assert.equal(t.tagName, 'TEXTAREA');
  assert.ok(t.placeholder.includes('Anything the engineer should know'), 'engineer line');
  assert.ok(t.placeholder.includes('Pain points'), 'pain-points line');
  assert.ok(t.placeholder.includes('\n'), 'two lines');
  assert.equal(t.value, '', 'empty by default so the placeholder shows');
});

test('WO42g: typing into Additional notes fills the value (placeholder then hides natively)', () => {
  const w = boot();
  const t = w.document.getElementById('qf_notes');
  t.value = 'Roof is tile; dog in yard';
  t.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(t.value, 'Roof is tile; dog in yard');
  assert.ok(t.placeholder.includes('Pain points'), 'placeholder attr intact; browser hides it once value is non-empty');
});

test('WO42g: boot migration upgrades an untouched old-default notes placeholder, leaves custom alone', () => {
  const seeded = [
    { id: 'old', name: 'Old', kind: 'custom', script: [], obj: [], cats: {}, gates: [], rules: {},
      fields: [{ k: 'notes', l: 'Additional notes', req: false, type: 'textarea', ph: 'Anything the engineer should know…' }] },
    { id: 'cust', name: 'Cust', kind: 'custom', script: [], obj: [], cats: {}, gates: [], rules: {},
      fields: [{ k: 'notes', l: 'Additional notes', req: false, type: 'textarea', ph: 'My own prompt' }] }
  ];
  const w = boot(win => win.localStorage.setItem('gceleste.v24.profiles', JSON.stringify(seeded)));
  const oldPh = ev(w, "(PROFILES.find(p=>p.id==='old').fields.find(f=>f.k==='notes')||{}).ph");
  const custPh = ev(w, "(PROFILES.find(p=>p.id==='cust').fields.find(f=>f.k==='notes')||{}).ph");
  assert.ok(oldPh && oldPh.includes('Pain points') && oldPh.includes('\n'), 'old default upgraded at boot');
  assert.equal(custPh, 'My own prompt', 'custom placeholder untouched');
});

test('WO42g: flow toolbar keeps Reset on the right and Lines next to it after convert removal', () => {
  const w = boot();
  w.document.getElementById('btnViewFlow').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.ok(w.document.querySelector('#flowTools .ft-right #btnFlowReset'), 'reset right');
  assert.ok(w.document.querySelector('#flowTools .ft-right #btnFlowLines'), 'lines next to reset (WO46)');
  assert.equal(w.document.getElementById('btnFlowConvert'), null);
});
