/* WO44 mocked (jsdom) suite: Focus Pins <-> Flow ⚡ FOCUS OBJECTIONS mirror, per-profile
   pin memory (reload / profile switch / loading other files), category-bubble nesting width,
   edit-mode locks while pinned, export shape unchanged. Real geometry lives in wo44-e2e.mjs.
   §4.16: jsdom cross-realm objects fail deepEqual — compare via JSON (j helper). */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const HTML = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8');
const windows = [];
after(() => windows.forEach(w => { try { w.close(); } catch {} }));

function mocks(w) {
  w.fetch = () => Promise.reject(new Error('network mocked'));
  w.Element.prototype.scrollTo = function () {};
  w.Element.prototype.scrollIntoView = function () {};
  w.HTMLMediaElement.prototype.play = () => Promise.resolve();
  w.HTMLMediaElement.prototype.pause = () => {};
  w.URL.createObjectURL = () => 'blob:mock-wo44';
  w.open = () => { const win = { opener: {}, close() {} }; w.__opened = win; return win; };
}
function boot(seed) {
  const dom = new JSDOM(HTML, { url: 'http://localhost:8000/', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) {
      mocks(w);
      if (seed) Object.keys(seed).forEach(k => w.localStorage.setItem('gceleste.v24.' + k, JSON.stringify(seed[k])));
    } });
  const w = dom.window;
  w.eval("store.set('introSeen',true);store.set('themePickDay',dayKey());store.set('agentNameDay',dayKey());store.set('sfxPickDay',dayKey());SET.alias='Joe';saveSet()");
  w.document.getElementById('gSkip').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  w.eval("$('#gate').hidden=true;$('#app').classList.add('on')");
  windows.push(w);
  return w;
}
const click = (w, sel) => w.document.querySelector(sel).dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const ev = (w, code) => w.eval(code);
const j = (w, code) => JSON.parse(ev(w, 'JSON.stringify(' + code + ')'));
const anR = w => ev(w, "OBJ.find(o=>!['early','quick'].includes(o.cat)).id");
const pinIt = (w, id) => ev(w, `S.pins.push({o:OBJ.find(x=>x.id==='${id}'),s:1});renderPins()`);

test('WO44: a Live pin mirrors its objection into the Flow Focus (L) lane with a 📌 badge', () => {
  const w = boot();
  ev(w, "activate('builtin')");
  const id = anR(w);
  assert.equal(ev(w, `flowSide(OBJ.find(o=>o.id==='${id}'))`), 'R', 'starts on the late side');
  click(w, '#btnViewFlow');
  pinIt(w, id);
  assert.equal(ev(w, `flowSide(OBJ.find(o=>o.id==='${id}'))`), 'L', 'pinned -> Focus side');
  const wrap = w.document.querySelector(`#fcolL [data-fbubwrap="${id}"]`);
  assert.ok(wrap, 'pinned bubble renders in the left lane');
  assert.ok(wrap.classList.contains('pinned'));
  assert.ok(wrap.querySelector('.fpin'), '📌 badge present');
  assert.ok(!w.document.querySelector(`#fcolR [data-fbubwrap="${id}"]`), 'not in the late lane while pinned');
});

test('WO44: unpinning restores the programmed side exactly (explicit sides + category default)', () => {
  const w = boot();
  ev(w, "activate('builtin')");
  const id = anR(w);
  ev(w, `flowData().sides['${id}']='R';persist()`);
  click(w, '#btnViewFlow');
  pinIt(w, id);
  assert.equal(ev(w, `flowSide(OBJ.find(o=>o.id==='${id}'))`), 'L');
  assert.equal(ev(w, `P.flow.sides['${id}']`), 'R', 'pin never writes P.flow');
  ev(w, `S.pins=S.pins.filter(p=>p.o.id!=='${id}');renderPins()`);
  assert.equal(ev(w, `flowSide(OBJ.find(o=>o.id==='${id}'))`), 'R', 'unpin -> programmed R');
  assert.ok(w.document.querySelector(`#fcolR [data-fbubwrap="${id}"]`), 'back in the late lane');
});

test('WO44: a pin overrides the archive; unpinning re-hides an archived objection', () => {
  const w = boot();
  ev(w, "activate('builtin')");
  const id = anR(w);
  click(w, '#btnViewFlow');
  ev(w, `flowData().arch.push('${id}');persist();renderFlow()`);
  assert.ok(!w.document.querySelector(`[data-fbubwrap="${id}"]`), 'archived bubble hidden');
  pinIt(w, id);
  assert.ok(w.document.querySelector(`#fcolL [data-fbubwrap="${id}"]`), 'pinned bubble shows despite archive');
  ev(w, `S.pins=S.pins.filter(p=>p.o.id!=='${id}');renderPins()`);
  assert.ok(!w.document.querySelector(`[data-fbubwrap="${id}"]`), 'unpinned + archived -> hidden again');
});

test('WO44: edit-mode layout controls lock while pinned (side / category / archive)', () => {
  const w = boot();
  ev(w, "activate('builtin')");
  const id = anR(w);
  click(w, '#btnViewFlow');
  click(w, '#btnFlowEdit');
  pinIt(w, id);
  const wrap = w.document.querySelector(`#fcolL [data-fbubwrap="${id}"]`);
  assert.ok(wrap.querySelector('[data-fside]').disabled, '⇄ disabled');
  assert.ok(wrap.querySelector('[data-fgroupset]').disabled, 'category select disabled');
  assert.ok(wrap.querySelector('[data-farch]').disabled, 'archive disabled');
  const before = ev(w, `P.flow.sides['${id}']||null`);
  ev(w, `flowClick(document.querySelector('#fcolL [data-fbubwrap="${id}"] [data-fside]'))`);
  assert.equal(ev(w, `P.flow.sides['${id}']||null`), before, 'guard leaves programming untouched');
});

test('WO44: pins persist to store and restore on reload (new page, same storage)', () => {
  const w = boot();
  ev(w, "activate('builtin')");
  const id = anR(w);
  pinIt(w, id);
  const mem = j(w, "store.get('pins',null)");
  assert.ok(mem && Array.isArray(mem.builtin) && mem.builtin.some(r => r.id === id), 'memory written for builtin');
  const w2 = boot({ pins: mem, active: 'builtin' });
  assert.ok(ev(w2, `S.pins.some(p=>p.o.id==='${id}')`), 'pin restored on a fresh page from storage');
});

test('WO44: profile switch restores each profile’s own pins (no re-upload needed)', () => {
  const w = boot();
  ev(w, "activate('builtin')");
  const id = anR(w);
  pinIt(w, id);
  const n = ev(w, 'S.pins.length');
  ev(w, "activate('agency')");
  assert.equal(ev(w, 'S.pins.length'), 0, 'agency has its own (empty) stack');
  ev(w, "activate('builtin')");
  assert.equal(ev(w, 'S.pins.length'), n, 'builtin pins restored on switch back');
  assert.ok(ev(w, `S.pins.some(p=>p.o.id==='${id}')`));
});

test('WO44: an explicit Clear all is remembered (no defPins re-seed on return)', () => {
  const w = boot();
  ev(w, "activate('builtin')");
  assert.equal(ev(w, 'S.pins.length'), 5, 'first activation seeds defPins');
  click(w, '[data-clearpins]');
  assert.equal(ev(w, 'S.pins.length'), 0);
  ev(w, "activate('agency')");
  ev(w, "activate('builtin')");
  assert.equal(ev(w, 'S.pins.length'), 0, 'cleared stack stays cleared (memory honored)');
});

test('WO44: loading a file applies its pins; switching back restores the prior profile’s pins', () => {
  const w = boot();
  ev(w, "activate('builtin')");
  const keep = anR(w);
  pinIt(w, keep);
  const file = j(w, 'fullProfile()');
  const other = ev(w, "OBJ.filter(o=>!['early','quick'].includes(o.cat))[1].id");
  file.pins = [other];
  ev(w, `importCampaign(${JSON.stringify(JSON.stringify(file))},'other-save')`);
  assert.deepEqual(j(w, 'S.pins.map(p=>p.o.id)'), [other], 'file pins win on import');
  ev(w, "activate('builtin')");
  assert.ok(ev(w, `S.pins.some(p=>p.o.id==='${keep}')`), 'prior profile pins restored without re-upload');
});

test('WO44: export shape unchanged; pins key carries ids only', () => {
  const w = boot();
  ev(w, "activate('builtin')");
  const keys = j(w, 'Object.keys(fullProfile())');
  assert.deepEqual(keys, ['type', 'version', 'exported', 'name', 'kind', 'em', 'script', 'obj', 'cats', 'fields', 'gates', 'rules', 'pivPins', 'pivHide', 'pivOrd', 'pins', 'company', 'settings', 'calendar', 'views', 'cbs', 'mind', 'flow']);
  const ids = j(w, 'fullProfile().pins');
  assert.ok(ids.every(x => typeof x === 'string'));
});

test('WO44: F2 keeps pins; flowGroups auto-seed is pin-independent', () => {
  const w = boot();
  ev(w, "activate('builtin')");
  const id = anR(w);
  pinIt(w, id);
  const n = ev(w, 'S.pins.length');
  ev(w, 'newCall()');
  assert.equal(ev(w, 'S.pins.length'), n, 'F2 keeps pins');
  // fresh profile flow seeding ignores the session pin
  ev(w, "P.flow=null;flowGroups()");
  const gs = j(w, 'flowGroups().map(g=>g.id)');
  assert.ok(gs.includes('g_' + ev(w, `OBJ.find(o=>o.id==='${id}').cat`)), 'pinned R objection still seeds its category group');
});

test('WO44: right-lane bubbles nest inside the category (laneW-28); left lane stays laneW-6', () => {
  const w = boot();
  ev(w, "activate('builtin')");
  click(w, '#btnViewFlow');
  const rid = anR(w);
  const lid = ev(w, "OBJ.find(o=>['early','quick'].includes(o.cat)).id");
  const W = j(w, 'flowColW()');
  const r = w.document.querySelector(`#fcolR [data-fbubwrap="${rid}"]`);
  const l = w.document.querySelector(`#fcolL [data-fbubwrap="${lid}"]`);
  assert.ok(r.getAttribute('style').includes('width:' + (W[2] - 28) + 'px'), 'R bubble leaves group padding+border+gutter');
  assert.ok(l.getAttribute('style').includes('width:' + (W[0] - 6) + 'px'), 'L bubble unchanged');
  assert.ok(HTML.includes('.fgroup{display:flex;flex-direction:column;gap:10px;border:1px dashed var(--line2);border-radius:12px;padding:12px}'), 'group padding is 12px');
});

test('WO44: savePins prunes memory for deleted profiles', () => {
  const w = boot();
  ev(w, "activate('builtin')");
  pinIt(w, anR(w));
  ev(w, "const m=pinsMem();m.tmp_ghost=[{id:'x'}];store.set('pins',m)");
  ev(w, "savePins()");
  const mem = j(w, "store.get('pins',null)");
  assert.ok(!('tmp_ghost' in mem), 'orphan profile memory pruned');
  assert.ok(Array.isArray(mem.builtin), 'active profile memory kept');
});
