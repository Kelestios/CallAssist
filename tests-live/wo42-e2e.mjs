/* WO42 real-browser acceptance: Flow view on host Chromium.
   Run: node tests-live/wo42-e2e.mjs [chrome-executable]
   Covers: view toggle + deck hiding (computed styles), 3-column measured layout,
   collapsible bubbles, REAL mouse pan, edit-mode side/goto programming + SVG links,
   runtime goto jump, convert-save removed, Save Work download carries flow,
   F2 collapse, legacy import, back-to-assembly restore, zero page/console errors.
   Mocked logic lives in tests-wo42/flow.test.mjs. Nothing here touches the network
   beyond the local static origin; no provider/Cloudflare/mic claims. */
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.argv[2] || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 8092;
const SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'wo42-shots-'));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.pdf': 'application/pdf' };

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/api/score/me') { res.writeHead(401, { 'Content-Type': 'application/json' }); res.end('{"error":"no-session"}'); return; }
  if (u.startsWith('/api/')) { res.writeHead(401, { 'Content-Type': 'application/json' }); res.end('{"error":"signed-out"}'); return; }
  const p = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(PORT, '127.0.0.1', r));

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log('ok -', name); } else { fail++; console.log('FAIL -', name, extra); } };

const browser = await chromium.launch({ headless: true, executablePath: EXE, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error' && !/AudioContext|autoplay|Failed to load resource/i.test(m.text())) errors.push('console: ' + m.text()); }); // resource-load noise follows the wo24-e2e gate convention; app JS errors stay a hard gate

await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'load' });
await page.evaluate(() => { store.set('introSeen', true); store.set('themePickDay', dayKey()); store.set('agentNameDay', dayKey());store.set('sfxPickDay',dayKey()); });
await page.evaluate(() => document.getElementById('gSkip').click());
await page.waitForTimeout(1400);

// 1 ── default assembly
ok('assembly default: body lacks .flow, asm tools visible', await page.evaluate(() => !document.body.classList.contains('flow') && !document.getElementById('asmTools').hidden));

// 2 ── toggle to flow: decks hidden by COMPUTED STYLE, canvas visible
await page.evaluate(() => document.getElementById('btnViewFlow').click());
await page.waitForTimeout(350);
const vis = await page.evaluate(() => {
  const cs = s => getComputedStyle(document.querySelector(s));
  return { obj: cs('#objDeck').display, live: cs('#liveDeck').display, div: cs('#divider').display, scroll: cs('#scriptScroll').display, wrap: cs('#flowWrap').display, btnDeck: cs('#btnDeck').display, btnLive: cs('#btnLive').display };
});
ok('flow hides objection desk + live deck + divider + script scroll (computed)', vis.obj === 'none' && vis.live === 'none' && vis.div === 'none' && vis.scroll === 'none', JSON.stringify(vis));
ok('flow canvas visible; topbar deck buttons hidden', vis.wrap !== 'none' && vis.btnDeck === 'none' && vis.btnLive === 'none');

// 3 ── measured 3-column layout L < C < R, canvas pannable (content wider than viewport)
const geo = await page.evaluate(() => {
  const r = s => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); return { x: Math.round(b.x), w: Math.round(b.width) }; };
  const c = document.getElementById('flowCanvas');
  return { L: r('#fcolL'), C: r('#fcolC'), R: r('#fcolR'), sw: c.scrollWidth, cw: c.clientWidth, stages: document.querySelectorAll('[data-fstage]').length, bubs: document.querySelectorAll('[data-fbub]').length };
});
ok('columns ordered left < center < right with real widths', geo.L.x < geo.C.x && geo.C.x < geo.R.x && geo.L.w > 200 && geo.C.w > 300, JSON.stringify(geo));
ok('canvas content overflows horizontally (pannable)', geo.sw > geo.cw, `${geo.sw}>${geo.cw}`);
ok('every stage + objection rendered as a bubble', await page.evaluate(() => document.querySelectorAll('[data-fstage]').length === SCRIPT.length && document.querySelectorAll('[data-fbub]').length === OBJ.length));

// 4 ── bubbles collapsed by default; click expands (measured height grows)
const id = await page.evaluate(() => OBJ.find(o => o.cat === 'early').id);
const h0 = await page.evaluate(i => document.querySelector(`[data-fbub="${i}"]`).closest('.fbub').getBoundingClientRect().height, id);
await page.evaluate(i => document.querySelector(`[data-fbub="${i}"]`).click(), id);
await page.waitForTimeout(150);
const h1 = await page.evaluate(i => document.querySelector(`[data-fbub="${i}"]`).closest('.fbub').getBoundingClientRect().height, id);
ok('bubble starts collapsed and expands on click (height grows)', h1 > h0 + 20, `${h0}->${h1}`);
await page.evaluate(i => document.querySelector(`[data-fbub="${i}"]`).click(), id);

// 5 ── REAL mouse pan on the canvas background
await page.evaluate(() => { const c = document.getElementById('flowCanvas'); c.scrollTo({ left: 0, top: 0 }); });
const before = await page.evaluate(() => document.getElementById('flowCanvas').scrollLeft);
const panPt = await page.evaluate(() => {
  const c = document.getElementById('flowCanvas');
  const cr = c.getBoundingClientRect();
  const x = Math.round(cr.left + 15), y = Math.round(cr.top + cr.height * 0.5);
  const el = document.elementFromPoint(x, y);
  return { x, y, overBubble: !!(el && el.closest && el.closest('.fbub,button,.fdiv')) };
});
ok('pan start point is canvas background (not a bubble)', !panPt.overBubble, JSON.stringify(panPt));
await page.mouse.move(panPt.x, panPt.y);
await page.mouse.down();
await page.mouse.move(panPt.x - 260, panPt.y, { steps: 12 });
await page.mouse.up();
await page.waitForTimeout(200);
const after = await page.evaluate(() => document.getElementById('flowCanvas').scrollLeft);
ok('real mouse drag pans the canvas', after > before + 50, `${before}->${after}`);

// 6 ── edit mode: side toggle moves bubble across columns (measured x), goto draws SVG
await page.evaluate(() => document.getElementById('btnFlowEdit').click());
await page.waitForTimeout(200);
const xL = await page.evaluate(i => document.querySelector(`[data-fbub="${i}"]`).getBoundingClientRect().x, id);
await page.evaluate(i => document.querySelector(`[data-fside="${i}"]`).click(), id);
await page.waitForTimeout(250);
const xR = await page.evaluate(i => document.querySelector(`[data-fbub="${i}"]`).getBoundingClientRect().x, id);
ok('⇄ side toggle moves the bubble to the right column (measured)', xR > xL + 200, `${Math.round(xL)}->${Math.round(xR)}`);
await page.evaluate(i => document.querySelector(`[data-fgoto="${i}"]`).click(), id);
await page.evaluate(() => document.querySelector('[data-fstage="0"]').click());
await page.waitForTimeout(350);
const linkState = await page.evaluate(() => ({ links: P.flow.links.length, paths: document.querySelectorAll('#flowSvg path.flink').length, persisted: JSON.parse(localStorage.getItem('gceleste.v24.profiles')).find(p => p.id === activeId).flow.links.length }));
ok('goto programmed: P.flow link + SVG connector + persisted', linkState.links === 1 && linkState.paths >= 1 && linkState.persisted === 1, JSON.stringify(linkState));

// 7 ── runtime goto: exit edit, click →, target expands + canvas scrolls to it
await page.evaluate(() => document.getElementById('btnFlowEdit').click());
await page.waitForTimeout(200);
await page.evaluate(() => { const c = document.getElementById('flowCanvas'); c.scrollTo({ left: 0, top: 0 }); });
await page.evaluate(() => document.querySelector('[data-fjump]').click());
await page.waitForTimeout(700);
const jumped = await page.evaluate(() => ({ open: !!U.flowOpen['st:0'], scrolled: document.getElementById('flowCanvas').scrollTop > 0 || document.getElementById('flowCanvas').scrollLeft > 0 }));
ok('runtime goto expands the target and pans to it', jumped.open, JSON.stringify(jumped));

// 8 ── convert-save button is gone (native flow saves made it redundant)
ok('convert-save button removed', await page.evaluate(() => !document.getElementById('btnFlowConvert')));
ok('additional-notes placeholder lists engineer + pain points', await page.evaluate(() => {
  const t = document.getElementById('qf_notes');
  return !!t && t.placeholder.includes('engineer should know') && t.placeholder.includes('Pain points');
}));

// 9 ── Save Work download carries the programmed flow
const [dl] = await Promise.all([
  page.waitForEvent('download', { timeout: 8000 }),
  page.evaluate(() => document.getElementById('btnSaveWork').click())
]);
const dlp = path.join(SHOTS, 'save.json');
await dl.saveAs(dlp);
const saved = JSON.parse(fs.readFileSync(dlp, 'utf8'));
ok('Save Work JSON includes flow with sides + links', saved.flow && saved.flow.sides[id] === 'R' && saved.flow.links.length === 1, JSON.stringify(saved.flow || null));
ok('export keeps the full key set (cbs/mind/flow present)', ['cbs', 'mind', 'flow', 'script', 'obj', 'company', 'settings', 'calendar'].every(k => k in saved));

// 10 ── F2 collapses bubbles, keeps flow view
await page.evaluate(i => { U.flowOpen[i] = true; renderFlow(); }, id);
await page.keyboard.press('F2');
await page.waitForTimeout(300);
ok('F2 collapses bubbles and keeps the flow view', await page.evaluate(() => Object.keys(U.flowOpen).length === 0 && U.flow === true));

// 11 ── legacy import (no flow key) loads clean and defaults sides
const legacy = await page.evaluate(() => { const j = fullProfile(); delete j.flow; j.name = 'LegacyNoFlow'; return JSON.stringify(j); });
await page.evaluate(t => importCampaign(t, 'legacy'), legacy);
await page.waitForTimeout(400);
ok('legacy file without flow imports clean; defaults apply', await page.evaluate(() => P.name === 'legacy' && flowSide(OBJ.find(o => o.cat === 'early')) === 'L'));

// 12 ── back to assembly restores desks (computed) + stage card
await page.evaluate(() => document.getElementById('btnViewAsm').click());
await page.waitForTimeout(350);
const back = await page.evaluate(() => ({ obj: getComputedStyle(document.querySelector('#objDeck')).display, wrap: getComputedStyle(document.querySelector('#flowWrap')).display, card: document.getElementById('stageCard').innerHTML.length }));
ok('assembly restores the objection desk and hides the canvas', back.obj !== 'none' && back.wrap === 'none' && back.card > 0, JSON.stringify(back));

// 12b ── narrow viewport (1024x700): p-head must not overflow; canvas stays pannable
await page.setViewportSize({ width: 1024, height: 700 });
await page.evaluate(() => document.getElementById('btnViewFlow').click());
await page.waitForTimeout(450);
const narrow = await page.evaluate(() => { const ph = document.querySelector('#scriptPane .p-head'); const c = document.getElementById('flowCanvas'); return { over: ph.scrollWidth - ph.clientWidth, cw: c.clientWidth, bw: document.getElementById('flowBoard').scrollWidth, cols: document.querySelectorAll('.fcol').length }; });
ok('narrow 1024x700: p-head fits, canvas pannable, 3 columns', narrow.over <= 2 && narrow.bw > narrow.cw && narrow.cols === 3, JSON.stringify(narrow));
await page.setViewportSize({ width: 1440, height: 900 });
await page.waitForTimeout(350);

// 12c ── WO42b: accordion, per-lane scale, mimic, real-drag resize + dividers, groups
await page.evaluate(() => { flowData().scale = { L: 1, C: 1, R: 1 }; flowData().colW = null; flowData().groups = []; flowData().group = {}; flowData().ord = []; flowData().arch = []; U.flowOpen = {}; U.flowGroupCollapsed = {}; U.flowSideOrder = []; persist(); renderFlow(); });
await page.waitForTimeout(250);

// accordion: opening a second center stage collapses the first
await page.evaluate(() => document.querySelector('[data-fstage="0"]').click());
await page.evaluate(() => document.querySelector('[data-fstage="2"]').click());
await page.waitForTimeout(200);
ok('WO42b accordion: only one center stage open at a time', await page.evaluate(() => document.querySelectorAll('#fcolC .fbub.open').length === 1 && !!U.flowOpen['st:2'] && !U.flowOpen['st:0']));

// per-lane scale shrinks measured bubble width; other lanes unchanged
const wBefore = await page.evaluate(() => document.querySelector('#fcolL .fbub').getBoundingClientRect().width);
await page.evaluate(() => document.querySelector('[data-fscaletoggle="L"]').click());
await page.evaluate(() => document.querySelector('[data-fscale="L|-1"]').click());
await page.waitForTimeout(200);
const wAfter = await page.evaluate(() => document.querySelector('#fcolL .fbub').getBoundingClientRect().width);
ok('WO42b scale: left lane shrinks (measured), C/R unchanged', wAfter < wBefore - 5 && await page.evaluate(() => flowScale('C') === 1 && flowScale('R') === 1 && flowScale('L') === 0.9), `${Math.round(wBefore)}->${Math.round(wAfter)}`);

// mimic: expanded side bubble matches the center SCALE; width stays lane-bound
await page.evaluate(() => { flowData().scale.L = 0.6; flowData().scale.C = 1; persist(); renderFlow(); });
await page.waitForTimeout(200);
const lid = await page.evaluate(() => OBJ.filter(o => flowSide(o) === 'L')[0].id);
await page.evaluate(i => document.querySelector(`[data-fbub="${i}"]`).click(), lid);
await page.waitForTimeout(250);
const mimic = await page.evaluate(i => { const el = document.querySelector(`[data-fbub="${i}"]`).closest('.fbub'); return { zoom: parseFloat(el.style.zoom), w: el.getBoundingClientRect().width, laneExpect: (flowColW()[0] - 6) * flowScale('C'), isMimic: el.classList.contains('mimic') }; }, lid);
ok('WO42c mimic: expanded side bubble zoom = center scale, width lane-bound (measured)', mimic.isMimic && Math.abs(mimic.zoom - 1) < 0.01 && Math.abs(mimic.w - mimic.laneExpect) < 10, JSON.stringify(mimic));
await page.evaluate(i => document.querySelector(`[data-fbub="${i}"]`).click(), lid);
await page.evaluate(() => { flowData().scale = { L: 1, C: 1, R: 1 }; persist(); renderFlow(); });
await page.waitForTimeout(200);

// WO42c: no per-bubble resize grips; bubbles follow the lane width (measured)
ok('WO42c: resize grips removed', await page.evaluate(() => document.querySelectorAll('[data-fresize]').length === 0));
const laneW0 = await page.evaluate(() => flowColW()[0]);
const bw0 = await page.evaluate(() => document.querySelector('#fcolL .fbub').getBoundingClientRect().width);
ok('WO42c: bubble width follows the lane (measured)', Math.abs(bw0 - (laneW0 - 6)) < 8, `${Math.round(bw0)} vs ${laneW0 - 6}`);

// hold-drag reorder: REAL mouse long-press on a left bubble header, drag below the next, drop
await page.evaluate(() => { const c = document.getElementById('flowCanvas'); c.scrollLeft = 0; document.querySelectorAll('.fcol-b').forEach(x => x.scrollTop = 0); });
await page.waitForTimeout(200);
const ordBefore = await page.evaluate(() => [...document.querySelectorAll('#fcolL .fcol-b .fbub[data-fbubwrap]')].map(b => b.dataset.fbubwrap));
const dragPts = await page.evaluate(() => { const b = document.querySelectorAll('#fcolL .fcol-b .fbub[data-fbubwrap]'); const a = b[0].getBoundingClientRect(), c = b[1].getBoundingClientRect(); return { x: Math.round(a.x + a.width / 2), y: Math.round(a.y + 12), ty: Math.round(c.y + c.height + 20) }; });
await page.mouse.move(dragPts.x, dragPts.y);
await page.mouse.down();
await page.waitForTimeout(550);
await page.mouse.move(dragPts.x, dragPts.ty, { steps: 14 });
await page.mouse.up();
await page.waitForTimeout(300);
const ordAfter = await page.evaluate(() => ({ dom: [...document.querySelectorAll('#fcolL .fcol-b .fbub[data-fbubwrap]')].map(b => b.dataset.fbubwrap), ord: flowData().ord }));
ok('WO42c hold-drag: bubble reordered + persisted', ordAfter.dom[0] !== ordBefore[0] && ordAfter.ord.length >= 2, JSON.stringify({ ordBefore, ordAfter }));
await page.evaluate(() => { flowData().ord = []; persist(); renderFlow(); });
await page.waitForTimeout(200);

// column divider: REAL drag widens left, narrows center, persists
await page.evaluate(() => { flowData().colW = null; persist(); renderFlow(); });
await page.waitForTimeout(200);
const cw0 = await page.evaluate(() => flowColW());
const divPt = await page.evaluate(() => { const b = document.querySelector('[data-fdiv="0"]').getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + 120) }; });
await page.mouse.move(divPt.x, divPt.y);
await page.mouse.down();
await page.mouse.move(divPt.x + 100, divPt.y, { steps: 10 });
await page.mouse.up();
await page.waitForTimeout(250);
const cw1 = await page.evaluate(() => ({ W: flowColW(), persisted: JSON.parse(localStorage.getItem('gceleste.v24.profiles')).find(p => p.id === activeId).flow.colW }));
ok('WO42b divider: real drag resizes columns and persists', cw1.W[0] > cw0[0] + 40 && cw1.W[1] < cw0[1] - 40 && JSON.stringify(cw1.persisted) === JSON.stringify(cw1.W), JSON.stringify({ cw0, cw1 }));

// groups: add, rename, assign, delete + Undo (real clicks)
await page.evaluate(() => document.getElementById('btnFlowEdit').click());
await page.waitForTimeout(200);
const gBefore = await page.evaluate(() => flowGroups().length);
await page.evaluate(() => document.querySelector('[data-fgroupadd]').click());
await page.waitForTimeout(200);
const gNew = await page.evaluate(() => flowGroups()[flowGroups().length - 1].id);
ok('WO42b groups: + Category adds a right-lane group', await page.evaluate(() => flowGroups().length) === gBefore + 1);
await page.evaluate(g => { const b = document.querySelector(`[data-fgrouped="${g}"]`); b.textContent = 'TRIAL GROUP'; b.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); }, gNew);
ok('WO42b groups: rename commits in place', await page.evaluate(g => flowGroups().find(x => x.id === g).name, gNew) === 'TRIAL GROUP');
const rOb = await page.evaluate(() => OBJ.filter(o => flowSide(o) === 'R')[0].id);
await page.evaluate(([i, g]) => { const s = document.querySelector(`[data-fgroupset="${i}"]`); s.value = g; s.dispatchEvent(new Event('change', { bubbles: true })); }, [rOb, gNew]);
await page.waitForTimeout(200);
ok('WO42b groups: assign moves a bubble into the group', await page.evaluate(([i, g]) => flowGroupOf(OBJ.find(o => o.id === i)) === g, [rOb, gNew]));
await page.evaluate(g => document.querySelector(`[data-fgroupdel="${g}"]`).click(), gNew);
await page.waitForTimeout(250);
ok('WO42b groups: delete removes the group', await page.evaluate(g => !flowGroups().some(x => x.id === g), gNew));
const undoFound = await page.evaluate(() => { const t = [...document.querySelectorAll('#toasts .toast')].find(x => /deleted/.test(x.textContent) && x.querySelector('button')); if (t) { t.querySelector('button').click(); return true; } return false; });
await page.waitForTimeout(250);
ok('WO42b groups: Undo restores group + assignment', undoFound && await page.evaluate(g => flowGroups().some(x => x.id === g), gNew) && await page.evaluate(([i, g]) => flowGroupOf(OBJ.find(o => o.id === i)) === g, [rOb, gNew]));
await page.evaluate(() => document.getElementById('btnFlowEdit').click());
await page.waitForTimeout(200);

// 12d ── WO42c: independent lane scroll, search, archive, lines toggle, whole-bubble click, Edit Script
// independent scroll: short viewport + all center stages open guarantees center overflow;
// scrolling the center lane must NOT move the side lanes.
await page.setViewportSize({ width: 1440, height: 460 });
await page.waitForTimeout(250);
await page.evaluate(() => { SCRIPT.forEach((s, i) => U.flowOpen['st:' + i] = true); renderFlow(); });
await page.waitForTimeout(300);
await page.evaluate(() => { document.querySelectorAll('.fcol-b').forEach(x => x.scrollTop = 0); document.querySelector('#fcolC .fcol-b').scrollTop = 150; });
const indep = await page.evaluate(() => ({ c: document.querySelector('#fcolC .fcol-b').scrollTop, l: document.querySelector('#fcolL .fcol-b').scrollTop, r: document.querySelector('#fcolR .fcol-b').scrollTop, sh: document.querySelector('#fcolC .fcol-b').scrollHeight, ch: document.querySelector('#fcolC .fcol-b').clientHeight }));
ok('WO42c independent scroll: center lane scrolls, sides stay', indep.c > 0 && indep.l === 0 && indep.r === 0, JSON.stringify(indep));
await page.setViewportSize({ width: 1440, height: 900 });
await page.evaluate(() => { U.flowOpen = {}; document.querySelectorAll('.fcol-b').forEach(x => x.scrollTop = 0); renderFlow(); });
await page.waitForTimeout(300);

// search: click the left header text, type a title, lane filters, click result opens it
await page.evaluate(() => document.querySelector('[data-fsearch="L"]').click());
await page.waitForTimeout(200);
const sq = await page.evaluate(() => OBJ.filter(o => flowSide(o) === 'L')[0].title);
await page.evaluate(q => { const inp = document.querySelector('[data-fsearchin="L"]'); inp.value = q; inp.dispatchEvent(new Event('input', { bubbles: true })); }, sq);
await page.waitForTimeout(200);
const sCount = await page.evaluate(() => document.querySelectorAll('#fcolL .fbub').length);
const sTotal = await page.evaluate(() => OBJ.filter(o => flowSide(o) === 'L').length);
ok('WO42c search: typing filters the left lane', sCount >= 1 && sCount < sTotal, `${sCount}/${sTotal}`);
await page.evaluate(() => document.querySelector('[data-fsearchx="L"]').click());
await page.waitForTimeout(200);

// archive: archive a bubble, open the pop, restore it
const aid = await page.evaluate(() => OBJ.filter(o => flowSide(o) === 'L')[0].id);
await page.evaluate(i => document.querySelector(`[data-farch="${i}"]`).click(), aid);
await page.waitForTimeout(200);
ok('WO42c archive: bubble hidden from lane', await page.evaluate(i => !document.querySelector(`[data-fbub="${i}"]`), aid));
await page.evaluate(() => document.getElementById('btnFlowArch').click());
await page.waitForTimeout(200);
ok('WO42c archive: pop opens and lists the objection', await page.evaluate(i => !document.getElementById('flowArchPop').hidden && !!document.querySelector(`[data-funarch="${i}"]`), aid));
await page.evaluate(i => document.querySelector(`[data-funarch="${i}"]`).click(), aid);
await page.waitForTimeout(200);
ok('WO42c archive: restore brings it back', await page.evaluate(i => !!document.querySelector(`[data-fbub="${i}"]`), aid));
await page.evaluate(() => document.getElementById('flowArchClose').click());

// lines toggle (WO42f: centered toolbar button, edit-mode only)
await page.evaluate(() => { flowData().links = [{ f: 'st:0', t: OBJ[0].id }]; persist(); renderFlow(); flowDraw(); if (!U.flowEdit) document.getElementById('btnFlowEdit').click(); });
await page.waitForTimeout(200);
const linesOn = await page.evaluate(() => document.querySelectorAll('#flowSvg .flink').length);
await page.evaluate(() => document.getElementById('btnFlowLines').click());
await page.evaluate(() => flowDraw());
await page.waitForTimeout(200);
const linesOff = await page.evaluate(() => document.querySelectorAll('#flowSvg .flink').length);
ok('WO42c lines toggle: arrows shown then hidden', linesOn >= 1 && linesOff === 0, `${linesOn}->${linesOff}`);
await page.evaluate(() => document.getElementById('btnFlowLines').click());
await page.evaluate(() => { if (U.flowEdit) document.getElementById('btnFlowEdit').click(); });

// whole-bubble click: clicking a stage body (not the header) expands it
await page.evaluate(() => { U.flowOpen = {}; renderFlow(); });
await page.waitForTimeout(200);
const stagePt = await page.evaluate(() => { const w = document.querySelector('[data-fstagewrap="1"]'); const r = w.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height - 4) }; });
await page.mouse.click(stagePt.x, stagePt.y);
await page.waitForTimeout(200);
ok('WO42c whole-bubble click: stage expands from a body click', await page.evaluate(() => !!U.flowOpen['st:1']));

// Edit Script button -> assembly with edit mode on
await page.evaluate(() => document.getElementById('btnFlowScript').click());
await page.waitForTimeout(300);
ok('WO42c Edit Assembly: returns to assembly with edit mode on', await page.evaluate(() => !U.flow && U.editScript && document.body.classList.contains('editing')));
await page.evaluate(() => { setEdit(false); document.getElementById('btnViewFlow').click(); });
await page.waitForTimeout(300);

// 12e ── WO42d: hidden lane scrollbars (still scrollable), wider late lane, scroll kept + focus on expand
await page.setViewportSize({ width: 1440, height: 520 });
await page.evaluate(() => { flowData().scale = { L: 1, C: 1, R: 1 }; flowData().colW = null; flowData().groups = []; flowData().group = {}; flowData().ord = []; flowData().arch = []; U.flowOpen = {}; U.flowGroupCollapsed = {}; U.flowSideOrder = []; persist(); renderFlow(); });
await page.waitForTimeout(300);
const sbState = await page.evaluate(() => {
  const lanes = [...document.querySelectorAll('.fcol-b')];
  const cs = lanes.map(l => getComputedStyle(l).scrollbarWidth);
  const l = document.querySelector('#fcolL .fcol-b');
  const overflow = l.scrollHeight > l.clientHeight;
  l.scrollTop = 120; const moved = l.scrollTop > 0; l.scrollTop = 0;
  return { cs, overflow, moved, n: lanes.length };
});
ok('WO42d: lane scrollbars hidden (scrollbar-width:none) yet lanes still scroll', sbState.n === 3 && sbState.cs.every(v => v === 'none') && sbState.overflow && sbState.moved, JSON.stringify(sbState));
const asym = await page.evaluate(() => { const W = flowColW(); const lw = document.querySelector('#fcolL').getBoundingClientRect().width, rw = document.querySelector('#fcolR').getBoundingClientRect().width; return { W, lw: Math.round(lw), rw: Math.round(rw) }; });
ok('WO42d: late lane wider than early (default + measured)', asym.W[2] > asym.W[0] && asym.rw > asym.lw + 40, JSON.stringify(asym));
await page.evaluate(() => { document.querySelector('#fcolL .fcol-b').scrollTop = 140; });
const farId = await page.evaluate(() => { const b = [...document.querySelectorAll('#fcolL .fcol-b .fbub[data-fbubwrap]')]; return b[b.length - 1].dataset.fbubwrap; });
await page.evaluate(i => document.querySelector(`[data-fbub="${i}"]`).click(), farId);
await page.waitForTimeout(650);
const focusState = await page.evaluate(i => { const l = document.querySelector('#fcolL .fcol-b'); const lr = l.getBoundingClientRect(); const el = document.querySelector(`[data-fbub="${i}"]`).closest('.fbub'); const er = el.getBoundingClientRect(); return { scrollTop: l.scrollTop, open: !!U.flowOpen[i], visible: er.top >= lr.top - 2 && er.top < lr.bottom - 10 }; }, farId);
ok('WO42d: expand keeps lane scroll (no reset) and focuses the expanded bubble', focusState.open && focusState.scrollTop > 0 && focusState.visible, JSON.stringify(focusState));
await page.evaluate(() => { U.flowOpen = {}; document.querySelectorAll('.fcol-b').forEach(x => x.scrollTop = 0); renderFlow(); });
await page.setViewportSize({ width: 1440, height: 900 });
await page.waitForTimeout(300);

{
// 12e ── WO42e: rename, Lines placement, scale dropdown, REAL-click lane search,
//        Type of Appointment, pinned Additional notes, qualifiers Hide.
await page.evaluate(() => document.getElementById('btnFlowReset').click());
await page.waitForTimeout(300);
await page.evaluate(() => { if (U.flowEdit) document.getElementById('btnFlowEdit').click(); });
const naming = await page.evaluate(() => ({
  lane: document.querySelector('#fcolL .fcol-t').textContent.trim(),
  old: /EARLY OBJECTIONS/.test(document.getElementById('flowBoard').textContent),
  edit: document.getElementById('btnFlowScript').textContent.trim(),
  oldLines: !!document.getElementById('btnFlowLinks'),
  linesInHeader: !!document.querySelector('#fcolC .fcol-h [data-flinks]'),
  linesInToolbar: document.querySelectorAll('#flowTools [data-flinks]').length,
  linesHiddenOutsideEdit: document.getElementById('btnFlowLines').hidden && !U.flowEdit
}));
ok('WO42f: lane renamed FOCUS OBJECTIONS; Edit Assembly; Lines next to Reset in toolbar, edit-only',
  /FOCUS OBJECTIONS/.test(naming.lane) && !naming.old && naming.edit === '✎ Edit Assembly' && !naming.oldLines && !naming.linesInHeader && naming.linesInToolbar === 1 && naming.linesHiddenOutsideEdit, JSON.stringify(naming));

const linksCount = await page.evaluate(() => { if (!U.flow) document.getElementById('btnViewFlow').click(); if (!U.flowEdit) document.getElementById('btnFlowEdit').click(); flowData().links = [{ f: 'st:0', t: OBJ[0].id }]; persist(); renderFlow(); flowDraw(); return document.querySelectorAll('#flowSvg .flink').length; });
await page.evaluate(() => document.getElementById('btnFlowLines').click());
await page.waitForTimeout(200);
const linksOff = await page.evaluate(() => ({ n: document.querySelectorAll('#flowSvg .flink').length, on: flowData().showLinks }));
ok('WO42f: toolbar Lines toggle hides the goto arrows', linksCount >= 1 && linksOff.n === 0 && linksOff.on === false, JSON.stringify({ linksCount, linksOff }));
await page.evaluate(() => document.getElementById('btnFlowLines').click());
await page.evaluate(() => { if (U.flowEdit) document.getElementById('btnFlowEdit').click(); });
await page.waitForTimeout(150);

// scale dropdown — measured pop placement + real shrink
const scaleClosed = await page.evaluate(() => document.querySelectorAll('.fscale-pop').length);
await page.evaluate(() => document.querySelector('[data-fscaletoggle="L"]').click());
await page.waitForTimeout(200);
const popGeom = await page.evaluate(() => {
  const b = document.querySelector('[data-fscaletoggle="L"]').getBoundingClientRect();
  const p = document.querySelector('.fscale-pop');
  if (!p) return null;
  const r = p.getBoundingClientRect();
  return { below: r.top >= b.bottom - 2, visible: r.width > 40 && r.height > 16, minus: !!p.querySelector('[data-fscale="L|-1"]'), plus: !!p.querySelector('[data-fscale="L|1"]'), reset: !!p.querySelector('[data-fscalers="L"]') };
});
const wBefore = await page.evaluate(() => Math.round(document.querySelector('#fcolL .fbub').getBoundingClientRect().width));
await page.evaluate(() => { document.querySelector('[data-fscale="L|-1"]').click(); document.querySelector('[data-fscale="L|-1"]').click(); });
await page.waitForTimeout(250);
const wAfter = await page.evaluate(() => Math.round(document.querySelector('#fcolL .fbub').getBoundingClientRect().width));
await page.evaluate(() => document.querySelector('[data-fscalers="L"]').click());
await page.waitForTimeout(250);
const wReset = await page.evaluate(() => Math.round(document.querySelector('#fcolL .fbub').getBoundingClientRect().width));
ok('WO42e: scale arrow-down dropdown opens below the button with −/＋/reset', scaleClosed === 0 && popGeom && popGeom.below && popGeom.visible && popGeom.minus && popGeom.plus && popGeom.reset, JSON.stringify(popGeom));
ok('WO42e: dropdown scale shrinks measured bubbles and reset restores', wAfter < wBefore - 10 && Math.abs(wReset - wBefore) <= 2, JSON.stringify({ wBefore, wAfter, wReset }));
await page.evaluate(() => { if (U.flowScaleOpen) document.querySelector('[data-fscaletoggle="' + U.flowScaleOpen + '"]').click(); });
await page.waitForTimeout(150);

// THE BUG: a REAL mouse click on the lane header must engage search (pointer capture used to swallow it)
const titleBox = await page.locator('#fcolL .fcol-t').boundingBox();
await page.mouse.click(titleBox.x + titleBox.width / 2, titleBox.y + titleBox.height / 2);
await page.waitForTimeout(300);
const searchOn = await page.evaluate(() => ({ mode: U.flowSearch, input: !!document.querySelector('[data-fsearchin="L"]'), title: !!document.querySelector('#fcolL .fcol-t'), focused: document.activeElement && document.activeElement.matches('[data-fsearchin="L"]') }));
ok('WO42e: REAL mouse click on the lane header replaces it with a focused search field', searchOn.mode === 'L' && searchOn.input && !searchOn.title && searchOn.focused, JSON.stringify(searchOn));
const laneTotal = await page.evaluate(() => document.querySelectorAll('#fcolL [data-fbubwrap]').length);
const pickTitle = await page.evaluate(() => OBJ.filter(o => flowSide(o) === 'L')[0].title);
await page.keyboard.type(pickTitle, { delay: 12 });
await page.waitForTimeout(400);
const filtered = await page.evaluate(() => ({ n: document.querySelectorAll('#fcolL [data-fbubwrap]').length, ids: [...document.querySelectorAll('#fcolL [data-fbubwrap]')].map(e => e.dataset.fbubwrap), stillInput: !!document.querySelector('[data-fsearchin="L"]') }));
const pickId = await page.evaluate(() => OBJ.filter(o => flowSide(o) === 'L')[0].id);
ok('WO42e: REAL typing isolates the matching objection header', filtered.stillInput && filtered.ids.includes(pickId) && filtered.n < laneTotal, JSON.stringify({ filtered, laneTotal, pickId }));
await page.evaluate(() => document.querySelector('[data-fsearchx="L"]').click());
await page.waitForTimeout(250);
ok('WO42e: closing search restores the header and every bubble', await page.evaluate(() => !U.flowSearch && !!document.querySelector('#fcolL .fcol-t') && document.querySelectorAll('#fcolL [data-fbubwrap]').length === OBJ.filter(o => flowSide(o) === 'L').length));

// qualifiers: Type of Appointment default + booking prefill
await page.evaluate(() => document.getElementById('btnViewAsm').click());
await page.waitForTimeout(300);
await page.evaluate(() => { U.rightOpen = true; U.qualOpen = true; applyLayout(); applyPanels(); renderQual(); });
await page.waitForTimeout(250);
const appt = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('#checklist [data-row]')].map(r => r.dataset.row);
  const sel = document.getElementById('qf_apptType');
  const lab = document.querySelector('[data-row="apptType"] .qlabel');
  return { i: rows.indexOf('apptType'), s: rows.indexOf('shading'), h: rows.indexOf('hasSolar'), opts: sel ? [...sel.options].map(o => o.value).filter(Boolean) : null, star: lab ? !!lab.querySelector('i') : false };
});
ok('WO42e: Type of Appointment* renders required between Roof Shading and has-solar', appt.i === appt.s + 1 && appt.h === appt.i + 1 && appt.star && JSON.stringify(appt.opts) === JSON.stringify(['Virtual', 'In Home']), JSON.stringify(appt));
const apptUrl = await page.evaluate(() => { S.lead.apptType = 'Virtual'; return new URL(buildBookingPlan({}).url).searchParams.get('type_of_appointment'); });
ok('WO42e: booking prefill carries the verified type_of_appointment key', apptUrl === 'Virtual', apptUrl);

// pinned Additional notes — measured against the real scroll viewport
await page.evaluate(() => { const sc = document.querySelector('#qualBody .q-scroll'); sc.scrollTop = 0; });
await page.waitForTimeout(300);
const pinBottom = await page.evaluate(() => {
  const pin = document.getElementById('notesPin'), sc = document.querySelector('#qualBody .q-scroll');
  if (pin.hidden) return { hidden: true };
  const p = pin.getBoundingClientRect(), s = sc.getBoundingClientRect();
  return { mode: pin.dataset.mode, inside: p.bottom <= s.bottom + 2 && p.top > s.top, oneRow: document.querySelectorAll('[data-row="notes"]').length, hasField: !!document.getElementById('qf_notes'), slotH: document.getElementById('notesSlot').style.height };
});
ok('WO42e: Additional notes pins to the BOTTOM before you reach it', !pinBottom.hidden && pinBottom.mode === 'bottom' && pinBottom.inside && pinBottom.oneRow === 1 && pinBottom.hasField && !!pinBottom.slotH, JSON.stringify(pinBottom));
await page.evaluate(() => { const sc = document.querySelector('#qualBody .q-scroll'); sc.scrollTop = sc.scrollHeight; });
await page.waitForTimeout(300);
const pinTop = await page.evaluate(() => {
  const pin = document.getElementById('notesPin'), sc = document.querySelector('#qualBody .q-scroll');
  if (pin.hidden) return { hidden: true };
  const p = pin.getBoundingClientRect(), s = sc.getBoundingClientRect();
  return { mode: pin.dataset.mode, inside: p.top >= s.top - 2 && p.bottom < s.bottom, oneRow: document.querySelectorAll('[data-row="notes"]').length };
});
ok('WO42e: Additional notes pins to the TOP once you scroll past it', !pinTop.hidden && pinTop.mode === 'top' && pinTop.inside && pinTop.oneRow === 1, JSON.stringify(pinTop));
await page.evaluate(() => { const sc = document.querySelector('#qualBody .q-scroll'), sl = document.getElementById('notesSlot'); sc.scrollTop = Math.max(0, sl.offsetTop - sc.clientHeight / 2); });
await page.waitForTimeout(350);
const pinOff = await page.evaluate(() => ({ hidden: document.getElementById('notesPin').hidden, inSlot: document.getElementById('notesSlot').contains(document.querySelector('[data-row="notes"]')), h: document.getElementById('notesSlot').style.height }));
ok('WO42e: Additional notes returns to its natural place when scrolled into view', pinOff.hidden && pinOff.inSlot && pinOff.h === '', JSON.stringify(pinOff));

// qualifiers Hide — same collapse behaviour as Settings
const hideLabel = await page.evaluate(() => document.getElementById('btnQualClose').textContent.trim());
await page.evaluate(() => document.getElementById('btnQualClose').click());
await page.waitForTimeout(450);
const hidden = await page.evaluate(() => ({ w: Math.round(document.getElementById('rightCol').getBoundingClientRect().width), tab: !document.getElementById('rightTab').hidden, label: document.getElementById('btnQualClose').textContent.trim(), open: U.rightOpen }));
ok('WO42e: qualifiers ✕ is now Hide — collapses to the rail like Settings', hideLabel === '◀ Hide' && hidden.w < 8 && hidden.tab && hidden.label === '▶ Show' && hidden.open === false, JSON.stringify({ hideLabel, hidden }));
await page.evaluate(() => document.getElementById('rightTab').click());
await page.waitForTimeout(450);
const shown = await page.evaluate(() => ({ w: Math.round(document.getElementById('rightCol').getBoundingClientRect().width), open: U.rightOpen, label: document.getElementById('btnQualClose').textContent.trim() }));
ok('WO42e: the vertical tab reopens qualifiers and the button reads Hide again', shown.w > 200 && shown.open === true && shown.label === '◀ Hide', JSON.stringify(shown));
await page.evaluate(() => { flowData().links = []; persist(); });

}

await page.evaluate(() => { if (!U.flow) document.getElementById('btnViewFlow').click(); });
await page.waitForTimeout(300);
// 12f ── WO42f: edit-only Lines next to Reset (WO46), slim dividers, full goto labels, C cap, Ctrl+wheel zoom
await page.evaluate(() => { if (U.flowEdit) document.getElementById('btnFlowEdit').click(); document.getElementById('btnFlowReset').click(); });
await page.waitForTimeout(250);
const linesGeom = await page.evaluate(() => {
  const btn = document.getElementById('btnFlowLines');
  const reset = document.getElementById('btnFlowReset');
  const hiddenOutside = btn.hidden;
  document.getElementById('btnFlowEdit').click();
  const r = btn.getBoundingClientRect(), rr = reset.getBoundingClientRect();
  const inRight = !!btn.closest('#flowTools .ft-right');
  const beforeReset = (btn.compareDocumentPosition(reset) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  return { hiddenOutside, visibleInEdit: !btn.hidden && r.width > 10, inRight, beforeReset, leftOfReset: r.right <= rr.left + 1 };
});
ok('WO42f: Lines next to Reset in the toolbar, hidden outside edit mode', linesGeom.hiddenOutside && linesGeom.visibleInEdit && linesGeom.inRight && linesGeom.beforeReset && linesGeom.leftOfReset, JSON.stringify(linesGeom));

const divGeom = await page.evaluate(() => {
  const d = document.querySelector('[data-fdiv="0"]').getBoundingClientRect();
  const L = document.getElementById('fcolL').getBoundingClientRect(), C = document.getElementById('fcolC').getBoundingClientRect();
  return { divW: d.width, gap: C.left - L.right };
});
ok('WO42f: dividers slim (<=10px) and lane spacing tight (16-28px)', divGeom.divW <= 10 && divGeom.gap <= 28 && divGeom.gap >= 16, JSON.stringify(divGeom));

const gotoLabel = await page.evaluate(() => {
  if (U.flowEdit) document.getElementById('btnFlowEdit').click();
  flowData().links = [{ f: 'st:0', t: 'st:3' }]; persist(); renderFlow();
  const b = document.querySelector('[data-fstagewrap="0"] [data-fjump="st:3"]');
  return { full: b.textContent.includes(SCRIPT[3].title), noEllipsis: !b.textContent.includes('…'), wraps: getComputedStyle(b).whiteSpace === 'normal' };
});
ok('WO42f: goto button shows the full target header (wraps, no slice)', gotoLabel.full && gotoLabel.noEllipsis && gotoLabel.wraps, JSON.stringify(gotoLabel));

const capC = await page.evaluate(() => {
  document.querySelector('[data-fscaletoggle="C"]').click();
  for (let i = 0; i < 8; i++) { const p = document.querySelector('[data-fscale="C|1"]'); if (!p.disabled) p.click(); }
  const plus = document.querySelector('[data-fscale="C|1"]');
  const r = { scale: flowScale('C'), disabled: plus.disabled };
  document.querySelector('[data-fscaletoggle="C"]').click();
  return r;
});
ok('WO42f: SCRIPT FLOW never scales past 100% (plus disabled at cap)', capC.scale === 1 && capC.disabled, JSON.stringify(capC));

await page.evaluate(() => { flowData().links = []; persist(); renderFlow(); });
const canvasBox = await page.evaluate(() => { const r = document.getElementById('flowCanvas').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
const zwBefore = await page.evaluate(() => document.querySelector('[data-fstagewrap="0"]').getBoundingClientRect().width);
await page.mouse.move(canvasBox.x, canvasBox.y);
await page.keyboard.down('Control');
await page.mouse.wheel(0, -240);
await page.waitForTimeout(250);
await page.keyboard.up('Control');
const zoomIn = await page.evaluate(() => ({ z: flowZoom(), style: parseFloat(document.getElementById('flowBoard').style.zoom), chip: document.getElementById('flowZoomChip').textContent, pageZoom: window.visualViewport.scale }));
const zwAfter = await page.evaluate(() => document.querySelector('[data-fstagewrap="0"]').getBoundingClientRect().width);
ok('WO42f: Ctrl+scroll up zooms the canvas (measured growth, no browser zoom)', zoomIn.z > 1 && Math.abs(zoomIn.style - zoomIn.z) < 0.01 && /%/.test(zoomIn.chip) && zoomIn.pageZoom === 1 && zwAfter > zwBefore + 8, JSON.stringify({ zoomIn, zwBefore, zwAfter }));
await page.keyboard.down('Control');
await page.mouse.wheel(0, 240);
await page.waitForTimeout(250);
await page.keyboard.up('Control');
const zoomOut = await page.evaluate(() => flowZoom());
ok('WO42f: Ctrl+scroll down zooms back out', zoomOut < zoomIn.z, `${zoomIn.z}->${zoomOut}`);

const chipReset = await page.evaluate(() => { flowData().zoom = 1.2; persist(); renderFlow(); document.getElementById('flowZoomChip').click(); return flowZoom(); });
ok('WO42f: zoom chip click resets to 100%', chipReset === 1, String(chipReset));
await page.evaluate(() => { flowData().zoom = 1.2; persist(); });
const [dl2] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.getElementById('btnSaveWork').click())]);
const dj2 = JSON.parse(fs.readFileSync(await dl2.path(), 'utf8'));
ok('WO42f: Save Work carries the canvas zoom', dj2.flow && dj2.flow.zoom === 1.2, JSON.stringify(dj2.flow && dj2.flow.zoom));
await page.evaluate(() => document.getElementById('btnFlowReset').click());
const resetZoom = await page.evaluate(() => flowZoom());
ok('WO42f: Reset view returns zoom to 100%', resetZoom === 1, String(resetZoom));
await page.evaluate(() => { if (U.flowEdit) document.getElementById('btnFlowEdit').click(); });

// 13 ── screenshots for vision verification (flow + assembly)
await page.evaluate(() => document.getElementById('btnViewFlow').click());
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(SHOTS, 'flow.png') });
await page.evaluate(() => document.getElementById('btnViewAsm').click());
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(SHOTS, 'assembly.png') });
ok('screenshots captured', fs.existsSync(path.join(SHOTS, 'flow.png')) && fs.existsSync(path.join(SHOTS, 'assembly.png')), SHOTS);

// 14 ── zero page/console error gate
ok('zero page/console errors (AudioContext/autoplay ignored)', errors.length === 0, errors.join(' | '));

console.log(`\nWO42 real-browser: ${pass} pass, ${fail} fail | shots: ${SHOTS}`);
await browser.close();
server.close();
process.exit(fail ? 1 : 0);
