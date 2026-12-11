/* WO46/WO46b real-browser acceptance: flow edit controls on host Chromium.
   Run: node tests-live/wo46-e2e.mjs [chrome-executable]
   Covers: goto-size stepper edit-only + measured enlargement + reset, size HOLDS after edit
   exit (measured on runtime goto buttons), REAL mouse hold-drag reorder (model + persistence),
   embossed expand chip computed style + real click-to-expand, content-font selector by COMPUTED
   STYLE + persistence + Save Work export, Lines measured left of Reset, zero page/console errors.
   Mocked logic: tests-wo46/flow46.test.mjs. Local static origin only; no provider/Cloudflare/mic claims. */
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.argv[2] || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 8096;
const SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'wo46-shots-'));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.pdf': 'application/pdf' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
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
page.on('console', m => { if (m.type() === 'error' && !/AudioContext|autoplay|Failed to load resource/i.test(m.text())) errors.push('console: ' + m.text()); });

const seed = () => page.evaluate(() => { store.set('introSeen', true); store.set('themePickDay', dayKey()); store.set('agentNameDay', dayKey()); store.set('sfxPickDay', dayKey()); });
await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'load' });
await seed();
await page.evaluate(() => document.getElementById('gSkip').click());
await page.waitForTimeout(1400);

// enter flow + edit, program two gotos on stage 0
await page.evaluate(() => {
  document.getElementById('btnViewFlow').click();
  document.getElementById('btnFlowEdit').click();
  const ids = OBJ.slice(0, 2).map(o => o.id);
  flowData().links = [{ f: 'st:0', t: ids[0] }, { f: 'st:0', t: ids[1] }];
  persist(); renderFlow();
});
await page.waitForTimeout(300);

// 1 ── stepper visible in edit, label 100%
const step0 = await page.evaluate(() => ({ hidden: document.getElementById('flowGotoScale').hidden, val: document.getElementById('fgsVal').textContent }));
ok('goto-size stepper visible in edit mode at 100%', step0.hidden === false && step0.val === '100%', JSON.stringify(step0));

// 2 ── ＋ enlarges the programmed goto buttons (measured rect; CSS zoom doesn't change computed fontSize)
const h0 = await page.evaluate(() => document.querySelector('[data-fstagewrap="0"] .fbub-f [data-funlink]').getBoundingClientRect().height);
await page.evaluate(() => { document.querySelector('[data-fgs="1"]').click(); document.querySelector('[data-fgs="1"]').click(); });
await page.waitForTimeout(250);
const step2 = await page.evaluate(() => ({ model: flowData().gotoScale, val: document.getElementById('fgsVal').textContent, h: document.querySelector('[data-fstagewrap="0"] .fbub-f [data-funlink]').getBoundingClientRect().height }));
ok('＋ grows goto buttons (model 1.2, label 120%, measured taller)', step2.model === 1.2 && step2.val === '120%' && step2.h > h0, JSON.stringify({ h0, step2 }));

// 3 ── ↺ resets to 100%
await page.evaluate(() => document.querySelector('[data-fgs="0"]').click());
await page.waitForTimeout(250);
const step3 = await page.evaluate(() => ({ model: flowData().gotoScale, val: document.getElementById('fgsVal').textContent, h: document.querySelector('[data-fstagewrap="0"] .fbub-f [data-funlink]').getBoundingClientRect().height }));
ok('↺ resets goto size to 100% (measured back to baseline)', step3.model === 1 && step3.val === '100%' && Math.abs(step3.h - h0) < 1.5, JSON.stringify({ h0, step3 }));

// 4 ── REAL mouse hold-drag reorders the two gotos within the bubble
const ids = await page.evaluate(() => OBJ.slice(0, 2).map(o => o.id));
const rects = await page.evaluate(() => {
  const us = [...document.querySelectorAll('[data-fstagewrap="0"] .fbub-f [data-funlink]')];
  return us.map(u => { const r = u.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, bottom: r.bottom }; });
});
await page.mouse.move(rects[0].x, rects[0].y);
await page.mouse.down();
await page.waitForTimeout(560); // > 420ms long-press arms the drag
await page.mouse.move(rects[1].x, rects[1].bottom + 6, { steps: 12 });
await page.waitForTimeout(120);
await page.mouse.up();
await page.waitForTimeout(300);
const reordered = await page.evaluate(() => flowData().links.filter(l => l.f === 'st:0').map(l => l.t));
ok('real hold-drag reorders the bubble gotos (first moved after second)', reordered[0] === ids[1] && reordered[1] === ids[0], JSON.stringify(reordered));
const persisted = await page.evaluate(() => { const p = PROFILES.find(x => x.id === P.id); return (p.flow.links || []).filter(l => l.f === 'st:0').map(l => l.t); });
ok('reordered goto order persists to the profile', persisted[0] === ids[1] && persisted[1] === ids[0], JSON.stringify(persisted));

// 5 ── Lines measured left of Reset in the right zone, edit-only
const linesGeo = await page.evaluate(() => {
  const l = document.getElementById('btnFlowLines').getBoundingClientRect();
  const r = document.getElementById('btnFlowReset').getBoundingClientRect();
  return { inRight: !!document.getElementById('btnFlowLines').closest('#flowTools .ft-right'), leftOfReset: l.right <= r.left + 1, visible: !document.getElementById('btnFlowLines').hidden };
});
ok('Lines sits left of Reset in the right toolbar zone (measured), visible in edit', linesGeo.inRight && linesGeo.leftOfReset && linesGeo.visible, JSON.stringify(linesGeo));

// 6 ── content font applies by COMPUTED STYLE to script + objection surfaces, persists, exports
await page.evaluate(() => { flowOpenRef('st:0'); renderFlow(); });
await page.waitForTimeout(200);
await page.evaluate(() => { const s = document.getElementById('fontSelFlow'); s.value = 'georgia'; s.dispatchEvent(new Event('change', { bubbles: true })); });
await page.waitForTimeout(200);
const fontApplied = await page.evaluate(() => ({
  model: SET.font,
  osay: getComputedStyle(document.querySelector('#flowBoard .osay')).fontFamily,
  sline: getComputedStyle(document.querySelector('.sline')).fontFamily
}));
ok('font choice updates the model', fontApplied.model === 'georgia', JSON.stringify(fontApplied));
ok('content font applied to objection + script surfaces (computed)', /Georgia/.test(fontApplied.osay) && /Georgia/.test(fontApplied.sline), JSON.stringify(fontApplied));
const exportFont = await page.evaluate(() => fullProfile().settings.font);
ok('font rides the Save Work settings export', exportFont === 'georgia', exportFont);

// reload -> font persists
await page.reload({ waitUntil: 'load' });
await seed();
await page.evaluate(() => document.getElementById('gSkip').click());
await page.waitForTimeout(1400);
const afterReload = await page.evaluate(() => ({ font: SET.font, sel: document.getElementById('fontSel').value, css: getComputedStyle(document.querySelector('.sline')).fontFamily }));
ok('font persists across reload (model + select + computed)', afterReload.font === 'georgia' && afterReload.sel === 'georgia' && /Georgia/.test(afterReload.css), JSON.stringify(afterReload));

// 7 ── goto size HOLDS after edit exit: baseline in view mode, enlarge in edit, exit, still enlarged
await page.evaluate(() => {
  document.getElementById('btnViewFlow').click();
  if (!flowData().links.some(l => l.f === 'st:0')) { const ids = OBJ.slice(0, 2).map(o => o.id); flowData().links = [{ f: 'st:0', t: ids[0] }, { f: 'st:0', t: ids[1] }]; persist(); }
  renderFlow();
});
await page.waitForTimeout(300);
const viewBase = await page.evaluate(() => document.querySelector('[data-fstagewrap="0"] .fbub-f [data-fjump]').getBoundingClientRect().height);
await page.evaluate(() => {
  document.getElementById('btnFlowEdit').click();
  for (let i = 0; i < 5; i++) document.querySelector('[data-fgs="1"]').click(); // -> 150%
});
await page.waitForTimeout(250);
await page.evaluate(() => document.getElementById('btnFlowEdit').click()); // ✓ Done
await page.waitForTimeout(300);
const holds = await page.evaluate(() => ({
  model: flowData().gotoScale,
  h: document.querySelector('[data-fstagewrap="0"] .fbub-f [data-fjump]').getBoundingClientRect().height,
  stepperHidden: document.getElementById('flowGotoScale').hidden,
  fontHidden: document.getElementById('fontSelFlow').hidden
}));
ok('goto size HOLDS after edit exit (runtime goto measured taller at 150%)', holds.model === 1.5 && holds.h > viewBase, JSON.stringify({ viewBase, holds }));
ok('stepper + flow font hidden outside edit mode', holds.stepperHidden && holds.fontHidden, JSON.stringify(holds));

// 8 ── embossed expand chip on a collapsed header: computed style + real click expands
const chipInfo = await page.evaluate(() => {
  const chip = document.querySelector('#flowBoard .fbub[data-fbubwrap]:not(.open) .fexp');
  if (!chip) return null;
  const cs = getComputedStyle(chip);
  const r = chip.getBoundingClientRect();
  const id = chip.closest('.fbub').dataset.fbubwrap;
  return { id, shadow: cs.boxShadow, pe: cs.pointerEvents, x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
ok('collapsed header carries an embossed chip (inset shadow, pointer-events none)', !!chipInfo && /inset/.test(chipInfo.shadow) && chipInfo.pe === 'none', JSON.stringify(chipInfo));
if (chipInfo) {
  await page.mouse.click(chipInfo.x, chipInfo.y);
  await page.waitForTimeout(300);
  const opened = await page.evaluate(id => { const b = document.querySelector(`[data-fbubwrap="${id}"]`); return b && b.classList.contains('open'); }, chipInfo.id);
  ok('real click on the chip area expands the bubble', opened === true, JSON.stringify({ id: chipInfo.id, opened }));
} else { ok('real click on the chip area expands the bubble', false, 'no chip found'); }

await page.screenshot({ path: path.join(SHOTS, 'wo46-flow.png') });
ok('zero page/console errors', errors.length === 0, errors.join(' | '));

console.log(`\nWO46 e2e: ${pass} pass, ${fail} fail`);
console.log('screenshots:', SHOTS);
await browser.close();
server.close();
process.exit(fail ? 1 : 0);
