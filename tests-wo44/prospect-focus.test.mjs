/* WO44b mocked (jsdom) suite: the 🧠 PROSPECT STAGE ⇄ 🌙 LATE OBJECTIONS right-lane toggle
   (next to the lane scale control), user-authored tiles or defaults loaded as goto-programmable
   bubbles, persisted/exported/imported mode, and Script Flow click-to-read focus.
   Real geometry (centering + header dock) lives in tests-live/wo44-e2e.mjs.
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
  w.URL.createObjectURL = () => 'blob:mock-wo44b';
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
const flowOn = w => { ev(w, "activate('builtin')"); click(w, '#btnViewFlow'); };

test('WO44b: the right lane header carries a Prospect toggle beside the scale control; default is Late', () => {
  const w = boot(); flowOn(w);
  const hdr = w.document.querySelector('#fcolR .fcol-h');
  assert.ok(hdr.querySelector('[data-fprospect]'), 'toggle present');
  assert.ok(hdr.querySelector('[data-fscaletoggle="R"]'), 'scale (resize) control present');
  assert.equal(ev(w, 'flowData().prospect'), false);
  assert.ok(hdr.textContent.includes('LATE OBJECTIONS'));
  assert.ok(w.document.querySelector('#fcolR [data-fbub]'), 'late objections shown by default');
  assert.equal(w.document.querySelectorAll('#fcolR [data-fms]').length, 0);
});

test('WO44b: toggling loads the Prospect Stage tiles as bubbles (defaults when none authored)', () => {
  const w = boot(); flowOn(w);
  click(w, '[data-fprospect]');
  assert.equal(ev(w, 'flowData().prospect'), true);
  const n = ev(w, 'MIND.length');
  assert.equal(w.document.querySelectorAll('#fcolR [data-fms]').length, n, 'one bubble per prospect tile');
  assert.ok(w.document.querySelector('#fcolR .fcol-h').textContent.includes('PROSPECT STAGE'));
  assert.equal(w.document.querySelectorAll('#fcolR [data-fbub]').length, 0, 'late objections hidden in prospect mode');
  assert.equal(w.document.querySelector('#fcolR [data-fms="0"] b').textContent, ev(w, 'MIND[0].t'));
});

test('WO44b: toggling back restores the Late Objections lane', () => {
  const w = boot(); flowOn(w);
  click(w, '[data-fprospect]');
  click(w, '[data-fprospect]');
  assert.equal(ev(w, 'flowData().prospect'), false);
  assert.ok(w.document.querySelector('#fcolR [data-fbub]'), 'late objections back');
  assert.equal(w.document.querySelectorAll('#fcolR [data-fms]').length, 0);
});

test('WO44b: user-authored prospect tiles load as bubbles; mode persists + exports + imports', () => {
  const w = boot({ mind: [{ t: 'CUSTOM A', h: 200, lines: [{ t: 'line a', cue: '' }] }, { t: 'CUSTOM B', h: 40, lines: [] }] });
  flowOn(w);
  click(w, '[data-fprospect]');
  assert.deepEqual(j(w, "[...document.querySelectorAll('#fcolR [data-fms] b')].map(b=>b.textContent)"), ['CUSTOM A', 'CUSTOM B']);
  assert.equal(ev(w, "JSON.parse(localStorage.getItem('gceleste.v24.profiles')).find(p=>p.id===activeId).flow.prospect"), true, 'persisted');
  assert.equal(ev(w, 'fullProfile().flow.prospect'), true, 'exported');
  const file = ev(w, "JSON.stringify(Object.assign(fullProfile(),{name:'ProspectFile'}))");
  ev(w, `importCampaign(${JSON.stringify(file)},'pf')`);
  assert.equal(ev(w, 'flowData().prospect'), true, 'import applies the mode');
  assert.equal(ev(w, 'flowSan({v:1,sides:{},links:[]},[],2).prospect'), false, 'legacy defaults to late');
});

test('WO44b: a prospect bubble expands inline with its power phrases', () => {
  const w = boot(); flowOn(w);
  click(w, '[data-fprospect]');
  click(w, '[data-fms="0"]');
  assert.ok(ev(w, "!!U.flowOpen['ms:0']"));
  const wrap = w.document.querySelector('[data-fmswrap="0"]');
  assert.ok(wrap.classList.contains('open'));
  assert.ok(wrap.querySelectorAll('.fbub-b .osay').length >= 1, 'lines rendered');
});

test('WO44b: prospect bubbles are goto-programmable (source and target)', () => {
  const w = boot(); flowOn(w);
  click(w, '[data-fprospect]');
  click(w, '#btnFlowEdit');
  click(w, '[data-fgoto="ms:0"]');
  assert.equal(ev(w, 'U.flowFrom'), 'ms:0');
  click(w, '[data-fstage="0"]');
  assert.deepEqual(j(w, 'P.flow.links'), [{ f: 'ms:0', t: 'st:0' }]);
  assert.equal(ev(w, "flowLabel('ms:0')"), '🧠 ' + ev(w, 'MIND[0].t'));
  click(w, '[data-fgoto="st:1"]');
  click(w, '[data-fms="1"]');
  assert.deepEqual(j(w, 'P.flow.links'), [{ f: 'ms:0', t: 'st:0' }, { f: 'st:1', t: 'ms:1' }]);
});

test('WO44b: flowSan keeps in-range ms refs and drops out-of-range ones', () => {
  const w = boot(); flowOn(w);
  const n = ev(w, 'MIND.length');
  const san = j(w, `flowSan({v:1,sides:{},links:[{f:'ms:0',t:'st:0'},{f:'ms:${n + 5}',t:'st:0'}]},[],2)`);
  assert.deepEqual(san.links, [{ f: 'ms:0', t: 'st:0' }]);
});

test('WO44b: clicking a Script Flow stage opens it, sets the stage, and uses the read-focus helper', () => {
  const w = boot(); flowOn(w);
  assert.equal(ev(w, 'typeof flowFocusRead'), 'function');
  click(w, '[data-fstage="2"]');
  assert.ok(ev(w, "!!U.flowOpen['st:2']"));
  assert.equal(ev(w, 'S.stage'), 2);
  assert.ok(!ev(w, "!!U.flowOpen['st:0']"), 'accordion keeps one stage open');
});

test('WO44b: prospect mode does not disturb the center spine or the focus lane', () => {
  const w = boot(); flowOn(w);
  const stages = ev(w, 'SCRIPT.length');
  click(w, '[data-fprospect]');
  assert.equal(w.document.querySelectorAll('#fcolC [data-fstage]').length, stages, 'center spine intact');
  assert.ok(w.document.querySelector('#fcolL [data-fbub]'), 'focus lane intact');
});

test('WO44c: prospect bubble resets the desk .ms flex-row so power-phrase lines wrap inside it', () => {
  const w = boot(); flowOn(w);
  click(w, '[data-fprospect]');
  const wrap = w.document.querySelector('[data-fmswrap="0"]');
  assert.ok(wrap.classList.contains('ms'), 'bubble carries the desk .ms class');
  let disp = null, wrapRule = false;
  for (const ss of w.document.styleSheets) { let rules; try { rules = ss.cssRules; } catch { continue; }
    for (const r of rules) { if (!r.selectorText) continue;
      if (r.selectorText === '.fbub.ms') disp = r.style.display;
      if (r.selectorText === '.fbub.ms .fbub-b .osay') wrapRule = /anywhere|break-word/.test(r.style.overflowWrap + ' ' + r.style.wordBreak);
    } }
  assert.equal(disp, 'block', '.fbub.ms overrides the desk .ms display:flex with a stacked block');
  assert.ok(wrapRule, 'prospect lines get overflow-wrap/word-break so long text breaks');
});
