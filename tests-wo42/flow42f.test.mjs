/* WO42f mocked (jsdom) suite — the flow-view polish iteration:
   Lines next to Reset in the toolbar (WO46) + edit-only visibility, slim 8px divider tracks,
   full (unsliced) goto labels, the script lane capped at 100% scale, and
   Ctrl+wheel whole-canvas zoom (persisted flow.zoom, chip readout, Reset view).
   Real-browser geometry lives in tests-live/wo42-e2e.mjs. §4.16: compare via JSON. */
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
      w.URL.createObjectURL = () => 'blob:mock-flow-prompt';
      w.open = () => { const win = { opener: {}, close() {} }; w.__opened = win; return win; };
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
const click = (w, sel) => w.document.querySelector(sel).dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const ev = (w, code) => w.eval(code);
const j = (w, code) => JSON.parse(ev(w, 'JSON.stringify(' + code + ')'));
const wheel = (w, sel, deltaY) => {
  const e = new w.WheelEvent('wheel', { ctrlKey: true, deltaY, bubbles: true, cancelable: true, clientX: 140, clientY: 140 });
  w.document.querySelector(sel).dispatchEvent(e);
  return e;
};

test('WO42f: Lines button sits next to Reset in the flow toolbar and only visible in edit mode', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  const btn = w.document.getElementById('btnFlowLines');
  assert.ok(btn, 'toolbar Lines exists');
  assert.ok(btn.closest('#flowTools .ft-right'), 'in the right zone next to Reset (WO46)');
  assert.ok(w.document.querySelector('#flowTools .ft-left #btnFlowEdit'), 'edit buttons on the left');
  assert.ok(w.document.querySelector('#flowTools .ft-right #btnFlowReset'), 'reset on the right');
  assert.equal(w.document.getElementById('btnFlowConvert'), null, 'convert removed');
  assert.equal(btn.hidden, true, 'hidden outside edit mode');
  assert.equal(w.document.querySelectorAll('.fcol-h [data-flinks]').length, 0, 'gone from every lane header');
  click(w, '#btnFlowEdit');
  assert.equal(btn.hidden, false, 'visible in edit mode');
  click(w, '#btnFlowEdit');
  assert.equal(btn.hidden, true, 'hidden again when edit ends');
});

test('WO42f: divider tracks are 8px and the board width formula accounts for the tight gap', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  assert.equal(w.document.getElementById('flowBoard').style.gridTemplateColumns, '300px 8px 560px 8px 460px');
  assert.ok(HTML.includes('width:max(100%,1428px)'), 'width formula accounts for tracks+gap+padding (jsdom CSSOM drops max())');
  assert.ok(HTML.includes('#flowBoard{position:relative;display:grid;grid-template-columns:300px 8px 560px 8px 460px;gap:8px'), 'CSS gap tightened to 8px');
  assert.ok(HTML.includes(".fdiv::before{content:'';width:2px"), 'divider visual is 2px');
});

test('WO42f: the script lane never scales past 100%; side lanes still reach 160%', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  click(w, '[data-fscaletoggle="C"]');
  for (let i = 0; i < 12; i++) click(w, '[data-fscale="C|1"]');
  assert.equal(ev(w, "flowScale('C')"), 1, 'C clamped at 100%');
  const plus = w.document.querySelector('[data-fscale="C|1"]');
  assert.ok(plus.hasAttribute('disabled'), 'plus disabled at the cap');
  click(w, '[data-fscaletoggle="C"]');
  click(w, '[data-fscaletoggle="L"]');
  for (let i = 0; i < 12; i++) click(w, '[data-fscale="L|1"]');
  assert.equal(ev(w, "flowScale('L')"), 1.6, 'side lane keeps the 160% ceiling');
});

test('WO42f: flowSan clamps C scale to 1 and sanitizes zoom; export carries zoom', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  const san = j(w, "flowSan({v:1,sides:{},links:[],scale:{L:1.4,C:1.4,R:1.5},zoom:5},[],2)");
  assert.equal(san.scale.C, 1, 'imported C scale clamped to 100%');
  assert.equal(san.scale.L, 1.4);
  assert.equal(san.scale.R, 1.5);
  assert.equal(san.zoom, 2, 'zoom clamped to 2');
  assert.equal(j(w, "flowSan({v:1,sides:{},links:[],zoom:0.01},[],2)").zoom, 0.4);
  assert.equal(j(w, "flowSan({v:1,sides:{},links:[]},[],2)").zoom, 1, 'missing zoom defaults to 1');
  ev(w, 'flowData().zoom=1.3;persist()');
  assert.equal(j(w, 'fullProfile()').flow.zoom, 1.3, 'Save Work carries the canvas zoom');
});

test('WO42f: goto buttons show the FULL target header, never a 26-char slice', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  ev(w, "flowData().links=[{f:'st:0',t:'st:3'}];persist();renderFlow()");
  const title = ev(w, 'SCRIPT[3].title');
  assert.ok(title.length > 26, 'fixture title is long enough to have been sliced before');
  const btn = w.document.querySelector('[data-fstagewrap="0"] [data-fjump="st:3"]');
  assert.ok(btn, 'runtime goto button rendered');
  assert.ok(btn.textContent.includes(title), 'full stage title visible on the goto button');
  assert.ok(!btn.textContent.includes('…'), 'no ellipsis truncation');
  assert.ok(ev(w, "flowLabel('st:3')").includes(title), 'flowLabel uses the full title, not just short');
});

test('WO42f: Ctrl+wheel zooms the whole canvas, updates the chip, and is persisted', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  assert.equal(ev(w, 'flowZoom()'), 1);
  const e1 = wheel(w, '#flowCanvas', -120);
  assert.equal(e1.defaultPrevented, true, 'browser page-zoom suppressed');
  assert.equal(ev(w, 'flowZoom()'), 1.1, 'Ctrl+scroll up zooms in');
  assert.equal(parseFloat(w.document.getElementById('flowBoard').style.zoom), 1.1, 'board carries the zoom');
  assert.match(w.document.getElementById('flowZoomChip').textContent, /110%/, 'chip readout');
  wheel(w, '#flowCanvas', 120);
  assert.equal(ev(w, 'flowZoom()'), 1, 'Ctrl+scroll down zooms back out');
  for (let i = 0; i < 20; i++) wheel(w, '#flowCanvas', -120);
  assert.equal(ev(w, 'flowZoom()'), 2, 'clamped at 200%');
  for (let i = 0; i < 30; i++) wheel(w, '#flowCanvas', 120);
  assert.equal(ev(w, 'flowZoom()'), 0.4, 'clamped at 40%');
  ev(w, 'persist()');
  assert.equal(ev(w, "JSON.parse(localStorage.getItem('gceleste.v24.profiles')).find(p=>p.id===P.id).flow.zoom"), 0.4, 'zoom persisted');
});

test('WO42f: the zoom chip and Reset view both return the canvas to 100%', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  wheel(w, '#flowCanvas', -120);
  assert.equal(ev(w, 'flowZoom()'), 1.1);
  click(w, '#flowZoomChip');
  assert.equal(ev(w, 'flowZoom()'), 1, 'chip click resets');
  wheel(w, '#flowCanvas', -120);
  click(w, '#btnFlowReset');
  assert.equal(ev(w, 'flowZoom()'), 1, 'Reset view resets zoom too');
  assert.equal(parseFloat(w.document.getElementById('flowBoard').style.zoom), 1);
});

test('WO42f: legacy saves without zoom import at 100%; a programmed zoom survives import', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  const base = j(w, 'fullProfile()');
  delete base.flow.zoom;
  const san = j(w, 'sanitizeProfile(' + JSON.stringify(base) + ",'legacy')");
  assert.equal(san.p.flow.zoom, 1, 'legacy file defaults to 100%');
  base.flow.zoom = 1.3;
  const san2 = j(w, 'sanitizeProfile(' + JSON.stringify(base) + ",'zoomed')");
  assert.equal(san2.p.flow.zoom, 1.3, 'programmed zoom preserved');
});
