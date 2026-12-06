/* WO35 REAL-browser end-to-end: daily Agent Name sequence + recording surfaces.
   Local D1-emulated server + Chromium; HighLevel route-intercepted fixture (no
   submission, no CRM writes). Verifies: name -> theme -> intro order, prefill,
   persistence across reload, once/day, Esc keeps stored name; Record-as field on
   the master row (single source with the Agent/File toggle); recSignPop claim
   matches the consented payload (incl opaque); record -> weekly entry semantics
   unchanged. Run: node tests-live/wo35-e2e.mjs [chromium-executable] */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.argv[2] || '/opt/playwright-browsers/chromium-1209/chrome-linux64/chrome';
const dbFile = path.join(os.tmpdir(), 'wo35-e2e-' + Date.now() + '.db');
let pass = 0, fail = 0; const fails = [];
const ok = (n, c) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; fails.push(n); console.log('FAIL ' + n); } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const api = async p => (await fetch('http://localhost:8000' + p)).json();

const server = spawn('node', ['server/local.mjs'], { cwd: root, env: { ...process.env, PORT: '8000', LIBSQL_URL: 'file:' + dbFile }, stdio: 'ignore' });
await wait(1200);
const browser = await chromium.launch({ headless: true, executablePath: EXE, args: ['--no-sandbox'] });
const book = async (ctx, page) => {
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(250);
  const np = ctx.waitForEvent('page', { timeout: 8000 });
  await page.evaluate(() => document.getElementById('bookGo').click());
  const t = await np; await t.waitForLoadState('domcontentloaded').catch(() => {}); await t.close();
  await wait(900);
};
try {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await ctx.route('https://api.leadconnectorhq.com/**', r => r.fulfill({ contentType: 'text/html', body: '<html><body><h1>BOOKING FIXTURE (no submission)</h1></body></html>' }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext|autoplay|Failed to load resource/i.test(m.text())) errors.push(m.text()); });

  // FIRST VISIT: no seeds — the daily sequence must run alias -> theme -> intro
  await page.goto('http://localhost:8000/', { waitUntil: 'load' });
  await wait(500);
  await page.evaluate(() => { CAL.url = 'https://booking.example.com/widget/bookings/test-campaign'; saveCal(); document.getElementById('gSkip').click(); });
  await wait(1400);
  ok('name step shows first (theme + intro still hidden)', await page.evaluate(() => !document.getElementById('agentNamePop').hidden && document.getElementById('themePick').hidden && document.getElementById('intro').hidden));
  ok('alias empty on first visit (never prefilled from the real name)', await page.evaluate(() => document.getElementById('anName').value === ''));
  ok('name input focused for real typing', await page.evaluate(() => document.activeElement === document.getElementById('anName')));
  // REAL keyboard: select-all + type an alias, then confirm
  await page.keyboard.press('Control+a');
  await page.keyboard.type('Maria');
  await page.evaluate(() => document.getElementById('anGo').click());
  await wait(250);
  ok('confirm persists SET.alias + Settings sync; real name untouched', await page.evaluate(() => SET.alias === 'Maria' && SET.agent === 'Joe' && document.getElementById('agentAlias').value === 'Maria' && JSON.parse(localStorage.getItem('gceleste.v24.set')).alias === 'Maria'));
  ok('chain: theme picker follows the name step', await page.evaluate(() => document.getElementById('agentNamePop').hidden && !document.getElementById('themePick').hidden));
  await page.evaluate(() => document.getElementById('tpSkip').click());
  await wait(250);
  ok('chain: quick intro follows the theme picker (first-timer)', await page.evaluate(() => !document.getElementById('intro').hidden));
  await page.evaluate(() => document.getElementById('inDismiss').click());
  ok('agentNameDay marked done', await page.evaluate(() => JSON.parse(localStorage.getItem('gceleste.v24.agentNameDay')) === dayKey()));

  // RELOAD: once/day — no name step, no theme picker; the alias survives
  await page.reload({ waitUntil: 'load' });
  await wait(1500);
  ok('reload: daily steps stay dismissed', await page.evaluate(() => document.getElementById('agentNamePop').hidden && document.getElementById('themePick').hidden && document.getElementById('gate').hidden));
  ok('reload: persisted alias survives', await page.evaluate(() => SET.alias === 'Maria'));

  // NEW DAY (simulated): returning visitor gets the step PREFILLED; Esc keeps the alias
  await page.evaluate(() => store.set('agentNameDay', '2000-01-01'));
  await page.reload({ waitUntil: 'load' });
  await wait(1500);
  ok('new day: step returns prefilled with the stored alias', await page.evaluate(() => !document.getElementById('agentNamePop').hidden && document.getElementById('anName').value === 'Maria'));
  await page.keyboard.press('Escape');
  await wait(250);
  ok('Esc keeps the stored alias + marks the day done', await page.evaluate(() => document.getElementById('agentNamePop').hidden && SET.alias === 'Maria' && JSON.parse(localStorage.getItem('gceleste.v24.agentNameDay')) === dayKey()));
  await page.evaluate(() => { const t = document.getElementById('themePick'); if (!t.hidden) document.getElementById('tpSkip').click(); });
  await wait(200);
  await page.evaluate(() => { activate('builtin'); });

  // RECORD-AS field on the master row, prefilled from the daily alias
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(250);
  ok('Record-as field sits next to the master checkbox', await page.evaluate(() => !!document.getElementById('bookRecFirst').closest('.recHead') && !!document.getElementById('bookRecord').closest('.recHead')));
  ok('prefilled Maria (the persisted alias)', await page.evaluate(() => document.getElementById('bookRecFirst').value === 'Maria'));
  await page.evaluate(() => document.getElementById('bookRecAsFile').click());
  ok('file mode: field shows the file name, read-only', await page.evaluate(() => document.getElementById('bookRecFirst').value === 'Agent 1' && document.getElementById('bookRecFirst').readOnly));
  await page.evaluate(() => document.getElementById('bookRecAsAgent').click());
  ok('back to agent mode: prefill restored, editable', await page.evaluate(() => document.getElementById('bookRecFirst').value === 'Maria' && !document.getElementById('bookRecFirst').readOnly));
  await page.evaluate(() => document.getElementById('bookCancel').click());

  // signed-in booking -> weekly entry semantics unchanged
  await page.evaluate(() => document.getElementById('btnExplore').click());
  await wait(400);
  await page.evaluate(() => document.getElementById('exSignIn').click());
  await wait(700);
  await page.evaluate(() => document.querySelector('#exploreDrawer [data-close]').click());
  await book(ctx, page);
  ok('handoff recorded as agent Maria', await page.evaluate(() => WO24.handoff.status === 'recorded' && WO24.handoff.recordAs === 'agent' && WO24.handoff.firstName === 'Maria'));
  let lb = await api('/api/leaderboard?campaign=agent1');
  ok('weekly entry: agent:maria, 1 handoff', lb.total === 1 && lb.items[0].entryKey === 'agent:maria' && lb.items[0].handoffs === 1);

  // signed-out booking -> popup claim matches the consented payload exactly
  await page.evaluate(() => document.getElementById('btnExplore').click());
  await wait(400);
  await page.evaluate(() => document.getElementById('exSignOut').click());
  await wait(500);
  await page.evaluate(() => document.querySelector('#exploreDrawer [data-close]').click());
  await page.keyboard.press('F2'); await wait(300);
  await book(ctx, page);
  ok('signed-out: popup shows with the exact claim', await page.evaluate(() => !document.getElementById('recSignPop').hidden && WO24.handoff.status === 'offline'));
  const claim = await page.evaluate(() => document.getElementById('recSignClaim').textContent);
  ok('claim lists exactly the consented parts + identity', claim.includes('your alias (Maria)') && claim.includes('Assembly script') && claim.includes('Objections') && claim.includes('Prospect Mind/Stage tiles') && claim.includes('Agent alias \u201cMaria\u201d'));
  ok('claim: never real name, qualifier answers or customer details', /never your real name, qualifier answers or customer details/i.test(claim));
  await page.keyboard.press('Escape'); await wait(200);
  ok('Esc dismiss keeps the honest offline status', await page.evaluate(() => document.getElementById('recSignPop').hidden && WO24.handoff.status === 'offline'));

  // opaque record (master unchecked): claim says so; one-click records the SAME event
  await page.keyboard.press('F2'); await wait(300);
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(250);
  await page.evaluate(() => { document.getElementById('bookRecord').checked = false; });
  const np = ctx.waitForEvent('page', { timeout: 8000 });
  await page.evaluate(() => document.getElementById('bookGo').click());
  const bt = await np; await bt.waitForLoadState('domcontentloaded').catch(() => {}); await bt.close();
  await wait(900);
  const opaqueClaim = await page.evaluate(() => document.getElementById('recSignClaim').textContent);
  ok('opaque claim: no name, no content, no board entry', /opaque \+1 handoff count/.test(opaqueClaim) && /no name, no script content, no board entry/.test(opaqueClaim));
  const ev1 = await page.evaluate(() => WO24.handoff.eventId);
  await page.evaluate(() => document.getElementById('recSignGo').click());
  await wait(900);
  ok('one-click records the SAME pending event', await page.evaluate(ev => WO24.handoff.status === 'recorded' && WO24.handoff.eventId === ev, ev1));
  lb = await api('/api/leaderboard?campaign=agent1');
  ok('opaque record adds no board entry', lb.total === 1 && lb.items[0].handoffs === 1);

  // agent-mode validation: empty Record-as field blocks opening, focuses the field
  await page.keyboard.press('F2'); await wait(300);
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(250);
  await page.evaluate(() => { document.getElementById('bookRecFirst').value = ''; document.getElementById('bookGo').click(); });
  await wait(300);
  ok('empty alias blocks the calendar + focuses the field', ctx.pages().length === 1 && await page.evaluate(() => document.activeElement === document.getElementById('bookRecFirst')));
  await page.evaluate(() => document.getElementById('bookCancel').click());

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