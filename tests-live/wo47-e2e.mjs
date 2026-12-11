/* WO47 real-browser acceptance: paste-to-connect calendar links on host Chromium.
   Run: node tests-live/wo47-e2e.mjs [chrome-executable]
   Covers: a permanent LeadConnector link pasted into the calendar field connects LIVE with no
   resolver (real read-only free-slots scrape of the campaign's availability — NO booking is made),
   the ID is extracted client-side, rides Save Work, persists across reload; a second permanent
   link swaps the ID; a branded slug link stays link-only with permanent-link guidance; a bare ID
   is accepted; zero page/console errors. Mocked logic: tests-wo47/callink.test.mjs.
   Read-only provider GET only; no booking writes, no Cloudflare/mic claims. */
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.argv[2] || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 8097;
const SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'wo47-shots-'));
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

const SOUTH_ID = 'K2mE8hRFPNJjTAvS0JPy';
const NORTH_ID = 'HsnCG1cFP5kgDX57I5tC';
const SOUTH_PERM = 'https://api.leadconnectorhq.com/widget/booking/' + SOUTH_ID;
const NORTH_PERM = 'https://api.leadconnectorhq.com/widget/booking/' + NORTH_ID;
const SOUTH_SLUG = 'https://api.leadconnectorhq.com/widget/bookings/southvelvetpath';

const browser = await chromium.launch({ headless: true, executablePath: EXE, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error' && !/AudioContext|autoplay|Failed to load resource|score\/me|401/i.test(m.text())) errors.push('console: ' + m.text()); });

const seed = () => page.evaluate(() => { store.set('introSeen', true); store.set('themePickDay', dayKey()); store.set('agentNameDay', dayKey()); store.set('sfxPickDay', dayKey()); });
await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'load' });
await seed();
await page.evaluate(() => document.getElementById('gSkip').click());
await page.waitForTimeout(1400);

// open the calendar panel and paste the SOUTH permanent link with real input, then Save
await page.evaluate(() => { calPanelSet(true); });
await page.waitForTimeout(200);
await page.fill('#calUrlIn', SOUTH_PERM);
await page.evaluate(() => document.getElementById('calSaveBtn').click());
await page.waitForTimeout(300);

// 1 ── the ID is extracted client-side from the permanent URL (no resolver)
const id1 = await page.evaluate(() => ({ ghlId: CAL.ghlId, url: CAL.url, slug: ghlSlug(CAL.url) }));
ok('permanent link sets the Calendar ID client-side', id1.ghlId === SOUTH_ID && id1.url === SOUTH_PERM && id1.slug === '', JSON.stringify(id1));

// 2 ── REAL read-only free-slots scrape connects live availability (no booking made)
let live = null;
for (let i = 0; i < 40; i++) { live = await page.evaluate(() => ({ state: CALST.state, days: Object.keys(CALST.days).length, msg: CALST.msg })); if (live.state === 'live' || live.state === 'empty' || live.state === 'error') break; await page.waitForTimeout(300); }
ok('live availability scraped read-only from the campaign calendar', live.state === 'live' && live.days > 0, JSON.stringify(live));
const savedLine = await page.evaluate(() => calSavedLine());
ok('saved line reports live availability connected', /live availability connected/i.test(savedLine), savedLine);
await page.screenshot({ path: path.join(SHOTS, 'wo47-live.png') });

// 3 ── Save Work carries the calendar ID + permanent URL
const [dl] = await Promise.all([
  page.waitForEvent('download'),
  page.evaluate(() => document.getElementById('btnSaveWork').click()),
]);
const sj = path.join(SHOTS, 'save.json');
await dl.saveAs(sj);
const saved = JSON.parse(fs.readFileSync(sj, 'utf8'));
ok('Save Work export carries calendar.ghlId + permanent url', saved.calendar && saved.calendar.ghlId === SOUTH_ID && saved.calendar.url === SOUTH_PERM, JSON.stringify(saved.calendar));

// 4 ── reload: the permanent link + ID persist and reconnect
await page.reload({ waitUntil: 'load' });
await seed();
await page.evaluate(() => document.getElementById('gSkip').click());
await page.waitForTimeout(1400);
const afterReload = await page.evaluate(() => ({ ghlId: CAL.ghlId, url: CAL.url }));
ok('permanent link + ID persist across reload', afterReload.ghlId === SOUTH_ID && afterReload.url === SOUTH_PERM, JSON.stringify(afterReload));

// 5 ── a second permanent link swaps to its own ID
await page.evaluate(() => { calPanelSet(true); });
await page.waitForTimeout(200);
await page.fill('#calUrlIn', NORTH_PERM);
await page.evaluate(() => document.getElementById('calSaveBtn').click());
await page.waitForTimeout(300);
const id2 = await page.evaluate(() => CAL.ghlId);
ok('switching permanent links swaps to the new ID', id2 === NORTH_ID, id2);

// 6 ── a branded slug link stays link-only and teaches the permanent link (no live, no invented ID)
await page.evaluate(() => { calPanelSet(true); });
await page.waitForTimeout(200);
await page.fill('#calUrlIn', SOUTH_SLUG);
await page.evaluate(() => document.getElementById('calSaveBtn').click());
await page.waitForTimeout(1200);
const slugState = await page.evaluate(() => ({ ghlId: ghlId(), msg: (($('#calChk') || {}).textContent || '') + ' ' + calSavedLine() }));
ok('branded slug stays link-only with permanent-link guidance', slugState.ghlId === '' && /permanent/i.test(slugState.msg) && /widget\/booking/.test(slugState.msg), JSON.stringify(slugState));

// 7 ── a bare Calendar ID pasted into the link field is accepted
await page.evaluate(() => { calPanelSet(true); });
await page.waitForTimeout(200);
await page.fill('#calUrlIn', SOUTH_ID);
await page.evaluate(() => document.getElementById('calSaveBtn').click());
await page.waitForTimeout(300);
const bare = await page.evaluate(() => ({ ghlId: CAL.ghlId, url: CAL.url }));
ok('bare Calendar ID accepted into the link field', bare.ghlId === SOUTH_ID, JSON.stringify(bare));

// 8 ── zero page/console errors
ok('zero page/console errors', errors.length === 0, errors.join(' | '));

console.log(`\nWO47 e2e: ${pass} pass, ${fail} fail`);
console.log('screenshots:', SHOTS);
await browser.close();
server.close();
process.exit(fail ? 1 : 0);
