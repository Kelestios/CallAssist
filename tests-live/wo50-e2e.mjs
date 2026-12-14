/* WO50/WO50b real-browser acceptance: all eleven textured themes actually paint on host Chromium.
   Run: node tests-live/wo50-e2e.mjs [chrome-executable]   (port 8099)
   Covers: 11-option select + daily picker; every theme applies (dataset + computed ink), its
   #bg .tex layer resolves to an inline-SVG background with opacity > 0 and the intended blend
   mode (legacy themes are now textured too); measured ink/surface contrast >= 4.5; Save Work
   carries settings.theme; reload persistence; Flow boots under a textured theme; zero errors.
   Mocked logic: tests-wo50/themes50.test.mjs. Local static origin only; no provider/mic claims. */
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.argv[2] || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 8099;
const SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'wo50-shots-'));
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
page.on('console', m => { if (m.type() === 'error' && !/AudioContext|autoplay|Failed to load resource|401/i.test(m.text())) errors.push('console: ' + m.text()); });

const seed = () => page.evaluate(() => { store.set('introSeen', true); store.set('themePickDay', dayKey()); store.set('agentNameDay', dayKey()); store.set('sfxPickDay', dayKey()); });
const boot = async () => { await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'load' }); await seed(); await page.evaluate(() => document.getElementById('gSkip').click()); await page.waitForTimeout(1400); };
await boot();

const EXPECT = {
  solar: { ink: 'rgb(32, 53, 31)', blend: 'multiply' },
  dark: { ink: 'rgb(232, 240, 230)', blend: 'screen' },
  fb: { ink: 'rgb(28, 30, 33)', blend: 'multiply' },
  red: { ink: 'rgb(58, 31, 26)', blend: 'multiply' },
  violet: { ink: 'rgb(46, 36, 64)', blend: 'multiply' },
  nord: { ink: 'rgb(236, 239, 244)', blend: 'screen' },
  espresso: { ink: 'rgb(241, 231, 218)', blend: 'screen' },
  blueprint: { ink: 'rgb(232, 241, 250)', blend: 'normal' },
  synthwave: { ink: 'rgb(242, 233, 255)', blend: 'screen' },
  sakura: { ink: 'rgb(61, 44, 53)', blend: 'multiply' },
  charcoal: { ink: 'rgb(237, 238, 240)', blend: 'screen' }
};
const ALL = Object.keys(EXPECT);
const pick = async (k) => { await page.evaluate((id) => { const s = document.getElementById('themeSelect2'); s.value = id; s.dispatchEvent(new Event('change', { bubbles: true })); }, k); await page.waitForTimeout(250); };
const probe = () => page.evaluate(() => {
  const tex = document.querySelector('#bg .tex');
  const cs = getComputedStyle(tex);
  const body = getComputedStyle(document.body);
  const surf = body.getPropertyValue('--surf').trim();
  const lum = (rgb) => { const m = rgb.match(/\d+/g).map(Number); const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
  const hex2rgb = h => { h = h.replace('#', ''); return `rgb(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)})`; };
  const li = lum(body.color), ls = lum(hex2rgb(surf));
  const contrast = (Math.max(li, ls) + 0.05) / (Math.min(li, ls) + 0.05);
  return { dataset: document.body.dataset.theme, model: SET.theme, ink: body.color, texImg: cs.backgroundImage, texOp: parseFloat(cs.opacity), blend: cs.mixBlendMode, contrast: Math.round(contrast * 100) / 100, pointer: getComputedStyle(document.getElementById('bg')).pointerEvents };
});

// 1 — selectors offer 11
const sel = await page.evaluate(() => ({ sel: document.getElementById('themeSelect2').options.length, pick: (showThemePick(), document.querySelectorAll('#tpList .tp-opt').length) }));
await page.evaluate(() => themePickDone());
ok('settings select + daily picker both offer 11 themes', sel.sel === 11 && sel.pick === 11, JSON.stringify(sel));

// 2..12 — every theme paints its texture + ink + blend, readable contrast
for (const k of ALL) {
  await pick(k);
  const p = await probe();
  const good = p.dataset === k && p.model === k && p.ink === EXPECT[k].ink &&
    p.texImg.includes('data:image/svg+xml') && p.texOp > 0 && p.blend === EXPECT[k].blend && p.contrast >= 4.5 && p.pointer === 'none';
  ok(`${k}: texture paints (SVG bg, opacity ${p.texOp}, ${p.blend}), ink ${p.ink}, contrast ${p.contrast}`, good, JSON.stringify(p));
  await page.screenshot({ path: path.join(SHOTS, `${k}.png`) });
}

// 13 — Save Work carries the theme
await pick('blueprint');
const exp = await page.evaluate(() => fullProfile().settings.theme);
ok('Save Work export carries settings.theme = blueprint', exp === 'blueprint', exp);

// 14 — reload persistence
await pick('synthwave');
await boot();
const after = await page.evaluate(() => ({ model: SET.theme, dataset: document.body.dataset.theme }));
ok('theme persists across reload (synthwave)', after.model === 'synthwave' && after.dataset === 'synthwave', JSON.stringify(after));

// 15 — texture layer never intercepts clicks; flow view boots clean under a textured theme
await pick('charcoal');
const flow = await page.evaluate(() => { document.getElementById('btnViewFlow').click(); return { flow: U.flow, board: !!document.getElementById('flowBoard'), texPointer: getComputedStyle(document.querySelector('#bg .tex')).pointerEvents }; });
ok('Flow view boots under Charcoal; texture is click-through', flow.flow === true && flow.board === true && flow.texPointer === 'none', JSON.stringify(flow));
await page.screenshot({ path: path.join(SHOTS, 'charcoal-flow.png') });

// 16 — zero page/console errors
ok('zero page/console errors', errors.length === 0, errors.join(' | '));

console.log(`\nWO50 e2e: ${pass} pass, ${fail} fail`);
console.log('SHOTS:', SHOTS);
await browser.close();
server.close();
process.exit(fail ? 1 : 0);
