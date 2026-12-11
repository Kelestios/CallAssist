/* WO42 mocked (jsdom) suite: Flow view toggle, canvas structure, collapsible bubbles,
   edit-mode side/goto programming, P.flow export + sanitize + both import paths,
   F2 collapse, fireSpiel reveal, profile-switch reset, convert-save removed.
   Real-browser layout/pan/download checks live in tests-live/wo42-e2e.mjs.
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

function boot() {
  const dom = new JSDOM(HTML, { url: 'http://localhost:8000/', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) {
      w.fetch = () => Promise.reject(new Error('network mocked'));
      w.Element.prototype.scrollTo = function () {};
      w.Element.prototype.scrollIntoView = function () {};
      w.HTMLMediaElement.prototype.play = () => Promise.resolve();
      w.HTMLMediaElement.prototype.pause = () => {};
      w.URL.createObjectURL = () => 'blob:mock-flow-prompt';
      w.open = () => { const win = { opener: {}, close() {} }; w.__opened = win; return win; };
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

test('WO42: assembly is the default view; flow tools hidden', () => {
  const w = boot();
  assert.equal(ev(w, 'U.flow'), false);
  assert.ok(w.document.body.className.indexOf('flow') < 0);
  assert.equal(w.document.getElementById('flowTools').hidden, true);
  assert.equal(w.document.getElementById('asmTools').hidden, false);
  assert.ok(w.document.getElementById('btnViewAsm').classList.contains('on'));
});

test('WO42: toggle to flow hides decks and builds the 3-column canvas', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  assert.equal(ev(w, 'U.flow'), true);
  assert.ok(w.document.body.classList.contains('flow'));
  assert.equal(w.document.getElementById('flowTools').hidden, false);
  assert.equal(w.document.getElementById('asmTools').hidden, true);
  assert.equal(w.document.querySelectorAll('#flowBoard .fcol').length, 3);
  assert.equal(w.document.querySelectorAll('#flowBoard [data-fstage]').length, ev(w, 'SCRIPT.length'));
  assert.equal(w.document.querySelectorAll('#flowBoard [data-fbub]').length, ev(w, 'OBJ.length'));
  assert.ok(ev(w, "OBJ.filter(o=>['early','quick'].includes(o.cat)).every(o=>flowSide(o)==='L')"));
  assert.ok(ev(w, "OBJ.filter(o=>!['early','quick'].includes(o.cat)).every(o=>flowSide(o)==='R')"));
});

test('WO42: bubbles start collapsed and expand/collapse on click', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  assert.equal(w.document.querySelectorAll('#flowBoard .fbub.open').length, 0);
  const id = ev(w, 'OBJ[0].id');
  click(w, `[data-fbub="${id}"]`);
  assert.ok(w.document.querySelector(`[data-fbub="${id}"]`).closest('.fbub').classList.contains('open'));
  click(w, `[data-fbub="${id}"]`);
  assert.ok(!w.document.querySelector(`[data-fbub="${id}"]`).closest('.fbub').classList.contains('open'));
});

test('WO42: edit mode programs sides + goto links into P.flow (persisted)', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  click(w, '#btnFlowEdit');
  assert.equal(ev(w, 'U.flowEdit'), true);
  const id = ev(w, "OBJ.find(o=>o.cat==='early').id");
  click(w, `[data-fside="${id}"]`);
  assert.equal(ev(w, `P.flow.sides['${id}']`), 'R');
  assert.equal(ev(w, `JSON.parse(localStorage.getItem('gceleste.v24.profiles')).find(p=>p.id===activeId).flow.sides['${id}']`), 'R');
  click(w, `[data-fgoto="${id}"]`);
  assert.equal(ev(w, 'U.flowFrom'), id);
  click(w, '[data-fstage="0"]');
  assert.deepEqual(j(w, 'P.flow.links'), [{ f: id, t: 'st:0' }]);
  click(w, `[data-fgoto="${id}"]`);
  click(w, '[data-fstage="0"]');
  assert.equal(ev(w, 'P.flow.links.length'), 1);
  click(w, '[data-funlink="0"]');
  assert.equal(ev(w, 'P.flow.links.length'), 0);
});

test('WO42: export carries flow; sanitize drops bogus refs; legacy files import clean', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  click(w, '#btnFlowEdit');
  const id = ev(w, 'OBJ[0].id');
  click(w, `[data-fgoto="${id}"]`);
  click(w, '[data-fstage="1"]');
  assert.deepEqual(j(w, 'fullProfile().flow.links'), [{ f: id, t: 'st:1' }]);
  const san = j(w, `sanitizeProfile({script:fullProfile().script,obj:fullProfile().obj,flow:{v:1,sides:{'${id}':'R','bogus':'L'},links:[{f:'${id}',t:'st:1'},{f:'nope',t:'st:0'},{f:'${id}',t:'st:999'},{f:'${id}',t:'${id}'}]}},'x').p.flow`);
  assert.deepEqual(san.sides, { [id]: 'R' });
  assert.deepEqual(san.links, [{ f: id, t: 'st:1' }]);
  const legacy = j(w, "sanitizeProfile({script:[{tag:'⭐ 01',short:'HOOK',title:'T',blocks:[{lines:[{t:'hi'}]}]}],obj:[]},'legacy')");
  assert.equal(legacy.p.flow, null);
  assert.ok(!legacy.err);
});

test('WO42: importCampaign applies flow (file name wins per WO25); profCommit carries it too', () => {
  const w = boot();
  const id = ev(w, 'OBJ[0].id');
  const file = ev(w, `JSON.stringify(Object.assign(fullProfile(),{name:'FlowImport',flow:{v:1,sides:{'${id}':'R'},links:[{f:'${id}',t:'st:0'}]}}))`);
  ev(w, `importCampaign(${JSON.stringify(file)},'flowfile')`);
  assert.equal(ev(w, 'P.name'), 'flowfile'); // WO25: caller file name beats internal name
  assert.equal(ev(w, `P.flow.sides['${id}']`), 'R');
  assert.deepEqual(j(w, 'P.flow.links'), [{ f: id, t: 'st:0' }]);
  ev(w, `G.prof=sanitizeProfile(JSON.parse(${JSON.stringify(file)}),'GateFlow').p;profCommit()`);
  assert.equal(ev(w, 'P.name'), 'GateFlow');
  assert.deepEqual(j(w, 'P.flow.links'), [{ f: id, t: 'st:0' }]);
});

test('WO42: F2 collapses bubbles but keeps the flow view; profile switch resets session state', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  const id = ev(w, 'OBJ[0].id');
  click(w, `[data-fbub="${id}"]`);
  assert.ok(ev(w, `U.flowOpen['${id}']`));
  ev(w, 'newCall()');
  assert.deepEqual(j(w, 'U.flowOpen'), {});
  assert.equal(ev(w, 'U.flow'), true);
  ev(w, "activate('builtin')");
  assert.equal(ev(w, 'U.flowEdit'), false);
  assert.equal(ev(w, 'U.flowFrom'), null);
  assert.deepEqual(j(w, 'U.flowOpen'), {});
});

test('WO42: fireSpiel reveals the matched bubble in flow view', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  const id = ev(w, 'OBJ[0].id');
  ev(w, 'fireSpiel({o:OBJ[0],score:5})');
  assert.ok(ev(w, `U.flowOpen['${id}']`));
  assert.ok(w.document.querySelector(`[data-fbub="${id}"]`).closest('.fbub').classList.contains('open'));
});

test('WO42: back to assembly restores the desks and stage card', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  click(w, '#btnViewAsm');
  assert.equal(ev(w, 'U.flow'), false);
  assert.ok(!w.document.body.classList.contains('flow'));
  assert.equal(w.document.getElementById('asmTools').hidden, false);
  assert.ok(w.document.getElementById('stageCard').innerHTML.length > 0);
});

test('WO42g: convert-save button and prompt are removed (native flow saves)', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  assert.equal(w.document.getElementById('btnFlowConvert'), null, 'button gone');
  assert.equal(ev(w, 'typeof FLOW_PROMPT'), 'undefined', 'prompt const gone');
  assert.equal(ev(w, 'typeof flowConvert'), 'undefined', 'handler gone');
});

test('WO42: flowSan rejects arrays/primitives and drops self links', () => {
  const w = boot();
  assert.equal(ev(w, 'flowSan([],[],0)'), null);
  assert.equal(ev(w, 'flowSan(null,[],0)'), null);
  assert.equal(ev(w, "flowSan('x',[],0)"), null);
  assert.equal(ev(w, "flowSan({v:1,sides:{},links:Array.from({length:300},()=>({f:'st:0',t:'st:0'}))},[],2).links.length"), 0);
});

test('WO42: Esc cancels a pending goto; stage nav keeps the flow highlight in sync', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  click(w, '#btnFlowEdit');
  const id = ev(w, 'OBJ[0].id');
  click(w, `[data-fgoto="${id}"]`);
  assert.equal(ev(w, 'U.flowFrom'), id);
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(ev(w, 'U.flowFrom'), null);
  assert.equal(ev(w, 'P.flow.links.length'), 0);
  ev(w, 'goStage(1)');
  assert.ok(w.document.querySelector('[data-fstage="1"]').closest('.fbub').classList.contains('cur'));
});


/* ---- WO42b: resizable bubbles, accordion spine, column dividers, per-lane scale,
   categorized right lane. Mocked logic/model/DOM; real drag/pan in tests-live. ---- */

test('WO42b: script spine is an accordion — opening a stage collapses the others', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  click(w, '[data-fstage="0"]');
  assert.ok(ev(w, "U.flowOpen['st:0']"));
  click(w, '[data-fstage="2"]');
  assert.ok(ev(w, "U.flowOpen['st:2']"));
  assert.ok(!ev(w, "U.flowOpen['st:0']"), 'first stage collapsed');
  assert.equal(w.document.querySelectorAll('#fcolC .fbub.open').length, 1);
  const a = ev(w, "OBJ.filter(o=>flowSide(o)==='L')[0].id");
  const b = ev(w, "OBJ.filter(o=>flowSide(o)==='L')[1].id");
  click(w, `[data-fbub="${a}"]`);
  click(w, `[data-fbub="${b}"]`);
  assert.ok(ev(w, `U.flowOpen['${a}']`) && ev(w, `U.flowOpen['${b}']`), 'side bubbles are not accordion');
});

test('WO42b: goto/reveal of a stage also collapses other stages', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  click(w, '[data-fstage="1"]');
  ev(w, "flowJump('st:3')");
  assert.ok(ev(w, "U.flowOpen['st:3']"));
  assert.ok(!ev(w, "U.flowOpen['st:1']"));
});

test('WO42b: per-lane scale control adjusts, clamps and persists independently', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  assert.equal(ev(w, "flowScale('L')"), 1);
  click(w, '[data-fscaletoggle="L"]');
  click(w, '[data-fscale="L|-1"]');
  assert.equal(ev(w, "flowScale('L')"), 0.9);
  assert.equal(ev(w, "JSON.parse(localStorage.getItem('gceleste.v24.profiles')).find(p=>p.id===activeId).flow.scale.L"), 0.9);
  for (let i = 0; i < 20; i++) click(w, '[data-fscale="L|-1"]');
  assert.equal(ev(w, "flowScale('L')"), 0.5, 'clamped at 0.5');
  for (let i = 0; i < 30; i++) click(w, '[data-fscale="L|1"]');
  assert.equal(ev(w, "flowScale('L')"), 1.6, 'clamped at 1.6');
  assert.equal(ev(w, "flowScale('C')"), 1);
  assert.equal(ev(w, "flowScale('R')"), 1);
});

test('WO42c: expanded side bubble mimics the center SCALE; width follows its lane', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  ev(w, "flowData().scale.L=0.6;flowData().scale.C=1;persist();renderFlow()");
  const id = ev(w, "OBJ.filter(o=>flowSide(o)==='L')[0].id");
  click(w, `[data-fbub="${id}"]`);
  const el = w.document.querySelector(`[data-fbub="${id}"]`).closest('.fbub');
  assert.ok(el.classList.contains('mimic'));
  const laneW = ev(w, 'flowColW()[0]');
  assert.ok(el.getAttribute('style').includes('width:' + (laneW - 6) + 'px'), 'width follows the left lane');
  assert.ok(el.getAttribute('style').includes('zoom:1;'), 'expanded side bubble zoom = center scale (capped at 1)');
});

test('WO42b: column widths render the grid; sanitize clamps/rejects colW', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  ev(w, "flowData().colW=[400,700,360];persist();renderFlow()");
  assert.equal(w.document.getElementById('flowBoard').style.gridTemplateColumns, '400px 8px 700px 8px 360px');
  assert.equal(w.document.querySelectorAll('#flowBoard .fdiv').length, 2);
  assert.equal(j(w, "flowSan({v:1,sides:{},links:[],colW:[100,9999,'x']},[],2)").colW, null);
  assert.deepEqual(j(w, "flowSan({v:1,sides:{},links:[],colW:[100,9999,300]},[],2)").colW, [220, 1400, 300]);
});

test('WO42c: bubbles follow lane width; no resize grips; arch/ord/showLinks sanitize', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  assert.equal(w.document.querySelectorAll('[data-fresize]').length, 0, 'resize grips removed');
  const id = ev(w, "OBJ.filter(o=>flowSide(o)==='L')[0].id");
  const el = w.document.querySelector(`[data-fbub="${id}"]`).closest('.fbub');
  const laneW = ev(w, 'flowColW()[0]');
  assert.ok(el.getAttribute('style').includes('width:' + (laneW - 6) + 'px'), 'bubble width follows lane');
  ev(w, "flowData().colW=[400,700,360];persist();renderFlow()");
  const el2 = w.document.querySelector(`[data-fbub="${id}"]`).closest('.fbub');
  assert.ok(el2.getAttribute('style').includes('width:394px'), 'bubble follows resized lane');
  const san = j(w, `flowSan({v:1,sides:{},links:[],arch:['${id}','bogus','${id}'],ord:['${id}','bogus'],showLinks:false,size:{'${id}':{w:500,h:9}}},[{id:'${id}'}],2)`);
  assert.deepEqual(san.arch, [id]);
  assert.deepEqual(san.ord, [id]);
  assert.equal(san.showLinks, false);
  assert.equal(san.size, undefined, 'legacy size dropped');
});

test('WO42b: right lane groups — add, rename, reorder, assign, delete with Undo', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  click(w, '#btnFlowEdit');
  const before = ev(w, 'flowGroups().length');
  assert.ok(before >= 1);
  click(w, '[data-fgroupadd]');
  assert.equal(ev(w, 'flowGroups().length'), before + 1);
  const gid = ev(w, 'flowGroups()[flowGroups().length-1].id');
  const b = w.document.querySelector(`[data-fgrouped="${gid}"]`);
  b.textContent = 'MY LATE GROUP';
  b.dispatchEvent(new w.FocusEvent('focusout', { bubbles: true }));
  assert.equal(ev(w, `flowGroups().find(g=>g.id==='${gid}').name`), 'MY LATE GROUP');
  const rid = ev(w, "OBJ.filter(o=>flowSide(o)==='R')[0].id");
  const sel = w.document.querySelector(`[data-fgroupset="${rid}"]`);
  sel.value = gid;
  sel.dispatchEvent(new w.Event('change', { bubbles: true }));
  assert.equal(ev(w, `flowGroupOf(OBJ.find(o=>o.id==='${rid}'))`), gid);
  click(w, `[data-fgroupup="${gid}"]`);
  assert.equal(ev(w, `flowGroups()[flowGroups().length-2].id`), gid);
  click(w, `[data-fgroupdel="${gid}"]`);
  assert.ok(!ev(w, `flowGroups().some(g=>g.id==='${gid}')`));
  const undoBtn = [...w.document.querySelectorAll('#toasts .toast button')].find(x => x.textContent === 'Undo');
  assert.ok(undoBtn, 'Undo offered');
  undoBtn.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.ok(ev(w, `flowGroups().some(g=>g.id==='${gid}')`), 'group restored');
  assert.equal(ev(w, `flowGroupOf(OBJ.find(o=>o.id==='${rid}'))`), gid, 'assignment restored');
});

test('WO42c: export carries layout + settings keys; legacy flow imports with defaults', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  const id = ev(w, 'OBJ[0].id');
  ev(w, `flowData().colW=[350,600,350];flowData().scale.R=0.8;flowData().arch=['${id}'];flowData().ord=['${id}'];flowData().showLinks=false;persist()`);
  const fp = j(w, 'fullProfile().flow');
  assert.deepEqual(fp.colW, [350, 600, 350]);
  assert.equal(fp.scale.R, 0.8);
  assert.deepEqual(fp.arch, [id]);
  assert.deepEqual(fp.ord, [id]);
  assert.equal(fp.showLinks, false);
  assert.ok(Array.isArray(fp.groups) && Array.isArray(fp.links));
  const san = j(w, "flowSan({v:1,sides:{},links:[]},[],2)");
  assert.equal(san.colW, null);
  assert.deepEqual(san.scale, { L: 1, C: 1, R: 1 });
  assert.deepEqual(san.arch, []);
  assert.deepEqual(san.ord, []);
  assert.equal(san.showLinks, true);
  assert.deepEqual(san.groups, []);
  assert.deepEqual(san.group, {});
});

test('WO42c: lane header search filters bubbles; clicking a result opens it', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  click(w, '[data-fsearch="L"]');
  assert.ok(w.document.querySelector('[data-fsearchin="L"]'), 'search input appears');
  const id = ev(w, "OBJ.filter(o=>flowSide(o)==='L')[0].id");
  const title = ev(w, "OBJ.filter(o=>flowSide(o)==='L')[0].title");
  const inp = w.document.querySelector('[data-fsearchin="L"]');
  inp.value = title;
  inp.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.ok(w.document.querySelectorAll('#fcolL .fbub').length >= 1, 'matching bubble shown');
  click(w, `[data-fbub="${id}"]`);
  assert.ok(ev(w, `!!U.flowOpen['${id}']`), 'result opens');
  click(w, '[data-fsearchx="L"]');
  assert.equal(ev(w, 'U.flowSearch'), null);
});

test('WO42c: archive hides a bubble; archive pop lists it; restore brings it back', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  const id = ev(w, 'OBJ[0].id');
  click(w, `[data-farch="${id}"]`);
  assert.ok(ev(w, `flowData().arch.indexOf('${id}')>=0`));
  assert.equal(w.document.querySelector(`[data-fbub="${id}"]`), null, 'archived bubble hidden');
  click(w, '#btnFlowArch');
  assert.equal(w.document.getElementById('flowArchPop').hidden, false);
  assert.ok(w.document.querySelector(`[data-funarch="${id}"]`), 'listed in archive');
  click(w, `[data-funarch="${id}"]`);
  assert.ok(ev(w, `flowData().arch.indexOf('${id}')<0`));
  assert.ok(w.document.querySelector(`[data-fbub="${id}"]`), 'restored to lane');
});

test('WO42c: side lanes keep at most 2 expanded; a third collapses the earliest', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  const ids = j(w, "OBJ.filter(o=>flowSide(o)==='L').slice(0,3).map(o=>o.id)");
  ids.forEach(id => click(w, `[data-fbub="${id}"]`));
  assert.ok(!ev(w, `!!U.flowOpen['${ids[0]}']`), 'earliest collapsed');
  assert.ok(ev(w, `!!U.flowOpen['${ids[1]}']`) && ev(w, `!!U.flowOpen['${ids[2]}']`), 'two newest open');
});

test('WO42c: commitFlowOrder persists drag order within a lane', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  const list = w.document.querySelector('#fcolL .fcol-b');
  const bubs = [...list.querySelectorAll('.fbub[data-fbubwrap]')];
  const ids = bubs.map(b => b.dataset.fbubwrap);
  list.appendChild(bubs[0]);
  ev(w, 'commitFlowOrder(document.querySelector("#fcolL .fcol-b"))');
  const ord = j(w, 'flowData().ord');
  assert.equal(ord[ord.length - 1], ids[0], 'dragged id now last in ord');
});

test('WO42c: clicking a stage bubble body (not just the header) expands it', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  const wrap = w.document.querySelector('[data-fstagewrap="0"]');
  wrap.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.ok(ev(w, "!!U.flowOpen['st:0']"), 'whole-bubble click expands stage');
});

test('WO42c: Lines toggle hides goto arrows; Edit Assembly jumps to assembly edit mode', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  ev(w, "flowData().links=[{f:'st:0',t:OBJ[0].id}];persist();renderFlow();flowDraw()");
  assert.ok(ev(w, "document.querySelectorAll('#flowSvg .flink').length") >= 1, 'arrow drawn');
  click(w, '#btnFlowEdit');
  click(w, '[data-flinks]');
  ev(w, 'flowDraw()');
  assert.equal(ev(w, 'flowData().showLinks'), false);
  assert.equal(ev(w, "document.querySelectorAll('#flowSvg .flink').length"), 0, 'arrows hidden');
  click(w, '#btnFlowScript');
  assert.equal(ev(w, 'U.flow'), false, 'back to assembly');
  assert.equal(ev(w, 'U.editScript'), true, 'edit mode on');
});

test('WO42d: default lane widths give the late lane more room; old equal default migrates', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  assert.deepEqual(j(w, 'flowColW()'), [300, 560, 460], 'new default: late wider than early');
  assert.equal(w.document.getElementById('flowBoard').style.gridTemplateColumns, '300px 8px 560px 8px 460px');
  ev(w, 'flowData().colW=[330,560,330];persist()');
  assert.deepEqual(j(w, 'flowColW()'), [300, 560, 460], 'old equal-width default refreshes');
  assert.equal(ev(w, 'flowData().colW'), null, 'migrated to unset');
  ev(w, 'flowData().colW=[400,700,360];persist()');
  assert.deepEqual(j(w, 'flowColW()'), [400, 700, 360], 'custom widths preserved');
});

test('WO42d: renderFlow preserves each lane scrollTop across the rebuild', () => {
  const w = boot();
  click(w, '#btnViewFlow');
  ev(w, "document.querySelector('#fcolL .fcol-b').scrollTop=120;document.querySelector('#fcolC .fcol-b').scrollTop=80;document.querySelector('#fcolR .fcol-b').scrollTop=40");
  ev(w, 'renderFlow()');
  assert.equal(ev(w, "document.querySelector('#fcolL .fcol-b').scrollTop"), 120, 'left lane kept');
  assert.equal(ev(w, "document.querySelector('#fcolC .fcol-b').scrollTop"), 80, 'center lane kept');
  assert.equal(ev(w, "document.querySelector('#fcolR .fcol-b').scrollTop"), 40, 'right lane kept');
});

test('WO42d: lane scrollbars hidden in CSS; lane-focus helper present', () => {
  assert.ok(HTML.includes('.fcol-b::-webkit-scrollbar{width:0;height:0;display:none}'), 'webkit scrollbar hidden');
  assert.ok(/\.fcol-b\{[^}]*scrollbar-width:none/.test(HTML), 'standard scrollbar-width:none on lanes');
  const w = boot();
  click(w, '#btnViewFlow');
  assert.equal(ev(w, 'typeof flowLaneFocus'), 'function', 'flowLaneFocus defined');
});
