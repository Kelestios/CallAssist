/* WO33 REAL-browser end-to-end: real local server (worker-api.js over a D1-emulated libSQL
   file DB) + Chromium. HighLevel route-intercepted with a param-echo fixture (no submission,
   no CRM writes). Verifies open one-click recording (no code) -> consented recording, server-minted
   identity, duplicate-click uniqueness, CSRF-less + unauthenticated write rejection,
   honest failure paths (calendar still opens), sign-out, and public reads staying open.
   NOTE: this is the LOCAL D1-emulated server, NOT the Cloudflare preview (no CF credentials
   in this environment — see CHANGELOG WO33 "Not run").
   Run: node tests-live/wo33-e2e.mjs [chromium-executable] */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@libsql/client';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.argv[2] || '/opt/playwright-browsers/chromium-1209/chrome-linux64/chrome';
const dbFile = path.join(os.tmpdir(), 'wo33-e2e-' + Date.now() + '.db');
const INVITE = 'e2einvite_0123456789abcdef';
const TOKEN = 'e2etoken_0123456789abcdef';
let pass = 0, fail = 0; const fails = [];
const ok = (n, c) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; fails.push(n); console.log('FAIL ' + n); } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const api = async p => (await fetch('http://localhost:8000' + p)).json();
const db = createClient({ url: 'file:' + dbFile });
const db1 = async (sql, ...args) => (await db.execute({ sql, args })).rows[0] || null;

const server = spawn('node', ['server/local.mjs'], { cwd: root, env: { ...process.env, PORT: '8000', LIBSQL_URL: 'file:' + dbFile, AGENT_TOKENS: 'legacy-agent:' + TOKEN, INVITE_CODES: 'sess-agent:' + INVITE }, stdio: 'ignore' });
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
  await page.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; activate('builtin'); SET.agent = 'E2E Session Agent'; SET.alias = 'E2E'; saveSet(); });

  // public reads work with NO session and NO token
  const lb0 = await api('/api/leaderboard?campaign=agent1');
  ok('public leaderboard read open (no auth)', lb0 && lb0.campaign === 'agent1');
  ok('boot: not signed in, no legacy token', await page.evaluate(() => SESS.agentId === null && WO24.token === ''));

  // signed-out booking: calendar opens as usual, then the record prompt meets the agent
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(200);
  ok('consent prechecked', await page.evaluate(() => document.getElementById('bookRecord').checked));
  const np0 = ctx.waitForEvent('page', { timeout: 8000 });
  await page.evaluate(() => document.getElementById('bookGo').click());
  const b0 = await np0; await b0.waitForLoadState('domcontentloaded').catch(() => {}); await b0.close();
  await wait(600);
  ok('signed-out booking: calendar opened + record prompt shown', await page.evaluate(() => WO24.handoff.status === 'offline' && !document.getElementById('recSignPop').hidden));
  await page.evaluate(() => document.getElementById('recSignClose').click());
  ok('✕ dismiss keeps honest offline (nothing recorded)', await page.evaluate(() => document.getElementById('recSignPop').hidden && WO24.handoff.status === 'offline'));
  const ev0 = await page.evaluate(() => WO24.handoff.eventId);

  // one-click recording card is FIRST on the Explore panel — no code, no Advanced digging
  await page.evaluate(() => document.getElementById('btnExplore').click());
  await wait(400);
  ok('recording card first on panel, not inside Advanced', await page.evaluate(() => { const c = document.getElementById('exAuthCard'); return c && !c.closest('details') && !c.previousElementSibling; }));
  ok('no code input anywhere', await page.evaluate(() => !document.getElementById('exInvite') && !document.getElementById('recInvite')));
  await page.evaluate(() => document.getElementById('exSignIn').click());
  await wait(800);
  ok('one-click on: pseudonymous identity minted SERVER-side', await page.evaluate(() => /^agent-[a-f0-9]{12}$/.test(SESS.agentId || '') && /Recording as agent-/.test(document.getElementById('exAuthState').textContent)));
  const AGENT = await page.evaluate(() => SESS.agentId);
  ok('session cookie HttpOnly (invisible to JS)', await page.evaluate(() => !document.cookie.includes('ca_session')));
  ok('csrf never in localStorage', await page.evaluate(() => { const dump = Object.keys(localStorage).map(k => localStorage.getItem(k)).join(''); return !dump.includes(SESS.csrf); }));
  ok('turning on retried the pending event → recorded via session', await page.evaluate(() => WO24.handoff.status === 'recorded' && !!WO24.handoff.versionId && WO24.token === ''));
  ok('same eventId kept (no second credit)', await page.evaluate(ev => WO24.handoff.eventId === ev, ev0));
  await page.evaluate(() => document.querySelector('#exploreDrawer [data-close]').click());

  // one-click reopen for the same lead: no extra credit, consent flow intact
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(200);
  const np1 = ctx.waitForEvent('page', { timeout: 8000 });
  await page.evaluate(() => document.getElementById('bookGo').click());
  const b1 = await np1; await b1.waitForLoadState('domcontentloaded').catch(() => {}); await b1.close();
  await wait(700);
  ok('signed-in reopen: still recorded, no token paste', await page.evaluate(() => WO24.handoff.status === 'recorded' && !!WO24.handoff.versionId && WO24.token === ''));
  const ev1 = await page.evaluate(() => WO24.handoff.eventId);
  const row1 = await db1('SELECT agent_id FROM handoff_events WHERE event_id=?', ev1);
  ok('DB identity = server-minted pseudonym (not typed name)', row1 && row1.agent_id === AGENT);

  // duplicate clicks count once (client guard + raw same-eventId replay)
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(200);
  const np2 = ctx.waitForEvent('page', { timeout: 8000 });
  await page.evaluate(() => document.getElementById('bookGo').click());
  const b2 = await np2; await b2.waitForLoadState('domcontentloaded').catch(() => {}); await b2.close();
  await wait(500);
  const replay = await page.evaluate(() => fetch('/api/handoff', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-csrf-token': SESS.csrf }, body: JSON.stringify({ eventId: WO24.handoff.eventId, leadSessionId: WO24.handoff.leadSessionId, campaignKey: WO24.handoff.campaignKey, title: 'Agent 1', content: WO24.handoff.payload }) }).then(r => r.json()));
  const cnt = await db1('SELECT COUNT(*) c FROM handoff_events');
  ok('duplicate clicks + same-eventId replay count once', replay.status === 'recorded' && Number(cnt.c) === 1);

  // CSRF-less write (ambient cookie, no x-csrf-token — cross-site-style) rejected
  const noCsrf = await page.evaluate(() => fetch('/api/handoff', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ eventId: 'evt_csrfless_0001', leadSessionId: 'lead_csrfless_0001', campaignKey: 'agent1', title: 'Agent 1', content: {} }) }).then(r => r.status));
  ok('CSRF-less cookie write rejected 403', noCsrf === 403);
  // unauthenticated write (no cookie, no bearer) rejected
  const noAuth = await page.evaluate(() => fetch('/api/handoff', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ eventId: 'evt_noauth_000001', leadSessionId: 'lead_noauth_000001', campaignKey: 'agent1', title: 'Agent 1', content: {} }) }).then(r => r.status));
  ok('unauthenticated write rejected 401', noAuth === 401);
  const cnt2 = await db1('SELECT COUNT(*) c FROM handoff_events');
  ok('rejected writes stored nothing', Number(cnt2.c) === 1);

  // failure path: broken CSRF → honest NOT recorded, calendar STILL opens, no reopen
  await page.evaluate(() => { SESS.csrf = 'f'.repeat(48); newCall(); });
  await wait(300);
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(200);
  const np3 = ctx.waitForEvent('page', { timeout: 8000 });
  await page.evaluate(() => document.getElementById('bookGo').click());
  const b3 = await np3; await b3.waitForLoadState('domcontentloaded').catch(() => {}); await b3.close();
  await wait(900);
  ok('CSRF failure: status failed + NOT recorded detail', await page.evaluate(() => WO24.handoff.status === 'failed' && /NOT recorded/.test(WO24.handoff.detail)));
  ok('failure did not block or reopen the calendar', np3 !== null && await page.evaluate(() => document.getElementById('bookPop').hidden === true));
  await page.evaluate(() => authMe()); await wait(400); // real csrf restored from server

  // sign out → recording honestly offline, calendar still opens, prompt returns
  await page.evaluate(() => { document.getElementById('btnExplore').click(); });
  await wait(400);
  await page.evaluate(() => { document.getElementById('exSignOut').click(); });
  await wait(600);
  ok('signed out: memory cleared, sign-in row back', await page.evaluate(() => SESS.agentId === null && SESS.csrf === null && !document.getElementById('exSignInRow').hidden));
  const meOut = await page.evaluate(() => fetch('/api/auth/me').then(r => r.status));
  ok('server session deleted on logout', meOut === 401);
  await page.evaluate(() => { document.querySelector('#exploreDrawer [data-close]').click(); newCall(); });
  await wait(300);
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(200);
  const np4 = ctx.waitForEvent('page', { timeout: 8000 });
  await page.evaluate(() => document.getElementById('bookGo').click());
  const b4 = await np4; await b4.waitForLoadState('domcontentloaded').catch(() => {}); await b4.close();
  await wait(500);
  ok('signed-out booking: honest not-recorded status, calendar opened', await page.evaluate(() => WO24.handoff.status === 'offline' && /not recorded/i.test(WO24.handoff.detail)));
  ok('post-booking record prompt shown again', await page.evaluate(() => !document.getElementById('recSignPop').hidden));

  // ONE CLICK in the popup itself → pending handoff recorded, prompt closes
  const evP = await page.evaluate(() => WO24.handoff.eventId);
  await page.evaluate(() => document.getElementById('recSignGo').click());
  await wait(900);
  ok('popup one-click records the pending handoff + closes', await page.evaluate(ev => WO24.handoff.status === 'recorded' && WO24.handoff.eventId === ev && document.getElementById('recSignPop').hidden && /^agent-/.test(SESS.agentId || ''), evP));

  // legacy bearer migration path still works end-to-end (sign out, new lead, token paste)
  await page.evaluate(() => { document.getElementById('btnExplore').click(); });
  await wait(300);
  await page.evaluate(() => document.getElementById('exSignOut').click());
  await wait(500);
  await page.evaluate(() => { document.querySelector('#exploreDrawer [data-close]').click(); newCall(); });
  await wait(300);
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(200);
  const np5 = ctx.waitForEvent('page', { timeout: 8000 });
  await page.evaluate(() => document.getElementById('bookGo').click());
  const b5 = await np5; await b5.waitForLoadState('domcontentloaded').catch(() => {}); await b5.close();
  await wait(500);
  await page.evaluate(() => document.getElementById('recSignClose').click());
  await page.evaluate(() => { document.getElementById('btnExplore').click(); });
  await wait(300);
  await page.evaluate(t => { document.querySelector('#exploreDrawer details').open = true; const i = document.getElementById('exToken'); i.value = t; i.dispatchEvent(new Event('change', { bubbles: true })); }, TOKEN);
  await wait(700);
  ok('legacy token retries the offline event → recorded', await page.evaluate(() => WO24.handoff.status === 'recorded'));
  const evL = await page.evaluate(() => WO24.handoff.eventId);
  const rowL = await db1('SELECT agent_id FROM handoff_events WHERE event_id=?', evL);
  ok('legacy event attributed to bearer identity', rowL && rowL.agent_id === 'legacy-agent');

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
  db.close();
  try { fs.unlinkSync(dbFile); } catch {}
}
console.log(`\n${pass} passed, ${fail} failed`);
if (fails.length) console.log('FAILURES: ' + fails.join(' | '));
process.exit(fail ? 1 : 0);