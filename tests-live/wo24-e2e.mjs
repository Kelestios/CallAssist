/* WO24/WO37 REAL-browser end-to-end: the PRESERVED booking surface — real local server
   (API + libSQL file DB) + Chromium. HighLevel route-intercepted with a param-echo fixture
   (the LIVE HighLevel flow was verified separately with synthetic data — see BOOKING_MAP.md).
   No appointment submission, no CRM writes. The legacy Explore/token/handoff checks are
   retired with the directory; scoreboard counting lives in wo37-e2e.mjs.
   Run: node tests-live/wo24-e2e.mjs [chromium-executable] */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.argv[2] || '/opt/playwright-browsers/chromium-1209/chrome-linux64/chrome';
const dbFile = path.join(os.tmpdir(), 'wo24-e2e-' + Date.now() + '.db');
let pass = 0, fail = 0; const fails = [];
const ok = (n, c) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; fails.push(n); console.log('FAIL ' + n); } };
const wait = ms => new Promise(r => setTimeout(r, ms));

const server = spawn('node', ['server/local.mjs'], { cwd: root, env: { ...process.env, PORT: '8024', LIBSQL_URL: pathToFileURL(dbFile).href }, stdio: 'ignore' });
await wait(1200);
const browser = await chromium.launch({ headless: true, executablePath: EXE, args: ['--no-sandbox'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await ctx.route('https://api.leadconnectorhq.com/**', r => {
    const u = new URL(r.request().url());
    const rows = [...u.searchParams.entries()].map(([k, v]) => `<div data-k="${k}">${k} = ${v}</div>`).join('');
    return r.fulfill({ contentType: 'text/html', body: `<html><body><h1>BOOKING FIXTURE (no submission)</h1>${rows}</body></html>` });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext|autoplay|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  await page.goto('http://localhost:8024/', { waitUntil: 'load' });
  await wait(500);
  await page.evaluate(() => { store.set('introSeen', true); store.set('themePickDay', dayKey()); store.set('agentNameDay', dayKey());store.set('sfxPickDay',dayKey()); document.getElementById('gSkip').click(); CAL.url='https://booking.example.com/widget/bookings/test-campaign'; saveCal(); });
  await wait(1400);
  await page.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; activate('builtin'); });

  // scoreboard opens publicly with an honest empty state (no auth needed to read)
  await page.evaluate(() => document.getElementById('btnScore').click());
  await wait(500);
  ok('scoreboard opens; empty state honest', await page.evaluate(() => /No opens recorded yet/i.test(document.getElementById('sbStatus').textContent)));
  await page.evaluate(() => document.querySelector('#scoreDrawer [data-close]').click());

  // synthetic qualifiers through real inputs
  await page.evaluate(() => {
    const set = (k, v) => { const el = document.getElementById('qf_' + k); if (el) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); } };
    set('name', "E2E O'Neil & Sons"); set('phone', '+15551234567'); set('bill', '286');
  });
  await page.evaluate(() => { S.lead.homeType = 'Single-family'; S.lead.shading = 'Yes'; S.lead.hasSolar = 'No'; S.lead.credit = '720'; saveLead(); renderQual(); });

  // Copy all through the real button (clipboard read via granted permission)
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8024' });
  await page.evaluate(() => document.getElementById('btnCopyQual').click());
  await wait(300);
  const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
  ok('Copy all clean output on real clipboard', clip.includes("Full Name: E2E O'Neil & Sons") && clip.includes('Average monthly bill: 286') && !/Verdict|Gates|Company:/.test(clip));

  // Book Calendar: preflight → confirm → real new tab with prefilled params
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(250);
  ok('preflight lists transfers and excludes sensitive by default', await page.evaluate(() => {
    const t = document.getElementById('bookList').textContent;
    return t.includes("E2E O'Neil & Sons") && /not transferred/.test(t);
  }));
  ok('privacy explanation next to the booking action', await page.evaluate(() => /not.*booked appointment/i.test(document.getElementById('bookScorePrivacy').textContent)));
  const newPageP = ctx.waitForEvent('page', { timeout: 8000 });
  await page.evaluate(() => document.getElementById('bookGo').click());
  const booking = await newPageP;
  await booking.waitForLoadState('domcontentloaded').catch(() => {});
  await wait(400);
  ok('booking tab opened with verified query keys', await booking.evaluate(() =>
    document.querySelector('[data-k="full_name"]')?.textContent.includes("E2E O'Neil & Sons") &&
    document.querySelector('[data-k="home_type"]')?.textContent.includes('Single Family Home') &&
    !document.querySelector('[data-k="credit_score:"]')));
  await booking.close();
  await wait(600);
  // signed out: the calendar opened but NO point was recorded
  ok('signed-out open: calendar opened, no point recorded', await page.evaluate(() => SB.last && SB.last.status === 'signed-out'));
  const evCount = await (await fetch('http://localhost:8024/api/score/board?scope=all')).json();
  ok('public board still empty after signed-out open', evCount.total === 0);

  // F2 keeps the desk working (pins survive)
  await page.keyboard.press('F2');
  await wait(300);
  ok('F2 keeps pins', await page.evaluate(() => S.pins.length === 5));

  // mobile viewport: bottom bar + preflight usable
  const mob = await ctx.newPage();
  await mob.setViewportSize({ width: 390, height: 844 });
  await mob.goto('http://localhost:8024/', { waitUntil: 'load' });
  await wait(500);
  await mob.evaluate(() => { store.set('introSeen', true); store.set('themePickDay', dayKey()); store.set('agentNameDay', dayKey());store.set('sfxPickDay',dayKey()); const g = document.getElementById('gSkip'); if (g) g.click(); CAL.url='https://booking.example.com/widget/bookings/test-campaign'; saveCal(); });
  await wait(1400);
  await mob.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; });
  const mobChecks = await mob.evaluate(() => {
    const b = document.getElementById('btnScore').getBoundingClientRect();
    const bc = document.getElementById('btnBookCal');
    bc.click();
    const card = document.querySelector('.bookCard').getBoundingClientRect();
    const go = document.getElementById('bookGo').getBoundingClientRect();
    return { scoreVisible: b.width > 0 && b.top < innerHeight, cardFits: card.width <= innerWidth, goVisible: go.width > 0 };
  });
  ok('mobile: Scoreboard button visible in bottom bar', mobChecks.scoreVisible);
  ok('mobile: preflight card fits viewport and confirm reachable', mobChecks.cardFits && mobChecks.goVisible);
  ok('zero page/console errors', errors.length === 0);
  if (errors.length) console.log(errors.join('\n'));
} finally {
  await browser.close();
  server.kill();
  try { fs.unlinkSync(dbFile); } catch {}
}
console.log(`\n${pass} passed, ${fail} failed`);
if (fails.length) console.log('FAILED: ' + fails.join(' | '));
process.exit(fail ? 1 : 0);