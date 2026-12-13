/* WO49 real-browser acceptance: readability fonts actually load and render on host Chromium.
   Run: node tests-live/wo49-e2e.mjs [chrome-executable]
   Covers: 11-option selectors (edit-only flow one), embedded OpenDyslexic + Atkinson faces
   load via document.fonts (data: URLs, ZERO network requests for the embedded faces), computed-style application
   to script + objection surfaces, measured render-width change vs system Verdana, all four
   new choices, Save Work export, reload persistence, zero page/console errors.
   Mocked logic: tests-wo49/fonts49.test.mjs. Local static origin only; no provider/mic claims. */
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.argv[2] || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 8098;
const SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'wo49-shots-'));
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
const fontNet = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error' && !/AudioContext|autoplay|Failed to load resource/i.test(m.text())) errors.push('console: ' + m.text()); });
// WO49 scope: the embedded faces must not fetch anything. NOTE: main already loads the
// Bodoni Moda display face from Google Fonts (pre-existing, non-blocking) — out of scope here.
page.on('request', r => { if (/opendyslexic|atkinson|fontsource|jsdelivr/i.test(r.url())) fontNet.push(r.url()); });

const seed = () => page.evaluate(() => { store.set('introSeen', true); store.set('themePickDay', dayKey()); store.set('agentNameDay', dayKey()); store.set('sfxPickDay', dayKey()); });
await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'load' });
await seed();
await page.evaluate(() => document.getElementById('gSkip').click());
await page.waitForTimeout(1400);

// 1 — selectors: 11 options each; flow one hidden outside edit
const sel0 = await page.evaluate(() => ({
  a: document.getElementById('fontSel').options.length,
  f: document.getElementById('fontSelFlow').options.length,
  hidden: document.getElementById('fontSelFlow').hidden,
  hasOD: [...document.getElementById('fontSel').options].some(o => o.value === 'opendyslexic')
}));
ok('both selectors offer 11 fonts incl. OpenDyslexic; flow one edit-only', sel0.a === 11 && sel0.f === 11 && sel0.hidden && sel0.hasOD, JSON.stringify(sel0));

// 2 — enter flow edit, expand stage 0, baseline probe width with system Verdana
await page.evaluate(() => { document.getElementById('btnViewFlow').click(); document.getElementById('btnFlowEdit').click(); flowOpenRef('st:0'); renderFlow(); });
await page.waitForTimeout(300);
const probe = () => page.evaluate(() => {
  const s = document.createElement('span');
  s.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font-size:17px';
  s.textContent = 'Handgloves 123 — readability probe';
  document.body.appendChild(s);
  s.style.fontFamily = 'Verdana'; const wV = s.getBoundingClientRect().width;
  s.style.fontFamily = getComputedStyle(document.documentElement).getPropertyValue('--contentFont'); const wC = s.getBoundingClientRect().width;
  s.remove(); return { wV, wC };
});
const base = await probe();

// 3 — OpenDyslexic: face loads from data: URL, computed style applies, render width differs
await page.evaluate(() => { const s = document.getElementById('fontSelFlow'); s.value = 'opendyslexic'; s.dispatchEvent(new Event('change', { bubbles: true })); });
const odLoad = await page.evaluate(async () => { await document.fonts.load('16px "OpenDyslexic"'); return document.fonts.check('16px "OpenDyslexic"'); });
ok('OpenDyslexic face loads (document.fonts.check)', odLoad === true, String(odLoad));
await page.waitForTimeout(200);
const odApplied = await page.evaluate(() => ({
  model: SET.font,
  sline: getComputedStyle(document.querySelector('.sline')).fontFamily,
  osay: getComputedStyle(document.querySelector('#flowBoard .osay')).fontFamily
}));
ok('OpenDyslexic applied to script + objection surfaces (computed)', odApplied.model === 'opendyslexic' && /OpenDyslexic/.test(odApplied.sline) && /OpenDyslexic/.test(odApplied.osay), JSON.stringify(odApplied));
const odProbe = await probe();
ok('OpenDyslexic renders differently from Verdana (measured width)', Math.abs(odProbe.wC - odProbe.wV) > 2, JSON.stringify({ base, odProbe }));

// 4 — Atkinson Hyperlegible loads + applies
await page.evaluate(() => { const s = document.getElementById('fontSelFlow'); s.value = 'atkinson'; s.dispatchEvent(new Event('change', { bubbles: true })); });
const ahLoad = await page.evaluate(async () => { await document.fonts.load('16px "Atkinson Hyperlegible"'); return document.fonts.check('16px "Atkinson Hyperlegible"'); });
const ahCss = await page.evaluate(() => getComputedStyle(document.querySelector('.sline')).fontFamily);
ok('Atkinson Hyperlegible loads + applies (check + computed)', ahLoad === true && /Atkinson Hyperlegible/.test(ahCss), JSON.stringify({ ahLoad, ahCss }));

// 5 — system readability pair: Verdana + Comic Sans apply by computed style
await page.evaluate(() => { const s = document.getElementById('fontSelFlow'); s.value = 'verdana'; s.dispatchEvent(new Event('change', { bubbles: true })); });
const vCss = await page.evaluate(() => getComputedStyle(document.querySelector('.sline')).fontFamily);
ok('Verdana applies (computed)', /Verdana/.test(vCss), vCss);
await page.evaluate(() => { const s = document.getElementById('fontSelFlow'); s.value = 'comic'; s.dispatchEvent(new Event('change', { bubbles: true })); });
const cCss = await page.evaluate(() => getComputedStyle(document.querySelector('.sline')).fontFamily);
ok('Comic Sans applies (computed)', /Comic Sans/.test(cCss), cCss);

// 6 — export carries the choice
const exp = await page.evaluate(() => fullProfile().settings.font);
ok('font rides the Save Work settings export', exp === 'comic', exp);

// 7 — reload persistence with OpenDyslexic
await page.evaluate(() => { const s = document.getElementById('fontSelFlow'); s.value = 'opendyslexic'; s.dispatchEvent(new Event('change', { bubbles: true })); });
await page.reload({ waitUntil: 'load' });
await seed();
await page.evaluate(() => document.getElementById('gSkip').click());
await page.waitForTimeout(1400);
const re = await page.evaluate(async () => {
  await document.fonts.load('16px "OpenDyslexic"');
  return { font: SET.font, sel: document.getElementById('fontSel').value, css: getComputedStyle(document.querySelector('.sline')).fontFamily, check: document.fonts.check('16px "OpenDyslexic"') };
});
ok('OpenDyslexic persists across reload (model + select + computed + face)', re.font === 'opendyslexic' && re.sel === 'opendyslexic' && /OpenDyslexic/.test(re.css) && re.check, JSON.stringify(re));

// 8 — zero font network requests (everything is data:) + screenshot + error gate
ok('zero network requests for the WO49 faces (embedded data: only)', fontNet.length === 0, fontNet.join(','));
await page.evaluate(() => { document.getElementById('btnViewFlow').click(); flowOpenRef('st:0'); renderFlow(); });
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(SHOTS, 'wo49-opendyslexic-flow.png') });
ok('zero page/console errors', errors.length === 0, errors.join(' | '));

console.log(`\nWO49 e2e: ${pass} pass, ${fail} fail · shots: ${SHOTS}`);
await browser.close();
server.close();
process.exit(fail ? 1 : 0);
