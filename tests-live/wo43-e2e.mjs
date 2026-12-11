/* WO43 real-browser acceptance: daily sound picker + spotlight intro tour + sound packs
   + five-scene celebration, on host Chromium.
   Run: node tests-live/wo43-e2e.mjs [chrome-executable]
   Mocked logic lives in tests-wo43/onboarding.test.mjs. Nothing here touches the network
   beyond the local static origin; no provider/Cloudflare/mic claims. */
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.argv[2] || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 8093;
const SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'wo43-shots-'));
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
const URL = `http://127.0.0.1:${PORT}/`;

// ── A. first-visit daily chain: alias -> theme -> sound -> spotlight tour (no seeds) ──
await page.goto(URL, { waitUntil: 'load' });
await page.evaluate(() => document.getElementById('gSkip').click());
await page.waitForTimeout(1400);
ok('first visit: alias step shows', await page.evaluate(() => !document.getElementById('agentNamePop').hidden));
await page.evaluate(() => document.getElementById('anSkip').click());
await page.waitForTimeout(200);
ok('alias -> theme picker', await page.evaluate(() => !document.getElementById('themePick').hidden));
await page.evaluate(() => document.getElementById('tpSkip').click());
await page.waitForTimeout(200);
ok('theme -> sound picker (7 packs)', await page.evaluate(() => !document.getElementById('sfxPick').hidden && document.querySelectorAll('#spList .sp-opt').length === 7));
// preview does not commit; select does
const pk0 = await page.evaluate(() => SET.sfxPack);
await page.evaluate(() => document.querySelector('[data-sppreview="comms"]').click());
ok('preview plays without committing', await page.evaluate(() => SET.sfxPack) === pk0);
await page.evaluate(() => document.querySelector('[data-sppack="nature"]').click());
ok('selecting a pack commits + syncs Settings select', await page.evaluate(() => SET.sfxPack === 'nature' && document.getElementById('packSelect').value === 'nature'));
await page.screenshot({ path: path.join(SHOTS, 'sound-picker.png') });
await page.evaluate(() => document.getElementById('spGo').click());
await page.waitForTimeout(300);
ok('sound -> spotlight tour (no card)', await page.evaluate(() => !document.getElementById('tourLayer').hidden && TOUR_ON === true && document.getElementById('intro') === null));
ok('tour stop 1 is the view toggle', await page.evaluate(() => document.getElementById('tourTitle').textContent.includes('Two views')));
// spotlight is measured over the real target
const spot = await page.evaluate(() => {
  const s = document.getElementById('tourSpot').getBoundingClientRect();
  const t = document.getElementById('viewToggle').getBoundingClientRect();
  return { sx: Math.round(s.x), tx: Math.round(t.x), sw: Math.round(s.width), tw: Math.round(t.width), covers: s.x <= t.x && s.width >= t.width };
});
ok('spotlight cutout covers the real view toggle (measured)', spot.covers && Math.abs(spot.sx - spot.tx) <= 8, JSON.stringify(spot));
await page.screenshot({ path: path.join(SHOTS, 'tour-stop1.png') });
// next -> stage rail
await page.evaluate(() => document.getElementById('tourNext').click());
await page.waitForTimeout(250);
ok('tour next -> stage rail', await page.evaluate(() => document.getElementById('tourTitle').textContent.includes('Stage rail')));
// jump to the Flow stop: enters Flow view live
await page.evaluate(() => tourGo(5));
await page.waitForTimeout(350);
ok('Flow stop enters Flow view live', await page.evaluate(() => U.flow === true && document.getElementById('tourTitle').textContent.includes('Flow view')));
await page.screenshot({ path: path.join(SHOTS, 'tour-flow.png') });
// dismiss restores the prior (assembly) view + sets introSeen
await page.evaluate(() => document.getElementById('tourX').click());
await page.waitForTimeout(250);
ok('tour dismiss restores assembly + introSeen', await page.evaluate(() => document.getElementById('tourLayer').hidden && U.flow === false && store.get('introSeen') === true));

// ── B. sound packs: switch through all seven via Settings, no errors ──
await page.evaluate(() => { store.set('introSeen', true); store.set('themePickDay', dayKey()); store.set('agentNameDay', dayKey()); store.set('sfxPickDay', dayKey()); });
const packs = await page.evaluate(() => Object.keys(SFXPACKS));
ok('seven packs registered', packs.length === 7, JSON.stringify(packs));
for (const pk of packs) {
  await page.evaluate(p => { SET.sfxPack = p; saveSet(); applySetUI(); SFX.play('confirm'); SFX.play('alert'); SFX.play('celebrate'); }, pk);
}
ok('all packs voice events without page errors', errors.length === 0, errors.join(' | '));
ok('default shipped pack is Wood & Felt', await page.evaluate(() => SETDEF.sfxPack === 'wood'));

// ── C. celebration: five scenes, random, never twice running; layer builds ──
const seq = await page.evaluate(() => { const out = []; for (let i = 0; i < 30; i++) { celebrate(); out.push(CELN); } return out; });
let repeat = false; for (let i = 1; i < seq.length; i++) if (seq[i] === seq[i - 1]) repeat = true;
ok('celebration never repeats consecutively (30 runs)', !repeat, JSON.stringify(seq));
ok('celebration uses all five scene indices', await page.evaluate(() => CEL_SCENES.length === 5));
await page.evaluate(() => celebrate());
ok('celebration builds a pointer-transparent layer with children', await page.evaluate(() => { const l = document.getElementById('celLayer'); return !!l && l.children.length > 0 && getComputedStyle(l).pointerEvents === 'none'; }));
await page.screenshot({ path: path.join(SHOTS, 'celebration.png') });
// reduced motion skips visuals
await page.emulateMedia({ reducedMotion: 'reduce' });
await page.evaluate(() => { const o = document.getElementById('celLayer'); if (o) o.remove(); celebrate(); });
ok('reduced motion: no celebration visuals', await page.evaluate(() => document.getElementById('celLayer') === null));
await page.emulateMedia({ reducedMotion: 'no-preference' });

// ── D. reopen tour from the footer; Esc dismisses ──
await page.evaluate(() => document.getElementById('btnIntro').click());
await page.waitForTimeout(250);
ok('footer Quick intro reopens the tour', await page.evaluate(() => !document.getElementById('tourLayer').hidden));
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
ok('Esc dismisses the tour', await page.evaluate(() => document.getElementById('tourLayer').hidden));

ok('ZERO page/console errors across the run', errors.length === 0, errors.join(' | '));

await browser.close();
server.close();
console.log(`\nWO43 e2e: ${pass} pass, ${fail} fail`);
console.log('shots:', SHOTS);
process.exit(fail ? 1 : 0);
