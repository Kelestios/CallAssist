/* WO37 REAL-browser acceptance: the calendar-opens scoreboard. Local D1-emulated server
   + Chromium; HighLevel route-intercepted fixture (no submission, no CRM writes, synthetic
   data only). Verifies: claim + one-time code, recovery on a SECOND browser retains the
   score, cookie persistence, signed-out opens award nothing, deliberate opens increment
   once (double-click/cancel/missing-link/blocked/retry edges), weekly + all-time boards,
   mobile + keyboard UX, scoring failure never blocks the calendar, strict field audits
   (traffic + D1), retired legacy endpoints. Run: node tests-live/wo37-e2e.mjs [chrome] */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createClient } from '@libsql/client';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.argv[2] || '/opt/playwright-browsers/chromium-1209/chrome-linux64/chrome';
const dbFile = path.join(os.tmpdir(), 'wo37-e2e-' + Date.now() + '.db');
let pass = 0, fail = 0; const fails = [];
const ok = (n, c) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; fails.push(n); console.log('FAIL ' + n); } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const api = async p => (await fetch('http://localhost:8037' + p)).json();
const db = createClient({ url: pathToFileURL(dbFile).href });
const db1 = async (sql, ...args) => (await db.execute({ sql, args })).rows[0] || null;

const server = spawn('node', ['server/local.mjs'], { cwd: root, env: { ...process.env, PORT: '8037', LIBSQL_URL: pathToFileURL(dbFile).href }, stdio: 'ignore' });
await wait(1200);
const browser = await chromium.launch({ headless: true, executablePath: EXE, args: ['--no-sandbox'] });
const FIXTURE = '<html><body><h1>BOOKING FIXTURE (no submission)</h1></body></html>';
const seed = () => { store.set('introSeen', true); store.set('themePickDay', dayKey()); store.set('agentNameDay', dayKey());store.set('sfxPickDay',dayKey()); CAL.url = 'https://booking.example.com/widget/bookings/test-campaign'; saveCal(); };
async function newDevice(ctx) {
  await ctx.route('https://api.leadconnectorhq.com/**', r => r.fulfill({ contentType: 'text/html', body: FIXTURE }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext|autoplay|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
  await page.goto('http://localhost:8037/', { waitUntil: 'load' });
  await wait(500);
  await page.evaluate(s => { eval('(' + s + ')()'); document.getElementById('gSkip').click(); }, seed.toString());
  await wait(1400);
  await page.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; });
  return { page, errors };
}
const book = async (ctx, page) => {
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(250);
  const np = ctx.waitForEvent('page', { timeout: 8000 });
  await page.evaluate(() => document.getElementById('bookGo').click());
  const t = await np; await t.waitForLoadState('domcontentloaded').catch(() => {}); await t.close();
  await wait(800);
};
const opensOf = async alias => { const b = await api('/api/score/board?scope=all'); const it = b.items.find(i => i.alias === alias); return it ? it.opens : 0; };

try {
  /* ── DEVICE A: claim, count, edges ── */
  const ctxA = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const { page, errors } = await newDevice(ctxA);
  // traffic audit: every score request/response must carry ONLY allowlisted data
  const traffic = [];
  const BANNED = ['Real Person', 'real@person.example', 'booking.example.com', 'Agent 1', 'Private Customer', 'HOOK', 'qualifier'];
  page.on('request', r => { if (r.url().includes('/api/score/')) traffic.push({ url: r.url(), body: r.postData() || '' }); });
  page.on('response', async r => { if (r.url().includes('/api/score/')) { try { traffic.push({ url: r.url(), body: await r.text() }); } catch {} } });
  await page.evaluate(() => { SET.agent = 'Real Person'; SET.alias = ''; saveSet(); S.lead.name = 'Private Customer'; S.lead.email = 'real@person.example'; saveLead(); activate('builtin'); });

  await page.evaluate(() => document.getElementById('btnScore').click());
  await wait(500);
  ok('claim form shows the privacy explanation', await page.evaluate(() => /never your real name/i.test(document.getElementById('sbAuthCard').textContent) && /not.*booked appointment/i.test(document.getElementById('sbAuthCard').textContent)));
  // Exact input target; keyboard-only Enter claim is covered on device C
  await page.evaluate(() => document.getElementById('sbUser').focus());
  await page.locator('#sbUser').fill('E2E_Alice');
  await page.evaluate(() => document.getElementById('sbClaimBtn').click());
  await wait(700);
  const code = await page.evaluate(() => document.getElementById('sbCodeVal').textContent);
  ok('claim: username claimed, recovery code shown once', await page.evaluate(() => SB.username === 'E2E_Alice' && !document.getElementById('sbCodeShow').hidden) && /^[A-HJ-KM-NP-Z2-9]{4}(-[A-HJ-KM-NP-Z2-9]{4}){5}$/.test(code));
  ok('session cookie invisible to JS (HttpOnly)', await page.evaluate(() => !document.cookie.includes('ca_score')));
  await page.evaluate(() => document.getElementById('sbCodeDone').click());
  ok('code display cleared after saving', await page.evaluate(() => document.getElementById('sbCodeShow').hidden && document.getElementById('sbCodeVal').textContent === ''));

  await page.evaluate(() => document.querySelector('#scoreDrawer [data-close]').click());
  await book(ctxA, page);
  ok('deliberate open counts once', await page.evaluate(() => SB.last.status === 'recorded') && (await opensOf('E2E_Alice')) === 1);
  await book(ctxA, page);
  ok('later deliberate reopen counts again', (await opensOf('E2E_Alice')) === 2);
  // rapid double-click → ONE more open
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(250);
  const np = ctxA.waitForEvent('page', { timeout: 8000 });
  await page.evaluate(() => { document.getElementById('bookGo').click(); document.getElementById('bookGo').click(); });
  (await np).close(); await wait(800);
  ok('rapid double-click counts once', (await opensOf('E2E_Alice')) === 3);
  // cancelled confirmation → nothing
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(200);
  await page.evaluate(() => document.getElementById('bookCancel').click());
  await wait(300);
  ok('cancelled confirmation awards nothing', (await opensOf('E2E_Alice')) === 3);
  // missing link → nothing opens, nothing counts
  await page.evaluate(() => { CAL.url = ''; saveCal(); });
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(200);
  await page.evaluate(() => document.getElementById('bookGo').click());
  await wait(300);
  ok('missing link: nothing opens, nothing counts', ctxA.pages().length === 1 && (await opensOf('E2E_Alice')) === 3);
  await page.evaluate(() => { CAL.url = 'https://booking.example.com/widget/bookings/test-campaign'; saveCal(); document.getElementById('bookCancel').click(); });
  // blocked popup → fallback; point only after the fallback click
  await page.evaluate(() => { window.__origOpen = window.open; window.open = () => null; });
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(200);
  await page.evaluate(() => document.getElementById('bookGo').click());
  await wait(300);
  ok('blocked launch: fallback shown, no point yet', await page.evaluate(() => !document.getElementById('bookFallback').hidden) && (await opensOf('E2E_Alice')) === 3);
  const fp = ctxA.waitForEvent('page', { timeout: 8000 });
  await page.evaluate(() => document.getElementById('bookFallbackLink').click());
  (await fp).close(); await wait(800);
  ok('fallback click counts the open', (await opensOf('E2E_Alice')) === 4);
  await page.evaluate(() => { window.open = window.__origOpen; });

  // scoring failure: calendar STILL opens; bounded retry reuses the SAME event id
  const openReqs = [];
  await ctxA.route('**/api/score/open', r => { openReqs.push(r.request().postData()); if (openReqs.length === 1) return r.abort(); return r.continue(); });
  await book(ctxA, page);
  ok('scoring failure does not block the calendar', await page.evaluate(() => SB.last.status === 'pending' || SB.last.status === 'recorded'));
  await wait(3500); // first retry at ~3s
  await ctxA.unroute('**/api/score/open');
  await wait(500);
  ok('retry reuses the SAME event id and counts once', openReqs.length >= 2 && openReqs[0] === openReqs[1] && (await opensOf('E2E_Alice')) === 5);

  // signed-out open: calendar opens, NO point, honest note
  await page.evaluate(() => document.getElementById('btnScore').click());
  await wait(400);
  await page.evaluate(() => document.getElementById('sbSignOut').click());
  await wait(500);
  await page.evaluate(() => document.querySelector('#scoreDrawer [data-close]').click());
  await book(ctxA, page);
  ok('signed-out open awards nothing + honest note', await page.evaluate(() => SB.last.status === 'signed-out' && /no point is recorded/i.test(document.getElementById('bookScoreNote').textContent)) && (await opensOf('E2E_Alice')) === 5);
  // sign back in with the code on the SAME device; score retained
  await page.evaluate(() => document.getElementById('btnScore').click());
  await wait(400);
  await page.evaluate(() => document.getElementById('sbSignUser').focus());
  await page.locator('#sbSignUser').fill('E2E_Alice');
  await page.evaluate(() => document.getElementById('sbSignCode').focus());
  await page.keyboard.type(code);
  await page.keyboard.press('Enter'); // keyboard-friendly sign-in
  await wait(700);
  ok('code sign-in restores the account + score', await page.evaluate(() => SB.username === 'E2E_Alice') && (await opensOf('E2E_Alice')) === 5);
  // cookie remembers the session across reload
  await page.reload({ waitUntil: 'load' });
  await wait(1600);
  ok('reload: cookie session restored silently', await page.evaluate(() => SB.username === 'E2E_Alice' && SB.csrf !== null));

  /* ── DEVICE B: a claimed username alone never signs in; the code recovers the score ── */
  const ctxB = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const devB = await newDevice(ctxB);
  await devB.page.evaluate(() => document.getElementById('btnScore').click());
  await wait(500);
  await devB.page.evaluate(() => document.getElementById('sbUser').focus());
  await devB.page.keyboard.type('E2E_Alice');
  await devB.page.evaluate(() => document.getElementById('sbClaimBtn').click());
  await wait(600);
  ok('device B: claimed username cannot be re-claimed', await devB.page.evaluate(() => SB.username === null && /taken/i.test(document.getElementById('sbAuthErr').textContent)));
  await devB.page.evaluate(() => { document.getElementById('sbSignUser').value = 'E2E_Alice'; document.getElementById('sbSigninBtn').click(); });
  await wait(600);
  ok('device B: username alone never signs in', await devB.page.evaluate(() => SB.username === null && /recovery code/i.test(document.getElementById('sbAuthErr').textContent)));
  await devB.page.evaluate(() => document.getElementById('sbSignCode').focus());
  await devB.page.keyboard.type(code);
  await devB.page.evaluate(() => document.getElementById('sbSigninBtn').click());
  await wait(700);
  ok('device B: username + code recovers the SAME account + score', await devB.page.evaluate(() => SB.username === 'E2E_Alice' && SB.you && SB.you.all.opens === 5));
  await devB.page.evaluate(() => document.querySelector('#scoreDrawer [data-close]').click());
  await book(ctxB, devB.page);
  ok('device B open counts under the same account', (await opensOf('E2E_Alice')) === 6);
  const boardAll = await api('/api/score/board?scope=all');
  ok('still ONE entry for the alias (no duplicate account)', boardAll.items.filter(i => i.alias === 'E2E_Alice').length === 1);

  /* ── DEVICE C: second account via keyboard-only claim; board UI ── */
  const ctxC = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const devC = await newDevice(ctxC);
  await devC.page.evaluate(() => document.getElementById('btnScore').click());
  await wait(500);
  await devC.page.evaluate(() => document.getElementById('sbUser').focus());
  await devC.page.keyboard.type('E2E_Bob');
  await devC.page.keyboard.press('Enter'); // keyboard-only claim
  await wait(700);
  ok('keyboard-only claim works (Enter submits)', await devC.page.evaluate(() => SB.username === 'E2E_Bob'));
  await devC.page.evaluate(() => document.getElementById('sbCodeDone').click());
  await devC.page.evaluate(() => document.querySelector('#scoreDrawer [data-close]').click());
  await book(ctxC, devC.page);
  await devC.page.evaluate(() => document.getElementById('btnScore').click());
  await wait(700);
  const ui = await devC.page.evaluate(() => ({
    top: document.getElementById('sbTop3').textContent,
    list: document.getElementById('sbList').textContent,
    you: document.getElementById('sbYou').textContent,
    cutoff: document.getElementById('sbCutoff').textContent
  }));
  ok('top-three panel + medals render', ui.top.includes('🥇') && ui.top.includes('E2E_Alice') && ui.top.includes('6 opens'));
  ok('ranked list shows alias + rank + opens only', ui.list.includes('E2E_Alice') && ui.list.includes('E2E_Bob') && ui.list.includes('🥈') && !/script|campaign/i.test(ui.list));
  ok('Your Rank row present', ui.you.includes('E2E_Bob (you)') && ui.you.includes('1'));
  ok('single global cutoff labeled (Monday 00:00 Asia/Manila)', /Monday 00:00 \(Asia\/Manila\)/.test(ui.cutoff));
  // tabs: This Week / All Time
  await devC.page.evaluate(() => document.getElementById('sbTabAll').click());
  await wait(600);
  ok('All Time tab switches scope', await devC.page.evaluate(() => SB.scope === 'all' && document.getElementById('sbTabAll').getAttribute('aria-selected') === 'true'));
  await devC.page.evaluate(() => document.getElementById('sbTabWeek').click());
  await wait(600);
  ok('This Week tab restores weekly scope', await devC.page.evaluate(() => SB.scope === 'week' && SB.items.find(i => i.alias === 'E2E_Alice').opens === 6));
  // loading + empty states were exercised on first open; error state via a forced failure
  await devC.page.evaluate(() => { window.__f = window.fetch; window.fetch = (u, o) => String(u).includes('/api/score/board') ? Promise.reject(new Error('offline-test')) : window.__f(u, o); });
  await devC.page.evaluate(() => document.getElementById('sbTabAll').click());
  await wait(500);
  ok('error state honest + retry offered', await devC.page.evaluate(() => /unavailable/i.test(document.getElementById('sbStatus').textContent) && !!document.getElementById('sbRetry')));
  await devC.page.evaluate(() => { window.fetch = window.__f; document.getElementById('sbRetry').click(); });
  await wait(600);
  ok('retry recovers the board', await devC.page.evaluate(() => SB.items.length >= 2));

  /* ── mobile UX ── */
  const mob = await ctxC.newPage();
  await mob.setViewportSize({ width: 390, height: 844 });
  await mob.goto('http://localhost:8037/', { waitUntil: 'load' });
  await wait(500);
  await mob.evaluate(s => { eval('(' + s + ')()'); document.getElementById('gSkip').click(); }, seed.toString());
  await wait(1400);
  await mob.evaluate(() => document.getElementById('btnScore').click());
  await wait(600);
  const m = await mob.evaluate(() => {
    const d = document.getElementById('scoreDrawer').getBoundingClientRect();
    const tabs = document.getElementById('sbTabWeek').getBoundingClientRect();
    const list = document.getElementById('sbList');
    return { fits: d.width <= innerWidth + 1, tabsVisible: tabs.width > 0 && tabs.top < innerHeight, listScrollable: list.scrollHeight >= list.clientHeight, authVisible: document.getElementById('sbUser').getBoundingClientRect().width > 0 || !document.getElementById('sbSignedIn').hidden };
  });
  ok('mobile: drawer fits, tabs + auth reachable, list scrolls', m.fits && m.tabsVisible && m.listScrollable && m.authVisible);

  /* ── privacy audits + retired endpoints ── */
  const leaked = traffic.filter(t => BANNED.some(b => t.body.includes(b)));
  ok('score API traffic carries NO excluded fields', leaked.length === 0);
  if (leaked.length) console.log('LEAK:', JSON.stringify(leaked).slice(0, 400));
  const acctCols = (await db.execute('PRAGMA table_info(score_accounts)')).rows.map(r => r.name).sort();
  const evCols = (await db.execute('PRAGMA table_info(score_events)')).rows.map(r => r.name).sort();
  ok('D1 columns allowlisted', JSON.stringify(acctCols) === JSON.stringify(['code_hash', 'created_at', 'id', 'username', 'username_key']) && JSON.stringify(evCols) === JSON.stringify(['account_id', 'created_at', 'event_id', 'week_start']));
  const dump = JSON.stringify((await db.execute('SELECT * FROM score_accounts')).rows) + JSON.stringify((await db.execute('SELECT * FROM score_events')).rows);
  ok('D1 rows carry NO excluded data', !BANNED.some(b => dump.includes(b)));
  const rawCode = code.replace(/-/g, '');
  ok('raw recovery code never stored', !dump.includes(rawCode));
  for (const p of ['/api/handoff', '/api/leaderboard?campaign=agent1', '/api/script?id=vx', '/api/publish', '/api/auth/me']) {
    const r = await fetch('http://localhost:8037' + p, { method: p.includes('handoff') || p.includes('publish') ? 'POST' : 'GET' });
    ok('retired: ' + p + ' → 410', r.status === 410);
  }
  ok('legacy tables untouched (no writes, no deletes)', Number((await db1('SELECT COUNT(*) c FROM script_versions')).c) === 0 && Number((await db1('SELECT COUNT(*) c FROM leaderboard_entries')).c) === 0);
  ok('zero page/console errors (device A)', errors.length === 0);
  if (errors.length) console.log(errors.join('\n'));
  ok('zero page/console errors (devices B/C)', devB.errors.length === 0 && devC.errors.length === 0);
} finally {
  await browser.close();
  server.kill();
  db.close();
  try { fs.unlinkSync(dbFile); } catch {}
}
console.log(`\n${pass} passed, ${fail} failed`);
if (fails.length) console.log('FAILURES: ' + fails.join(' | '));
process.exit(fail ? 1 : 0);