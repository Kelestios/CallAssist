/* WO32 REAL-browser end-to-end: real local server (worker-api.js over a D1-emulated libSQL
   file DB) + Chromium. HighLevel route-intercepted with a param-echo fixture (no submission,
   no CRM writes). Verifies the consented record → explore → selective-load → share loop.
   Run: node tests-live/wo32-e2e.mjs [chromium-executable] */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.argv[2] || '/opt/playwright-browsers/chromium-1209/chrome-linux64/chrome';
const dbFile = path.join(os.tmpdir(), 'wo32-e2e-' + Date.now() + '.db');
const TOKEN = 'e2etoken_0123456789abcdef';
let pass = 0, fail = 0; const fails = [];
const ok = (n, c) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; fails.push(n); console.log('FAIL ' + n); } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const api = async p => (await fetch('http://localhost:8000' + p)).json();

const server = spawn('node', ['server/local.mjs'], { cwd: root, env: { ...process.env, PORT: '8000', LIBSQL_URL: 'file:' + dbFile, AGENT_TOKENS: 'e2e-agent:' + TOKEN }, stdio: 'ignore' });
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
  await page.goto('http://localhost:8000/', { waitUntil: 'load' });
  await wait(500);
  await page.evaluate(() => { store.set('introSeen', true); store.set('themePickDay', dayKey()); store.set('agentNameDay', dayKey()); SET.alias='E2E'; saveSet(); document.getElementById('gSkip').click(); CAL.url = 'https://booking.example.com/widget/bookings/test-campaign'; saveCal(); });
  await wait(1400);
  await page.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; activate('builtin'); SET.agent = 'E2E Agent'; SET.alias = 'E2E'; saveSet(); MIND[0].t = 'SHARED TILE'; saveMind(); renderMind(); });

  // token through the real Explore input
  await page.evaluate(() => document.getElementById('btnExplore').click());
  await wait(400);
  ok('Explore opens; empty-state honest', await page.evaluate(() => /No entries recorded|unavailable/i.test(document.getElementById('exStatus').textContent)));
  await page.evaluate(t => { const i = document.getElementById('exToken'); i.value = t; i.dispatchEvent(new Event('change', { bubbles: true })); }, TOKEN);
  await page.evaluate(() => document.querySelector('#exploreDrawer [data-close]').click());

  // Book with full consent → real new tab → handoff recorded WITH content
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(200);
  ok('consent prechecked + items collapsed', await page.evaluate(() => document.getElementById('bookRecord').checked && document.getElementById('bookRecItems').hidden));
  await page.evaluate(() => document.getElementById('bookRecToggle').click());
  ok('consent items expand', await page.evaluate(() => !document.getElementById('bookRecItems').hidden));
  const newPageP = ctx.waitForEvent('page', { timeout: 8000 });
  await page.evaluate(() => document.getElementById('bookGo').click());
  const booking = await newPageP; await booking.waitForLoadState('domcontentloaded').catch(() => {}); await booking.close();
  await wait(900);
  ok('handoff recorded with a version', await page.evaluate(() => WO24.handoff && WO24.handoff.status === 'recorded' && !!WO24.handoff.versionId));
  const vid = await page.evaluate(() => WO24.handoff.versionId);
  const sc = await api('/api/script?id=' + vid);
  ok('server stored consented mind + agent name (no customer data)', sc.content.mind && sc.content.mind[0].t === 'SHARED TILE' && sc.agentName === 'E2E' && !JSON.stringify(sc).includes('Real Customer'));

  // Explore lists it; preview shows mind + attribution
  await page.evaluate(() => document.getElementById('btnExplore').click());
  await wait(600);
  ok('leaderboard row shows handoff + mind + agent', await page.evaluate(() => { const t = document.getElementById('exList').textContent; return t.includes('1 handoff') && t.includes('mind') && t.includes('E2E'); }));
  await page.evaluate(() => document.querySelector('[data-expreview]').click());
  await wait(500);
  ok('preview renders mind + Shared by', await page.evaluate(() => { const t = document.getElementById('exPreview').textContent; return t.includes('PROSPECT MIND / STAGE') && t.includes('Shared by E2E'); }));

  // Share (publish) → shared badge in D1
  await page.evaluate(() => document.querySelector('[data-expublish]').click());
  await wait(600);
  const lb = await api('/api/leaderboard?campaign=agent1');
  ok('publish marks version shared', lb.items.find(i => i.versionId === vid).publication === 'shared');

  // Selective load: mind-only over a locally-edited MIND, then Undo
  await page.evaluate(() => { MIND[0].t = 'LOCAL EDIT'; saveMind(); renderMind(); document.getElementById('exLoad').click(); });
  await wait(300);
  await page.evaluate(() => { document.getElementById('exLoadScript').checked = false; document.getElementById('exLoadObj').checked = false; document.getElementById('exLoadGo').click(); });
  await wait(400);
  ok('mind-only load applies shared tiles', await page.evaluate(() => MIND[0].t === 'SHARED TILE'));
  await page.evaluate(() => { const b = [...document.querySelectorAll('#toasts button')].find(x => /undo/i.test(x.textContent)); if (b) b.click(); });
  await wait(300);
  ok('mind Undo restores local tiles', await page.evaluate(() => MIND[0].t === 'LOCAL EDIT'));
  await page.evaluate(() => document.querySelector('#exploreDrawer [data-close]').click());

  // Master unchecked → opaque credit, no content, no new version
  await page.keyboard.press('F2'); await wait(300);
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(200);
  await page.evaluate(() => { document.getElementById('bookRecord').checked = false; });
  const np2 = ctx.waitForEvent('page', { timeout: 8000 });
  await page.evaluate(() => document.getElementById('bookGo').click());
  const b2 = await np2; await b2.waitForLoadState('domcontentloaded').catch(() => {}); await b2.close();
  await wait(900);
  ok('master unchecked → opaque credit (versionId null)', await page.evaluate(() => WO24.handoff && WO24.handoff.status === 'recorded' && WO24.handoff.versionId === null));
  const lb2 = await api('/api/leaderboard?campaign=agent1');
  ok('campaign handoffs counted; no extra version', lb2.campaignHandoffs === 2 && lb2.total === 1);

  // Terms popup
  await page.evaluate(() => document.getElementById('btnTerms').click());
  await wait(200);
  ok('Terms popup opens with the four items', await page.evaluate(() => !document.getElementById('termsPop').hidden && /Assembly script/.test(document.getElementById('termsPop').textContent)));
  await page.keyboard.press('Escape'); await wait(200);
  ok('Terms Esc closes', await page.evaluate(() => document.getElementById('termsPop').hidden));

  // §3 regression
  ok('Agent1 deck intact', await page.evaluate(() => SCRIPT.length === 9 && OBJ.length === 50));
  await page.keyboard.press('F2'); await wait(300);
  ok('F2 keeps pins', await page.evaluate(() => S.pins.length === 5));
  ok('export keys incl mind', await page.evaluate(() => Object.keys(fullProfile()).length === 22 && Object.keys(fullProfile()).includes('mind')));
  ok('zero page/console errors', errors.length === 0);
  if (errors.length) console.log(errors.join('\n'));
} finally {
  await browser.close();
  server.kill();
  try { fs.unlinkSync(dbFile); } catch {}
}
console.log(`\n${pass} passed, ${fail} failed`);
if (fails.length) console.log('FAILURES: ' + fails.join(' | '));
process.exit(fail ? 1 : 0);