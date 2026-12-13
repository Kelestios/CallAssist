/* WO46/WO46b mocked (jsdom) suite — flow edit controls:
   persistent ⤢ goto-size stepper (−/100%/＋/↺, P.flow.gotoScale holds after edit exit),
   embossed expand chips on collapsed headers, hold-drag reorder of a bubble's programmed
   gotos, a global content-font selector (scripts/objections/Prospect/spiel) riding the
   settings export, and ⤷ Lines next to ⌂ Reset view. Real-browser geometry + real mouse
   drag live in tests-live/wo46-e2e.mjs. §4.16: compare via JSON. */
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
const boot = () => make(null);
const click = (w, sel) => w.document.querySelector(sel).dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const ev = (w, code) => w.eval(code);
const j = (w, code) => JSON.parse(ev(w, 'JSON.stringify(' + code + ')'))
const enterFlowEdit = w => { click(w, '#btnViewFlow'); click(w, '#btnFlowEdit'); };

test('WO46b: goto-size stepper is edit-only with −/100%/＋/↺ and clamps 50–200%', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  const gs = w.document.getElementById('flowGotoScale');
  assert.ok(gs, 'stepper exists');
  assert.equal(gs.hidden, true, 'hidden outside edit mode');
  click(w, '#btnFlowEdit');
  assert.equal(gs.hidden, false, 'visible in edit mode');
  assert.equal(w.document.getElementById('fgsVal').textContent, '100%', 'label reads 100%');
  click(w, '[data-fgs="1"]'); click(w, '[data-fgs="1"]');
  assert.equal(ev(w, 'flowData().gotoScale'), 1.2, '＋ twice -> 1.2');
  assert.equal(w.document.getElementById('fgsVal').textContent, '120%', 'label live-updates');
  click(w, '[data-fgs="-1"]');
  assert.equal(ev(w, 'flowData().gotoScale'), 1.1, '− once -> 1.1');
  click(w, '[data-fgs="0"]');
  assert.equal(ev(w, 'flowData().gotoScale'), 1, '↺ resets to 1');
  ev(w, 'flowData().gotoScale=2;applyFlowView()');
  assert.equal(w.document.querySelector('[data-fgs="1"]').disabled, true, '＋ disabled at 200%');
  ev(w, 'flowData().gotoScale=0.5;applyFlowView()');
  assert.equal(w.document.querySelector('[data-fgs="-1"]').disabled, true, '− disabled at 50%');
  click(w, '#btnFlowEdit');
  assert.equal(gs.hidden, true, 'hidden again when edit ends');
});

test('WO46: font selectors exist, offer 11 fonts, default selected; flow one is edit-only', () => {
  const w = boot();
  const a = w.document.getElementById('fontSel'), f = w.document.getElementById('fontSelFlow');
  assert.ok(a && f, 'both selects exist');
  assert.equal(a.options.length, 11, '11 curated fonts');
  assert.equal(a.value, 'default', 'default selected');
  assert.equal(f.value, 'default', 'flow select synced');
  click(w, '#btnViewFlow');
  assert.equal(f.hidden, true, 'flow font hidden outside edit');
  click(w, '#btnFlowEdit');
  assert.equal(f.hidden, false, 'flow font visible in edit');
});

test('WO46: choosing a font sets SET.font, the --contentFont var, persists, and syncs both selects', () => {
  const w = boot();
  const a = w.document.getElementById('fontSel');
  a.value = 'georgia';
  a.dispatchEvent(new w.Event('change', { bubbles: true }));
  assert.equal(ev(w, 'SET.font'), 'georgia', 'model updated');
  assert.ok(ev(w, "document.documentElement.style.getPropertyValue('--contentFont')").includes('Georgia'), 'CSS var set');
  assert.equal(w.document.getElementById('fontSelFlow').value, 'georgia', 'flow select synced');
  assert.equal(j(w, "store.get('set',{})").font, 'georgia', 'persisted');
});

test('WO46: font rides the settings export; SET_FROM imports valid and rejects unknown', () => {
  const w = boot();
  ev(w, "SET.font='consolas';saveSet()");
  assert.equal(j(w, 'fullProfile()').settings.font, 'consolas', 'exported in settings');
  ev(w, "SET_FROM({font:'palatino'})");
  assert.equal(ev(w, 'SET.font'), 'palatino', 'valid import applied');
  ev(w, "SET_FROM({font:'not-a-font'})");
  assert.equal(ev(w, 'SET.font'), 'palatino', 'unknown font ignored');
});

test('WO46b: content-font CSS + stepper/emboss rules present', () => {
  assert.ok(HTML.includes('.sline,.osay,.coach,.fbub-peek,.onext,.branch-head,.obr-h,.bankchip{font-family:var(--contentFont,inherit)}'), 'content selectors wired');
  assert.ok(HTML.includes('.fgs[hidden]{display:none}'), 'stepper hidden rule (specificity trap)');
  assert.ok(HTML.includes('.fbub-h .fexp{flex:none'), 'emboss chip rule present');
  assert.ok(HTML.includes('pointer-events:none;transition:transform'), 'chip passes clicks through');
});

test('WO46: commitFlowGotoOrder reorders only the source bubble gotos, preserving other links', () => {
  const w = boot();
  enterFlowEdit(w);
  const ids = j(w, 'OBJ.slice(0,3).map(o=>o.id)');
  ev(w, `flowData().links=[{f:'st:0',t:'${ids[0]}'},{f:'st:0',t:'${ids[1]}'},{f:'st:1',t:'${ids[2]}'}];persist();renderFlow()`);
  const foot = w.document.querySelector('[data-fstagewrap="0"] .fbub-f');
  const unlinks = foot.querySelectorAll('[data-funlink]');
  assert.equal(unlinks.length, 2, 'two programmed gotos on st:0');
  foot.appendChild(unlinks[0]);
  ev(w, `commitFlowGotoOrder(document.querySelector('[data-fstagewrap="0"] .fbub-f'),'st:0')`);
  const links = j(w, 'flowData().links');
  assert.deepEqual(links.map(l => l.t), [ids[1], ids[0], ids[2]], 'st:0 gotos swapped, st:1 untouched');
  assert.deepEqual(links.map(l => l.f), ['st:0', 'st:0', 'st:1'], 'sources preserved');
});

test('WO46: flowSan preserves goto order through export/import', () => {
  const w = boot();
  const ids = j(w, 'OBJ.slice(0,2).map(o=>o.id)');
  const san = j(w, `flowSan({links:[{f:'st:0',t:'${ids[1]}'},{f:'st:0',t:'${ids[0]}'}]},OBJ,SCRIPT.length)`);
  assert.deepEqual(san.links.map(l => l.t), [ids[1], ids[0]], 'order kept, not sorted');
});

test('WO46: Lines sits in the right toolbar zone immediately before Reset view', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  const lines = w.document.getElementById('btnFlowLines'), reset = w.document.getElementById('btnFlowReset');
  assert.ok(lines.closest('#flowTools .ft-right'), 'Lines in ft-right');
  assert.ok(w.document.querySelector('#flowTools .ft-right #btnFlowReset'), 'Reset in ft-right');
  assert.equal(w.document.querySelector('#flowTools .ft-mid'), null, 'centered zone retired');
  assert.ok((lines.compareDocumentPosition(reset) & w.Node.DOCUMENT_POSITION_FOLLOWING) !== 0, 'Lines precedes Reset');
});

test('WO46b: goto drag arming is gated on flow + edit only (source ref derived from the bubble)', () => {
  assert.ok(HTML.includes("if(U.flow&&U.flowEdit){const gu=e.target.closest&&e.target.closest('#flowBoard .fbub-f [data-funlink]');"), 'arming guard present (no toggle gate)');
  assert.ok(HTML.includes("dragArm(e,foot,gu,'[data-funlink]',list=>commitFlowGotoOrder(list,src),false)"), 'uses the shared drag engine, 420ms hold');
});

test('WO46b: goto size persists after edit mode ends and applies to view-mode goto buttons', () => {
  const w = boot();
  enterFlowEdit(w);
  const ids = j(w, 'OBJ.slice(0,1).map(o=>o.id)');
  ev(w, `flowData().links=[{f:'st:0',t:'${ids[0]}'}];flowData().gotoScale=1.5;persist();applyFlowView()`);
  click(w, '#btnFlowEdit'); // exit edit
  assert.equal(ev(w, 'flowData().gotoScale'), 1.5, 'size holds after edit exit');
  assert.equal(w.document.getElementById('flowGotoScale').hidden, true, 'stepper hidden in view mode');
  const jump = w.document.querySelector('[data-fstagewrap="0"] .fbub-f [data-fjump]');
  assert.ok(jump, 'runtime goto button renders in view mode');
  assert.ok(jump.getAttribute('style').includes('zoom:1.5'), 'view-mode goto carries the persisted size');
  ev(w, 'renderFlow()');
  assert.ok(w.document.querySelector('[data-fstagewrap="0"] .fbub-f [data-fjump]').getAttribute('style').includes('zoom:1.5'), 'survives re-render');
});

test('WO46b: gotoScale rides the flow export; flowSan clamps and defaults', () => {
  const w = boot();
  ev(w, 'flowData().gotoScale=1.3');
  assert.equal(j(w, 'fullProfile()').flow.gotoScale, 1.3, 'exported in flow');
  assert.equal(j(w, 'flowSan({gotoScale:5},OBJ,SCRIPT.length)').gotoScale, 2, 'clamped high');
  assert.equal(j(w, 'flowSan({gotoScale:0.1},OBJ,SCRIPT.length)').gotoScale, 0.5, 'clamped low');
  assert.equal(j(w, 'flowSan({},OBJ,SCRIPT.length)').gotoScale, 1, 'default 1');
  assert.equal(j(w, "flowSan({gotoScale:'x'},OBJ,SCRIPT.length)").gotoScale, 1, 'invalid -> 1');
});

test('WO46b: collapsed headers carry the embossed expand chip; open headers use the plain caret', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  const chip = w.document.querySelector('.fbub[data-fbubwrap]:not(.open) .fexp');
  assert.ok(chip, 'objection collapsed chip exists');
  assert.equal(chip.querySelector('.car').textContent, '▸', 'collapsed chevron');
  assert.ok(w.document.querySelector('.fbub.stage:not(.open) .fexp'), 'stage collapsed chip exists');
  ev(w, 'flowData().prospect=true;renderFlow()');
  assert.ok(w.document.querySelector('.fbub.ms:not(.open) .fexp'), 'prospect collapsed chip exists');
  const id = j(w, "OBJ.find(o=>flowSide(o)==='L').id");
  ev(w, `flowToggle('${id}')`);
  const openBub = w.document.querySelector(`[data-fbubwrap="${id}"]`);
  assert.ok(openBub.classList.contains('open'), 'bubble opened');
  assert.equal(openBub.querySelector('.fexp'), null, 'no emboss chip when open');
  assert.equal(openBub.querySelector('.fbub-h .car').textContent, '▾', 'open caret');
});

test('WO46b: legacy flow files without gotoScale import at 100%', () => {
  const w = boot();
  const p = j(w, "sanitizeProfile({script:SCRIPT,obj:OBJ,flow:{sides:{},links:[]}},'x').p");
  assert.equal(p.flow.gotoScale, 1, 'legacy import defaults to 100%');
});
