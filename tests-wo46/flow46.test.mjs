/* WO46 mocked (jsdom) suite — flow edit controls:
   Resize Goto (edit-only enlarged goto targets + hold-drag reorder of a bubble's programmed
   gotos), a global content-font selector (scripts/objections/Prospect/spiel) that rides the
   settings export, and ⤷ Lines moved next to ⌂ Reset view. Real-browser geometry + real
   mouse drag live in tests-live/wo46-e2e.mjs. §4.16: compare via JSON. */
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
const j = (w, code) => JSON.parse(ev(w, 'JSON.stringify(' + code + ')'));
const enterFlowEdit = w => { click(w, '#btnViewFlow'); click(w, '#btnFlowEdit'); };

test('WO46: Resize Goto button is edit-only and toggles the goto-big board class', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  const gb = w.document.getElementById('btnFlowGotoBig');
  assert.ok(gb, 'Resize Goto exists');
  assert.equal(gb.hidden, true, 'hidden outside edit mode');
  click(w, '#btnFlowEdit');
  assert.equal(gb.hidden, false, 'visible in edit mode');
  assert.equal(w.document.getElementById('flowBoard').classList.contains('goto-big'), false, 'off by default');
  click(w, '#btnFlowGotoBig');
  assert.equal(w.document.getElementById('flowBoard').classList.contains('goto-big'), true, 'on after toggle');
  assert.ok(gb.classList.contains('on'), 'button reads active');
  click(w, '#btnFlowGotoBig');
  assert.equal(w.document.getElementById('flowBoard').classList.contains('goto-big'), false, 'off again');
  click(w, '#btnFlowEdit');
  assert.equal(gb.hidden, true, 'hidden again when edit ends');
});

test('WO46: font selectors exist, offer 7 fonts, default selected; flow one is edit-only', () => {
  const w = boot();
  const a = w.document.getElementById('fontSel'), f = w.document.getElementById('fontSelFlow');
  assert.ok(a && f, 'both selects exist');
  assert.equal(a.options.length, 7, '7 curated fonts');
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

test('WO46: content-font CSS targets script/objection/prospect/spiel surfaces', () => {
  assert.ok(HTML.includes('.sline,.osay,.coach,.fbub-peek,.onext,.branch-head,.obr-h,.bankchip{font-family:var(--contentFont,inherit)}'), 'content selectors wired');
  assert.ok(HTML.includes('#flowBoard.goto-big .fbub-f [data-funlink]{font-size:14px'), 'enlarged goto rule present');
});

test('WO46: commitFlowGotoOrder reorders only the source bubble gotos, preserving other links', () => {
  const w = boot();
  enterFlowEdit(w);
  const ids = j(w, 'OBJ.slice(0,3).map(o=>o.id)');
  ev(w, `flowData().links=[{f:'st:0',t:'${ids[0]}'},{f:'st:0',t:'${ids[1]}'},{f:'st:1',t:'${ids[2]}'}];persist();renderFlow()`);
  const foot = w.document.querySelector('[data-fstagewrap="0"] .fbub-f');
  const unlinks = foot.querySelectorAll('[data-funlink]');
  assert.equal(unlinks.length, 2, 'two programmed gotos on st:0');
  foot.appendChild(unlinks[0]); // move first goto to the end -> DOM order [1,0]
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

test('WO46: goto drag arming is gated on flow + edit + Resize Goto (source ref derived from the bubble)', () => {
  assert.ok(HTML.includes("if(U.flow&&U.flowEdit&&U.flowGotoBig){const gu=e.target.closest&&e.target.closest('#flowBoard .fbub-f [data-funlink]');"), 'arming guard present');
  assert.ok(HTML.includes("dragArm(e,foot,gu,'[data-funlink]',list=>commitFlowGotoOrder(list,src),false)"), 'uses the shared drag engine, 420ms hold');
});
