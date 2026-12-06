/* WO34 REAL-browser end-to-end: weekly identity-keyed leaderboard. Local D1-emulated
   server + Chromium; HighLevel route-intercepted fixture (no submission, no CRM writes).
   Verifies: first-name consent + Agent/File toggle, same-name overwrite (+1, latest
   content, last-edited), medal ranking, weekly board + past-weeks popout, duplicate
   clicks never increment. Run: node tests-live/wo34-e2e.mjs [chromium-executable] */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@libsql/client';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.argv[2] || '/opt/playwright-browsers/chromium-1209/chrome-linux64/chrome';
const dbFile = path.join(os.tmpdir(), 'wo34-e2e-' + Date.now() + '.db');
let pass = 0, fail = 0; const fails = [];
const ok = (n, c) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; fails.push(n); console.log('FAIL ' + n); } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const api = async p => (await fetch('http://localhost:8000' + p)).json();
const db = createClient({ url: 'file:' + dbFile });
const db1 = async (sql, ...args) => (await db.execute({ sql, args })).rows[0] || null;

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
  await page.goto('http://localhost:8000/', { waitUntil: 'load' });
  await wait(500);
  await page.evaluate(() => { store.set('introSeen', true); store.set('themePickDay', dayKey()); store.set('agentNameDay', dayKey()); SET.alias='E2E'; saveSet(); document.getElementById('gSkip').click(); CAL.url = 'https://booking.example.com/widget/bookings/test-campaign'; saveCal(); });
  await wait(1400);
  await page.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; activate('builtin'); SET.agent = 'Maria Agent'; SET.alias = 'Maria'; saveSet(); });

  // one-click recording on (no code), then book as agent 'Maria'
  await page.evaluate(() => { document.getElementById('btnExplore').click(); });
  await wait(400);
  await page.evaluate(() => document.getElementById('exSignIn').click());
  await wait(700);
  await page.evaluate(() => document.querySelector('#exploreDrawer [data-close]').click());
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(250);
  ok('alias prefilled from Settings (WO36)', await page.evaluate(() => document.getElementById('bookRecFirst').value === 'Maria'));
  ok('record-as defaults to Agent name; name consent forced', await page.evaluate(() => REC_AS === 'agent' && document.getElementById('bookRecName').checked && document.getElementById('bookRecName').disabled));
  await page.evaluate(() => document.getElementById('bookCancel').click());
  await book(ctx, page);
  ok('first handoff recorded', await page.evaluate(() => WO24.handoff.status === 'recorded' && WO24.handoff.recordAs === 'agent' && WO24.handoff.firstName === 'Maria'));
  let lb = await api('/api/leaderboard?campaign=agent1');
  ok('entry created: label Maria, 1 handoff, agent key', lb.total === 1 && lb.items[0].label === 'Maria' && lb.items[0].handoffs === 1 && lb.items[0].entryKey === 'agent:maria');
  ok('weekly window returned (Fri->Thu)', lb.week === 0 && lb.weekEnd - lb.weekStart >= 7 * 86400000 - 3600000 && lb.weekEnd - lb.weekStart <= 7 * 86400000 + 3600000);
  const v1 = lb.items[0].versionId;

  // same agent, new lead, edited script -> OVERWRITE +1, latest content, last-edited
  await page.keyboard.press('F2'); await wait(300);
  await page.evaluate(() => { SCRIPT[0].blocks[0].lines[0].t = 'Maria edited opener [NAME]'; });
  await book(ctx, page);
  lb = await api('/api/leaderboard?campaign=agent1');
  ok('same name overwrites: still ONE entry with 2 handoffs', lb.total === 1 && lb.items[0].handoffs === 2);
  ok('latest content wins + updatedAt bumped', lb.items[0].versionId !== v1 && lb.items[0].preview.includes('Maria edited opener') && lb.items[0].updatedAt >= lb.items[0].createdAt);

  // duplicate reopen for the same lead never increments
  await book(ctx, page);
  lb = await api('/api/leaderboard?campaign=agent1');
  ok('duplicate reopen adds nothing', lb.items[0].handoffs === 2);

  // file-name mode -> separate entry keyed by the file name
  await page.keyboard.press('F2'); await wait(300);
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(250);
  await page.evaluate(() => document.getElementById('bookRecAsFile').click());
  ok('toggle switches to File name; name consent freed', await page.evaluate(() => REC_AS === 'file' && !document.getElementById('bookRecName').disabled));
  const np = ctx.waitForEvent('page', { timeout: 8000 });
  await page.evaluate(() => document.getElementById('bookGo').click());
  const bt = await np; await bt.waitForLoadState('domcontentloaded').catch(() => {}); await bt.close();
  await wait(900);
  lb = await api('/api/leaderboard?campaign=agent1');
  ok('file entry separate: Agent 1 with 1 handoff', lb.total === 2 && lb.items.some(i => i.entryKey === 'file:agent-1' && i.handoffs === 1 && i.label === 'Agent 1'));
  const rows = await db1('SELECT COUNT(*) c FROM leaderboard_entries');
  ok('DB: exactly 2 entry rows (overwrite, not append)', Number(rows.c) === 2);

  // board UI: medals, counts, last-edited, weekly header
  await page.evaluate(() => document.getElementById('btnExplore').click());
  await wait(700);
  const t = await page.evaluate(() => document.getElementById('exList').textContent);
  ok('medals render in rank order', t.includes('🥇') && t.includes('🥈') && t.indexOf('🥇') < t.indexOf('🥈'));
  ok('top row is Maria with 2 handoffs + edited time', /🥇\s*Maria/.test(t) && t.includes('2 handoffs') && /edited /.test(t));
  ok('identity kind badges', t.includes('alias') && t.includes('file name'));
  ok('weekly header shows This week + range', await page.evaluate(() => /This week · \w+ \d+ – \w+ \d+/.test(document.getElementById('exWeekLabel').textContent)));

  // past-weeks popout: 5 options; last week is empty; back to this week restores
  await page.evaluate(() => document.getElementById('exWeekBtn').click());
  await wait(250);
  ok('weeks popout opens with 5 options', await page.evaluate(() => !document.getElementById('exWeekPop').hidden && document.querySelectorAll('#exWeekList button').length === 5));
  await page.evaluate(() => document.querySelectorAll('#exWeekList button')[1].click());
  await wait(700);
  ok('last week: honest empty board', await page.evaluate(() => EX.week === 1 && /No entries recorded/.test(document.getElementById('exStatus').textContent)));
  ok('header switches to Last week', await page.evaluate(() => document.getElementById('exWeekLabel').textContent.includes('Last week')));
  await page.evaluate(() => document.getElementById('exWeekBtn').click());
  await wait(250);
  await page.evaluate(() => document.querySelectorAll('#exWeekList button')[0].click());
  await wait(700);
  ok('back to this week: entries return', await page.evaluate(() => EX.week === 0 && document.getElementById('exList').textContent.includes('Maria')));
  await page.keyboard.press('Escape'); await wait(200);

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