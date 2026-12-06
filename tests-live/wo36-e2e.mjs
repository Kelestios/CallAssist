/* WO36 REAL-browser end-to-end: Agent ALIAS only — the public leaderboard never carries
   the real name. Local D1-emulated server + Chromium; HighLevel route-intercepted fixture
   (no submission, no CRM writes). Verifies: daily popup asks the alias (empty first visit,
   never prefilled from the real name), persistence + Settings sync, preflight prefill from
   the alias, Setter Name prefill keeps the PRIVATE real name, recorded entry + stored
   content carry the alias only, board badge 'alias', popup claim wording, empty alias
   blocks agent mode (file mode still works), settings.alias export/import.
   Run: node tests-live/wo36-e2e.mjs [chromium-executable] */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.argv[2] || '/opt/playwright-browsers/chromium-1209/chrome-linux64/chrome';
const dbFile = path.join(os.tmpdir(), 'wo36-e2e-' + Date.now() + '.db');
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

  // FIRST VISIT: the daily popup asks the ALIAS only
  await page.goto('http://localhost:8000/', { waitUntil: 'load' });
  await wait(500);
  await page.evaluate(() => { CAL.url = 'https://booking.example.com/widget/bookings/test-campaign'; saveCal(); document.getElementById('gSkip').click(); });
  await wait(1400);
  ok('daily popup asks the ALIAS (label + never-real-name note)', await page.evaluate(() => !document.getElementById('agentNamePop').hidden && document.querySelector('#agentNamePop .lbl').textContent.includes('ALIAS') && document.getElementById('agentNamePop').textContent.includes('never your real name')));
  ok('alias empty on first visit — never prefilled from the real name', await page.evaluate(() => document.getElementById('anName').value === '' && SET.agent === 'Joe'));
  // REAL keyboard: type an alias, confirm
  await page.keyboard.type('SolarSam');
  await page.evaluate(() => document.getElementById('anGo').click());
  await wait(250);
  ok('confirm persists the alias; real call name untouched; Settings synced', await page.evaluate(() => SET.alias === 'SolarSam' && SET.agent === 'Joe' && document.getElementById('agentAlias').value === 'SolarSam' && JSON.parse(localStorage.getItem('gceleste.v24.set')).alias === 'SolarSam'));
  await page.evaluate(() => document.getElementById('tpSkip').click());
  await wait(200);
  await page.evaluate(() => { const i = document.getElementById('intro'); if (!i.hidden) document.getElementById('inDismiss').click(); });

  // RELOAD: alias survives; set a PRIVATE real name for the separation checks
  await page.reload({ waitUntil: 'load' });
  await wait(1500);
  ok('reload: alias persisted, daily steps dismissed', await page.evaluate(() => SET.alias === 'SolarSam' && document.getElementById('agentNamePop').hidden));
  await page.evaluate(() => { SET.agent = 'Real Person'; saveSet(); applySetUI(); activate('builtin'); });

  // PREFLIGHT: prefill from the alias; the Setter prefill keeps the private real name
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(250);
  ok('Record-as prefilled from the ALIAS (not the real name)', await page.evaluate(() => document.getElementById('bookRecFirst').value === 'SolarSam' && document.getElementById('bookRecFirst').placeholder === 'Agent alias'));
  ok('HighLevel Setter Name prefill keeps the PRIVATE real name', await page.evaluate(() => new URL(buildBookingPlan({}).url).searchParams.get('single_line_35lsp') === 'Real Person'));
  await page.evaluate(() => document.getElementById('bookCancel').click());

  // SIGNED-IN BOOKING: entry + stored content carry the alias only
  await page.evaluate(() => document.getElementById('btnExplore').click());
  await wait(400);
  await page.evaluate(() => document.getElementById('exSignIn').click());
  await wait(700);
  await page.evaluate(() => document.querySelector('#exploreDrawer [data-close]').click());
  await book(ctx, page);
  ok('handoff recorded under the alias', await page.evaluate(() => WO24.handoff.status === 'recorded' && WO24.handoff.firstName === 'SolarSam'));
  const lb = await api('/api/leaderboard?campaign=agent1');
  ok('weekly entry keyed + labeled by the alias', lb.total === 1 && lb.items[0].entryKey === 'agent:solarsam' && lb.items[0].label === 'SolarSam' && lb.items[0].handoffs === 1);
  const sc = await api('/api/script?id=' + lb.items[0].versionId);
  ok('stored content + attribution carry NO real name', sc.agentName === 'SolarSam' && !JSON.stringify(sc).includes('Real Person'));

  // BOARD: identity badge says alias
  await page.evaluate(() => document.getElementById('btnExplore').click());
  await wait(700);
  const t = await page.evaluate(() => document.getElementById('exList').textContent);
  ok('board row: SolarSam + alias badge (no "agent name" wording)', t.includes('SolarSam') && t.includes('alias') && !t.includes('agent name'));
  await page.evaluate(() => document.querySelector('#exploreDrawer [data-close]').click());

  // CLAIM: signed-out booking -> popup claims the alias, never the real name
  await page.evaluate(() => document.getElementById('btnExplore').click());
  await wait(400);
  await page.evaluate(() => document.getElementById('exSignOut').click());
  await wait(500);
  await page.evaluate(() => document.querySelector('#exploreDrawer [data-close]').click());
  await page.keyboard.press('F2'); await wait(300);
  await book(ctx, page);
  const claim = await page.evaluate(() => document.getElementById('recSignClaim').textContent);
  ok('claim: your alias (SolarSam), keyed as Agent alias', claim.includes('your alias (SolarSam)') && claim.includes('Agent alias \u201cSolarSam\u201d'));
  ok('claim: never your real name + no Real Person anywhere in the popup', /never your real name/i.test(claim) && !(await page.evaluate(() => document.getElementById('recSignPop').textContent)).includes('Real Person'));
  await page.keyboard.press('Escape'); await wait(200);

  // EMPTY ALIAS: agent mode blocked with NO real-name prefill; file mode still records
  // (sign back in first — recording requires auth; the claim step signed out)
  await page.evaluate(() => document.getElementById('btnExplore').click());
  await wait(400);
  await page.evaluate(() => document.getElementById('exSignIn').click());
  await wait(700);
  await page.evaluate(() => document.querySelector('#exploreDrawer [data-close]').click());
  await page.evaluate(() => { SET.alias = ''; saveSet(); applySetUI(); });
  await page.keyboard.press('F2'); await wait(300);
  await page.evaluate(() => document.getElementById('btnBookCal').click());
  await wait(250);
  ok('empty alias: field stays empty (real name never leaks in)', await page.evaluate(() => document.getElementById('bookRecFirst').value === ''));
  await page.evaluate(() => document.getElementById('bookGo').click());
  await wait(300);
  ok('empty alias blocks agent-mode opening + focuses the field', ctx.pages().length === 1 && await page.evaluate(() => document.activeElement === document.getElementById('bookRecFirst')));
  await page.evaluate(() => document.getElementById('bookRecAsFile').click());
  const np = ctx.waitForEvent('page', { timeout: 8000 });
  await page.evaluate(() => document.getElementById('bookGo').click());
  const bt = await np; await bt.waitForLoadState('domcontentloaded').catch(() => {}); await bt.close();
  await wait(900);
  const lb2 = await api('/api/leaderboard?campaign=agent1');
  ok('file mode records without an alias (separate file entry)', lb2.total === 2 && lb2.items.some(i => i.entryKey === 'file:agent-1' && i.label === 'Agent 1'));

  // EXPORT/IMPORT: settings.alias travels with the campaign file
  ok('export carries settings.alias; SET_FROM applies it', await page.evaluate(() => { SET.alias = 'ExportedAlias'; saveSet(); const exp = fullProfile(); if (exp.settings.alias !== 'ExportedAlias') return false; SET.alias = 'Local'; SET_FROM({ alias: 'ImportedAlias' }); if (SET.alias !== 'ImportedAlias') return false; SET_FROM({ alias: 123 }); if (SET.alias !== 'ImportedAlias') return false; SET_FROM({ alias: '' }); return SET.alias === ''; }));

  // §3 regression
  ok('Agent1 deck intact', await page.evaluate(() => SCRIPT.length === 9 && OBJ.length === 50));
  await page.keyboard.press('F2'); await wait(300);
  ok('F2 keeps pins', await page.evaluate(() => S.pins.length === 5));
  ok('export keys incl mind (22 top-level)', await page.evaluate(() => Object.keys(fullProfile()).length === 22 && Object.keys(fullProfile()).includes('mind')));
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