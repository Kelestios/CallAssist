/* WO42e mocked (jsdom) suite — the flow-view + qualifier iteration:
   Focus Objections rename, Edit Assembly label, Lines next to Reset in the flow toolbar (WO46, edit-mode only),
   lane-scale arrow-down dropdown, lane-header search actually engaging (the pointer
   capture bug), Type of Appointment default + additive migration + booking prefill,
   pinned Additional notes contract, qualifiers Hide mirroring Settings.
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
const bootProfiles = profiles => make(w => {
  w.localStorage.setItem('gceleste.v24.profiles', JSON.stringify(profiles));
  w.localStorage.setItem('gceleste.v24.active', JSON.stringify(profiles[0].id));
});
const click = (w, sel) => w.document.querySelector(sel).dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const ev = (w, code) => w.eval(code);
const j = (w, code) => JSON.parse(ev(w, 'JSON.stringify(' + code + ')'));

test('WO42f: lane renamed FOCUS OBJECTIONS; Edit Assembly; Lines next to Reset in the toolbar, edit-only', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  const lt = w.document.querySelector('#fcolL .fcol-t').textContent;
  assert.match(lt, /FOCUS OBJECTIONS/);
  assert.ok(!/EARLY OBJECTIONS/.test(w.document.getElementById('flowBoard').textContent), 'old lane name gone');
  assert.equal(w.document.getElementById('btnFlowScript').textContent.trim(), '✎ Edit Assembly');
  assert.equal(w.document.getElementById('btnFlowLinks'), null, 'old WO42c toolbar id stays retired');
  const btn = w.document.getElementById('btnFlowLines');
  assert.ok(btn && btn.closest('#flowTools') && btn.closest('.ft-right'), 'Lines sits in the right toolbar zone next to Reset (WO46)');
  assert.equal(btn.hidden, true, 'hidden while edit mode is off');
  assert.equal(w.document.querySelectorAll('#fcolC .fcol-h [data-flinks]').length, 0, 'no longer on the lane header');
  click(w, '#btnFlowEdit');
  assert.equal(btn.hidden, false, 'shown in edit mode');
  ev(w, "flowData().links=[{f:'st:0',t:OBJ[0].id}];persist();renderFlow();flowDraw()");
  assert.ok(ev(w, "document.querySelectorAll('#flowSvg .flink').length") >= 1, 'arrow drawn');
  click(w, '#btnFlowLines');
  ev(w, 'flowDraw()');
  assert.equal(ev(w, 'flowData().showLinks'), false);
  assert.equal(ev(w, "document.querySelectorAll('#flowSvg .flink').length"), 0, 'arrows hidden');
  assert.equal(btn.classList.contains('on'), false, 'button reflects the hidden state');
  click(w, '#btnFlowLines');
  assert.equal(ev(w, 'flowData().showLinks'), true, 'toggles back on');
  click(w, '#btnFlowEdit');
  assert.equal(btn.hidden, true, 'hides again when edit mode ends');
});

test('WO42e: Edit Assembly still jumps to the assembly line with edit mode on', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  click(w, '#btnFlowScript');
  assert.equal(ev(w, 'U.flow'), false);
  assert.equal(ev(w, 'U.editScript'), true);
});

test('WO42e: lane scale is an arrow-down dropdown with smaller / bigger / reset', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  assert.equal(w.document.querySelectorAll('.fscale-pop').length, 0, 'closed by default');
  const btn = w.document.querySelector('[data-fscaletoggle="L"]');
  assert.match(btn.textContent, /\u25BE/, 'arrow-down affordance');
  assert.match(btn.textContent, /100%/, 'shows the current scale');
  click(w, '[data-fscaletoggle="L"]');
  assert.ok(w.document.querySelector('.fscale-pop'), 'dropdown opens');
  assert.ok(w.document.querySelector('.fscale-pop [data-fscale="L|-1"]'), 'smaller inside');
  assert.ok(w.document.querySelector('.fscale-pop [data-fscale="L|1"]'), 'bigger inside');
  click(w, '[data-fscale="L|-1"]');
  assert.equal(ev(w, "flowScale('L')"), 0.9);
  assert.ok(w.document.querySelector('.fscale-pop'), 'stays open for repeat clicks');
  assert.equal(ev(w, "JSON.parse(localStorage.getItem('gceleste.v24.profiles')).find(p=>p.id===activeId).flow.scale.L"), 0.9, 'persisted');
  click(w, '[data-fscalers="L"]');
  assert.equal(ev(w, "flowScale('L')"), 1, 'reset returns to 100%');
  assert.equal(ev(w, "flowScale('C')"), 1, 'other lanes untouched');
  click(w, '[data-fscaletoggle="L"]');
  assert.equal(w.document.querySelectorAll('.fscale-pop').length, 0, 'toggles closed');
});

test('WO42e: clicking a lane header engages search; typing isolates matching objection headers', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  const title = w.document.querySelector('#fcolL .fcol-t');
  assert.equal(title.dataset.fsearch, 'L');
  const total = ev(w, "OBJ.filter(o=>flowSide(o)==='L').length");
  title.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.equal(ev(w, 'U.flowSearch'), 'L', 'header click engages search mode');
  assert.equal(w.document.querySelector('#fcolL .fcol-t'), null, 'header text disappears');
  const inp = w.document.querySelector('[data-fsearchin="L"]');
  assert.ok(inp, 'replaced by a typing field');
  const pick = j(w, "(()=>{const o=OBJ.filter(x=>flowSide(x)==='L')[0];return{id:o.id,title:o.title}})()");
  inp.value = pick.title;
  inp.dispatchEvent(new w.Event('input', { bubbles: true }));
  const shown = j(w, "[...document.querySelectorAll('#fcolL [data-fbubwrap]')].map(e=>e.dataset.fbubwrap)");
  assert.ok(shown.includes(pick.id), 'the matching objection stays');
  assert.ok(shown.length < total, 'non-matching objections are isolated out');
  assert.ok(w.document.querySelector('[data-fsearchin="L"]'), 'field survives the re-render');
  click(w, '[data-fsearchx="L"]');
  assert.equal(ev(w, 'U.flowSearch'), null, 'close restores the header');
  assert.ok(w.document.querySelector('#fcolL .fcol-t'));
  assert.equal(ev(w, "document.querySelectorAll('#fcolL [data-fbubwrap]').length"), total);
});

test('WO42e: the canvas pan handler ignores lane headers so the search click is never swallowed', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  const src = ev(w, "document.documentElement.outerHTML");
  assert.ok(src.includes(".fdiv,.fcol-h,.fgroup-h,.fscale-wrap,[data-fsearch]"), 'header selectors excluded from pan');
});

test('WO42e: Type of Appointment ships required between Roof Shading and has-solar, and prefills booking', () => {
  const w = boot();
  const keys = j(w, 'SOLAR_FIELDS.map(f=>f.k)');
  assert.equal(keys.indexOf('apptType'), keys.indexOf('shading') + 1, 'directly after Roof Shading');
  assert.equal(keys.indexOf('hasSolar'), keys.indexOf('apptType') + 1, 'directly before has-solar');
  const f = j(w, "SOLAR_FIELDS.find(f=>f.k==='apptType')");
  assert.equal(f.req, true, 'required — renders the * marker');
  assert.equal(f.type, 'select');
  assert.deepEqual(f.opts, ['Virtual', 'In Home']);
  assert.ok(w.document.getElementById('qf_apptType'), 'rendered in the qualifier checklist');
  const opts = j(w, "[...document.getElementById('qf_apptType').options].map(o=>o.value).filter(Boolean)");
  assert.deepEqual(opts, ['Virtual', 'In Home']);
  ev(w, "S.lead.apptType='Virtual'");
  assert.ok(ev(w, "new URL(buildBookingPlan({}).url).searchParams.get('type_of_appointment')==='Virtual'"), 'verified HighLevel key carries it');
  ev(w, "S.lead.apptType='In Home'");
  assert.ok(ev(w, "new URL(buildBookingPlan({}).url).searchParams.get('type_of_appointment')==='In Home'"));
  assert.match(ev(w, 'qualCopyText()'), /Type of Appointment: In Home/, 'Copy all carries it too');
  ev(w, "S.lead.apptType='Nonsense'");
  assert.equal(ev(w, "new URL(buildBookingPlan({}).url).searchParams.get('type_of_appointment')"), null, 'unknown option never prefills');
});

test('WO42e: apptType migration is additive, idempotent, and skips custom field lists', () => {
  const base = boot();
  const old = j(base, 'PROFILES').map((p, i) => {
    const c = JSON.parse(JSON.stringify(p));
    c.id = 'cust' + i; c.kind = 'custom'; c.name = 'Saved line ' + i;
    c.fields = c.fields.filter(f => f.k !== 'apptType');
    return c;
  });
  assert.ok(old.every(p => p.fields.some(f => f.k === 'shading') && p.fields.some(f => f.k === 'hasSolar')), 'fixture has the pair');
  const byId = (w, id) => j(w, 'PROFILES').find(p => p.id === id);
  const w1 = bootProfiles(old);
  old.forEach(o => {
    const p = byId(w1, o.id);
    assert.equal(p.fields.filter(f => f.k === 'apptType').length, 1, 'inserted exactly once in ' + o.id);
    const ks = p.fields.map(f => f.k);
    assert.equal(ks.indexOf('apptType'), ks.indexOf('shading') + 1, 'inserted in the right place');
    assert.equal(ks.length, o.fields.length + 1, 'nothing else added or dropped');
  });
  const w2 = bootProfiles(j(w1, 'PROFILES'));
  old.forEach(o => assert.equal(byId(w2, o.id).fields.filter(f => f.k === 'apptType').length, 1, 'idempotent on a second load'));
  const custom = JSON.parse(JSON.stringify(old));
  custom[0].fields = custom[0].fields.filter(f => f.k !== 'shading');
  const w3 = bootProfiles(custom);
  assert.equal(byId(w3, custom[0].id).fields.filter(f => f.k === 'apptType').length, 0, 'a list without the adjacent pair is left alone');
});

test('WO42e: Additional notes pins bottom before it, top after it, and sits in place while visible', () => {
  const w = boot();
  const slot = w.document.getElementById('notesSlot');
  const pin = w.document.getElementById('notesPin');
  const sc = w.document.querySelector('#qualBody .q-scroll');
  assert.ok(slot && pin && sc, 'slot, overlay and scroll container exist');
  assert.equal(ev(w, 'typeof notesPinUpdate'), 'function');
  const rect = (el, top, bottom) => { el.getBoundingClientRect = () => ({ top, bottom, left: 0, right: 300, width: 300, height: bottom - top, x: 0, y: top }); };
  const row = () => w.document.querySelector('[data-row="notes"]');
  rect(sc, 100, 500);
  /* in view -> natural place, overlay hidden */
  if (pin.contains(row())) { slot.appendChild(row()); slot.style.height = ''; }
  rect(slot, 200, 280); rect(row(), 200, 280);
  ev(w, 'notesPinUpdate()');
  assert.equal(pin.hidden, true, 'on screen: not pinned');
  assert.ok(slot.contains(row()), 'on screen: sits in the checklist');
  /* below the fold -> pinned to the bottom, slot keeps the geometry */
  rect(slot, 600, 680); rect(row(), 600, 680);
  ev(w, 'notesPinUpdate()');
  assert.equal(pin.hidden, false);
  assert.equal(pin.dataset.mode, 'bottom', 'before you reach it: bottom');
  assert.ok(pin.contains(row()), 'the real row moved into the overlay');
  assert.equal(slot.style.height, '80px', 'slot preserves scroll geometry');
  assert.ok(w.document.getElementById('qf_notes'), 'the real textarea moved — not cloned');
  assert.equal(w.document.querySelectorAll('[data-row="notes"]').length, 1, 'exactly one notes row');
  /* scrolled past -> pinned to the top, still one row */
  rect(slot, 20, 90);
  ev(w, 'notesPinUpdate()');
  assert.equal(pin.dataset.mode, 'top', 'past it: top');
  assert.ok(pin.contains(row()));
  assert.equal(w.document.querySelectorAll('[data-row="notes"]').length, 1);
  /* back into view -> restored */
  rect(slot, 220, 300);
  ev(w, 'notesPinUpdate()');
  assert.equal(pin.hidden, true);
  assert.ok(slot.contains(row()), 'restored to its natural place');
  assert.equal(slot.style.height, '', 'slot height released');
  /* hiding the panel always restores */
  rect(slot, 600, 680); ev(w, 'notesPinUpdate()');
  ev(w, 'U.rightOpen=false;applyLayout();notesPinUpdate()');
  assert.ok(w.document.getElementById('notesSlot').contains(row()), 'restored when the panel hides');
  assert.equal(w.document.getElementById('notesPin').hidden, true);
  ev(w, 'U.rightOpen=true;U.qualOpen=true;applyLayout();renderQual()');
  assert.equal(w.document.querySelectorAll('[data-row="notes"]').length, 1, 're-render never duplicates the row');
});

test('WO42e: qualifiers ✕ became Hide — same toggle, label and pulse as Settings', () => {
  const w = boot();
  ev(w, 'U.rightOpen=true;U.qualOpen=true;applyLayout()');
  const b = () => w.document.getElementById('btnQualClose');
  assert.equal(b().textContent.trim(), '◀ Hide');
  assert.equal(b().classList.contains('pulse'), true, 'pulses like the Settings Hide button');
  assert.equal(ev(w, "getComputedStyle(document.getElementById('btnQualClose')).animationName"),
               ev(w, "getComputedStyle(document.getElementById('btnCfgHide')).animationName"), 'shares the Settings animation');
  assert.equal(w.document.getElementById('rightCol').classList.contains('collapsed'), false);
  click(w, '#btnQualClose');
  assert.equal(ev(w, 'U.rightOpen'), false, 'toggles instead of a one-way close');
  assert.equal(w.document.getElementById('rightCol').classList.contains('collapsed'), true, 'collapses to the rail');
  assert.equal(w.document.getElementById('rightTab').hidden, false, 'vertical tab reopens it');
  assert.equal(b().textContent.trim(), '▶ Show');
  assert.equal(b().classList.contains('pulse'), false);
  click(w, '#btnQualClose');
  assert.equal(ev(w, 'U.rightOpen'), true, 'toggles back');
  assert.equal(w.document.getElementById('rightCol').classList.contains('collapsed'), false);
  assert.equal(b().textContent.trim(), '◀ Hide');
});
