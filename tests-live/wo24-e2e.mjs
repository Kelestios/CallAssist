/* WO24 REAL-browser end-to-end: real local server (API + libSQL file DB) + Chromium.
   The HighLevel destination is route-intercepted with a param-echo fixture here (the
   LIVE HighLevel flow was verified separately with synthetic data — see BOOKING_MAP.md).
   No appointment submission, no CRM writes, no real Pastebin publication.
   Run: node tests-live/wo24-e2e.mjs [chromium-executable] */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.argv[2] || '/opt/playwright-browsers/chromium-1209/chrome-linux64/chrome';
const dbFile = path.join(os.tmpdir(), 'wo24-e2e-' + Date.now() + '.db');
const TOKEN = 'e2etoken_0123456789abcdef';
let pass = 0, fail = 0; const fails = [];
const ok = (n, c) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; fails.push(n); console.log('FAIL ' + n); } };
const wait = ms => new Promise(r => setTimeout(r, ms));

const server = spawn('node', ['server/local.mjs'], { cwd: root, env: { ...process.env, PORT: '8000', LIBSQL_URL: 'file:' + dbFile, AGENT_TOKENS: 'e2e-agent:' + TOKEN }, stdio: 'ignore' });
await wait(1200);
const browser = await chromium.launch({ headless: true, executablePath: EXE, args: ['--no-sandbox'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  // param-echo fixture stands in for HighLevel in THIS test only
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
  await page.goto('http://localhost:8000/', { waitUntil: 'load' });
  await wait(500);
  await page.evaluate(() => { store.set('introSeen', true); store.set('themePickDay', dayKey()); store.set('agentNameDay', dayKey()); SET.alias='E2E'; saveSet(); document.getElementById('gSkip').click(); CAL.url='https://booking.example.com/widget/bookings/test-campaign'; saveCal(); });
  await wait(500);
  await page.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; activate('builtin'); });

  // agent token through the real Explore drawer input
  await page.evaluate(() => document.getElementById('btnExplore').click());
  await wait(400);
  ok('Explore opens; leaderboard empty-state honest', await page.evaluate(() => /No entries recorded|unavailable/i.test(document.getElementById('exStatus').textContent)));
  await page.evaluate(t => { const i = document.getElementById('exToken'); i.value = t; i.dispatchEvent(new Event('change', { bubbles: true })); }, TOKEN);
  await page.evaluate(() => document.querySelector('#exploreDrawer [data-close]').click());

  // synthetic qualifiers through real inputs
  await page.evaluate(() => {
    const set = (k, v) => { const el = document.getElementById('qf_' + k); if (el) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); } };
    set('name', "E2E O'Neil & Sons"); set('phone', '+15551234567'); set('bill', '286');
  });
  await page.evaluate(() => { S.lead.homeType = 'Single-family'; S.lead.shading = 'Yes'; S.lead.hasSolar = 'No'; S.lead.credit = '720'; saveLead(); renderQual(); });

  // Copy all through the real button (clipboard read via granted permission)
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8000' });
  await page.evaluate(() => document.getElementById('btnCopyQual').click());
  await wait(300);
  const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
  ok('Copy all clean output on real clipboard', clip.includes("Full Name: E2E O'Neil & Sons") && clip.includes('Average monthly bill: 286') && !/Verdict|Gates|Company:/.test(clip));

  // Book Calendar: preflight → confirm → real new tab with prefilled params
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(200);
  ok('preflight lists transfers and excludes sensitive by default', await page.evaluate(() => {
    const t = document.getElementById('bookList').textContent;
    return t.includes("E2E O'Neil & Sons") && /not transferred/.test(t);
  }));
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
  await wait(800);
  ok('handoff event recorded by the real server', await page.evaluate(() => WO24.handoff && WO24.handoff.status === 'recorded'));

  // reopen: no second credit
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  const p2 = ctx.waitForEvent('page', { timeout: 8000 });
  await page.evaluate(() => document.getElementById('bookGo').click());
  (await p2).close();
  await wait(500);
  const lb1 = await (await fetch('http://localhost:8000/api/leaderboard?campaign=agent1')).json();
  ok('reopen adds no credit (DB count stays 1)', lb1.total >= 1 && lb1.items[0].handoffs === 1);

  // Explore shows the indexed version; preview + load preserves qualifiers
  await page.evaluate(() => document.getElementById('btnExplore').click());
  await wait(600);
  ok('leaderboard row rendered with handoff count', await page.evaluate(() => document.getElementById('exList').textContent.includes('1 handoff')));
  await page.evaluate(() => document.querySelector('[data-expreview]').click());
  await wait(500);
  ok('preview renders content as text', await page.evaluate(() => document.getElementById('exPreview').textContent.includes('HOOK') || document.getElementById('exPreview').textContent.length > 50));
  await page.evaluate(() => { S.lead.name = 'KEEP AFTER LOAD'; document.getElementById('exLoad').click(); });
  await wait(300);
  await page.evaluate(() => document.getElementById('exLoadGo').click()); // WO32 checklist popout
  await wait(500);
  ok('Load script preserves qualifier answers', await page.evaluate(() => S.lead.name === 'KEEP AFTER LOAD' && !!S.loadedVersion));

  // F2: new lead session; previous credit intact
  await page.keyboard.press('F2');
  await wait(300);
  ok('F2 rotates lead session', await page.evaluate(() => WO24.handoff === null || WO24.handoff.leadSessionId !== S.leadSession));

  // mobile viewport: bottom bar + preflight usable
  const mob = await ctx.newPage();
  await mob.setViewportSize({ width: 390, height: 844 });
  await mob.goto('http://localhost:8000/', { waitUntil: 'load' });
  await wait(500);
  await mob.evaluate(() => { store.set('introSeen', true); store.set('themePickDay', dayKey()); store.set('agentNameDay', dayKey()); SET.alias='E2E'; saveSet(); const g = document.getElementById('gSkip'); if (g) g.click(); CAL.url='https://booking.example.com/widget/bookings/test-campaign'; saveCal(); });
  await wait(400);
  await mob.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; });
  const mobChecks = await mob.evaluate(() => {
    const b = document.getElementById('btnExplore').getBoundingClientRect();
    const bc = document.getElementById('btnBookCal');
    bc.click();
    const card = document.querySelector('.bookCard').getBoundingClientRect();
    const go = document.getElementById('bookGo').getBoundingClientRect();
    return { exploreVisible: b.width > 0 && b.top < innerHeight, cardFits: card.width <= innerWidth, goVisible: go.width > 0 };
  });
  ok('mobile: Explore button visible in bottom bar', mobChecks.exploreVisible);
  ok('mobile: preflight card fits viewport and confirm reachable', mobChecks.cardFits && mobChecks.goVisible);
  await mob.screenshot({ path: path.join(root, 'tests-live', 'wo24-mobile.png') });
  await page.screenshot({ path: path.join(root, 'tests-live', 'wo24-desk.png') });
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