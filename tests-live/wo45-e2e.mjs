/* WO45 real-browser acceptance: ⏭ Resched presets on the CALLBACK LOG rows AND the ringing
   alarm bar — 🌇 Later · 5pm (today 17:00 in the callback zone, rolls to tomorrow once 5pm
   passes), ⏭ Tomorrow · same time, 🕐 Custom time…; shared applyResched commit (re-arm + Undo),
   pop geometry (measured), REAL mouse clicks, REAL reload persistence, and the WO45 fix that
   keeps the alarm-bar pop open (WO41 latent same-click outside-close bug).
   Run: node tests-live/wo45-e2e.mjs [chrome-executable]   (port 8095)
   Mocked logic lives in tests-wo45/resched-presets.test.mjs. Nothing here touches the network
   beyond the local static origin; no provider/Cloudflare/mic claims. */
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.argv[2] || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 8095;
const SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'wo45-shots-'));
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
const URL = `http://127.0.0.1:${PORT}/`;

const browser = await chromium.launch({ headless: true, executablePath: EXE, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error' && !/AudioContext|autoplay|Failed to load resource/i.test(m.text())) errors.push('console: ' + m.text()); });

const enter = async () => {
  await page.evaluate(() => { store.set('introSeen', true); store.set('themePickDay', dayKey()); store.set('agentNameDay', dayKey()); store.set('sfxPickDay', dayKey()); store.set('gateSeen', true); });
  const g = await page.$('#gSkip');
  if (g && await page.evaluate(() => !document.getElementById('gate').hidden)) { await page.evaluate(() => document.getElementById('gSkip').click()); }
  await page.waitForTimeout(1400);
};
const realClick = async sel => {
  const r = await page.evaluate(s => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, sel);
  const hit = await page.evaluate(([x, y, s]) => { const el = document.elementFromPoint(x, y); return !!(el && el.closest(s)); }, [r.x, r.y, sel]);
  if (!hit) throw new Error('hit-target mismatch for ' + sel);
  await page.mouse.click(r.x, r.y);
  await page.waitForTimeout(220);
};
const seedCb = () => page.evaluate(() => {
  CBS.length = 0;
  CBS.push({ id: 'wo45a', created: Date.now(), due: Date.now() + 72e5, zone: 'local', name: 'WO45 Lead', phone: '(555) 010-4545', address: '', notes: 'preset probe', sample: false, status: 'pending', alerted: false, snoozeUntil: null, lead: null, ctx: null });
  saveCbs(); renderCbs();
});
const expectLater5 = () => page.evaluate(() => {
  const c = CBS.find(x => x.id === 'wo45a'), z = c.zone || SET.cbZone, n = Date.now(), w = epochToWall(n, z);
  let ms = wallToEpoch(w.date, '17:00', z);
  if (ms <= n) ms = wallToEpoch(reschedNextDay(w.date), '17:00', z);
  return ms;
});
const expectTomorrow = () => page.evaluate(() => {
  const c = CBS.find(x => x.id === 'wo45a'), z = c.zone || SET.cbZone, w = epochToWall(c.due, z);
  return wallToEpoch(reschedNextDay(w.date), w.time, z);
});
const due = () => page.evaluate(() => CBS.find(x => x.id === 'wo45a').due);
const ring = () => page.evaluate(() => { const c = CBS.find(x => x.id === 'wo45a'); c.due = Date.now() - 6e4; c.alerted = false; c.snoozeUntil = null; c.status = 'pending'; saveCbs(); checkAlarms(); return Alarm.ringing; });

await page.goto(URL, { waitUntil: 'load' });
await enter();
await page.evaluate(() => activate('builtin'));
await page.waitForTimeout(300);
await seedCb();

// 1 ── callback log row opens the pop with all three presets
await page.evaluate(() => document.getElementById('btnCb').click());
await page.waitForTimeout(350);
await page.evaluate(() => document.querySelector('[data-cbresched="wo45a"]').click());
await page.waitForTimeout(250);
ok('row ⏭ Resched opens #reschedPop', await page.evaluate(() => !document.getElementById('reschedPop').hidden));
const geo = await page.evaluate(() => {
  const p = document.getElementById('reschedPop').getBoundingClientRect();
  const bs = [...document.querySelectorAll('#reschedPop .rsOpts .btn')].map(b => { const r = b.getBoundingClientRect(); return { id: b.id, top: r.top, bottom: r.bottom, left: r.left, right: r.right }; });
  return { p: { l: p.left, t: p.top, r: p.right, b: p.bottom }, bs, vw: innerWidth, vh: innerHeight, note: document.getElementById('rsNote').textContent };
});
ok('three presets stacked in order Later5pm / Tomorrow / Custom (measured)', geo.bs.map(b => b.id).join(',') === 'rsLater5,rsTomorrow,rsCustom' && geo.bs[0].bottom <= geo.bs[1].top + 0.5 && geo.bs[1].bottom <= geo.bs[2].top + 0.5, JSON.stringify(geo.bs));
ok('pop fully inside the viewport (measured)', geo.p.l >= 0 && geo.p.t >= 0 && geo.p.r <= geo.vw && geo.p.b <= geo.vh, JSON.stringify(geo.p));
ok('note lists both preset targets', /🌇/.test(geo.note) && /⏭/.test(geo.note) && /5:00 PM/.test(geo.note), geo.note);
await page.screenshot({ path: path.join(SHOTS, 'resched-pop.png') });

// 2 ── REAL mouse click on 🌇 Later · 5pm commits today/tomorrow 17:00
const exp1 = await expectLater5();
await realClick('#rsLater5');
ok('Later 5pm sets the rolled 17:00 target (real mouse)', (await due()) === exp1, `${await due()} vs ${exp1}`);
ok('pop closed + callback re-armed after commit', await page.evaluate(() => document.getElementById('reschedPop').hidden && CBS.find(x => x.id === 'wo45a').alerted === false && CBS.find(x => x.id === 'wo45a').snoozeUntil === null));
ok('row renders the 5:00 PM slot', await page.evaluate(() => document.querySelector('[data-cbrow="wo45a"] .cb-when b').textContent.includes('5:00 PM')));
ok('Undo toast offered', await page.evaluate(() => [...document.querySelectorAll('#toasts .toast')].some(t => /Rescheduled/.test(t.textContent) && t.querySelector('button'))));

// 3 ── Undo restores the exact previous due
const before = await due();
await page.evaluate(() => { const c = CBS.find(x => x.id === 'wo45a'); c.due = Date.now() + 72e5; saveCbs(); renderCbs(); });
const orig = await due();
await page.evaluate(() => { document.getElementById('toasts').innerHTML = ''; }); // drop the step-2 Undo toast so step 3 clicks its own
await page.evaluate(() => document.querySelector('[data-cbresched="wo45a"]').click());
await page.waitForTimeout(200);
await realClick('#rsLater5');
await page.evaluate(() => { const t = [...document.querySelectorAll('#toasts .toast')].find(t => /Rescheduled/.test(t.textContent)); t.querySelector('button').click(); });
await page.waitForTimeout(250);
ok('Undo restores the previous due exactly', (await due()) === orig, `${await due()} vs ${orig}`);

// 4 ── REAL reload keeps the rescheduled slot (store 'cbs')
await page.evaluate(() => document.querySelector('[data-cbresched="wo45a"]').click());
await page.waitForTimeout(200);
const exp2 = await expectLater5();
await realClick('#rsLater5');
await page.reload({ waitUntil: 'load' });
await enter();
ok('rescheduled due survives a REAL reload', (await due()) === exp2, `${await due()} vs ${exp2}`);

// 5 ── ringing alarm bar: ⏭ Reschedule opens the SAME pop and it STAYS open (WO45 fix)
ok('alarm rings for the overdue callback', (await ring()) === 'wo45a');
await page.waitForTimeout(250);
ok('alarm bar visible while ringing', await page.evaluate(() => document.getElementById('alarmBar').classList.contains('show')));
await realClick('#abResched');
ok('alarm-bar pop stays open after the click (WO41 same-close bug fixed)', await page.evaluate(() => !document.getElementById('reschedPop').hidden && U.reschedId === 'wo45a'));
ok('ring stopped by the alarm-bar resched path', await page.evaluate(() => Alarm.ringing === null && !document.getElementById('alarmBar').classList.contains('show')));
await page.screenshot({ path: path.join(SHOTS, 'resched-alarm.png') });

// 6 ──  Tomorrow · same time from the alarm path (+1 day, same wall time, re-armed)
const expT = await expectTomorrow();
await page.evaluate(() => document.getElementById('rsTomorrow').click());
await page.waitForTimeout(250);
ok('Tomorrow · same time keeps the wall time +1 day', (await due()) === expT, `${await due()} vs ${expT}`);
ok('alarm-path commit re-arms (alerted=false)', await page.evaluate(() => CBS.find(x => x.id === 'wo45a').alerted === false));

// 7 ── 🌇 Later · 5pm from the alarm path
await ring(); await page.waitForTimeout(200);
await realClick('#abResched');
const exp3 = await expectLater5();
await realClick('#rsLater5');
ok('Later 5pm works from the ringing alarm bar', (await due()) === exp3 && await page.evaluate(() => CBS.find(x => x.id === 'wo45a').alerted === false && Alarm.ringing === null), `${await due()} vs ${exp3}`);

// 8 ── 🕐 Custom time… still prefills the edit composer to tomorrow
await page.evaluate(() => document.getElementById('btnCb').click());
await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector('[data-cbresched="wo45a"]').click());
await page.waitForTimeout(200);
const expDate = await page.evaluate(() => { const c = CBS.find(x => x.id === 'wo45a'); return reschedNextDay(epochToWall(c.due, c.zone || SET.cbZone).date); });
await page.evaluate(() => document.getElementById('rsCustom').click());
await page.waitForTimeout(250);
ok('Custom time… opens the composer prefilled to tomorrow', await page.evaluate(d => U.cbEdit === 'wo45a' && document.getElementById('cbDate').value === d, expDate));
await page.evaluate(() => document.getElementById('btnCbCancel').click());
await page.waitForTimeout(200);

// 9 ── WO31 parity: row resched WHILE ringing keeps alerted (Re-arm offered), re-arm works
await ring(); await page.waitForTimeout(200);
await page.evaluate(() => document.querySelector('[data-cbresched="wo45a"]').click());
await page.waitForTimeout(200);
await page.evaluate(() => document.getElementById('rsTomorrow').click());
await page.waitForTimeout(250);
ok('WO31 parity: row resched during ringing keeps alerted=true', await page.evaluate(() => CBS.find(x => x.id === 'wo45a').alerted === true));
ok('🔔 Re-arm offered and clears alerted', await page.evaluate(() => { const b = document.querySelector('[data-cbrearm="wo45a"]'); if (!b) return false; b.click(); return CBS.find(x => x.id === 'wo45a').alerted === false; }));

// 10 ── zero-error gate + cleanup
ok('zero page/console errors', errors.length === 0, errors.join(' | '));
console.log(`\nWO45 e2e: ${pass} passed, ${fail} failed · shots: ${SHOTS}`);
await browser.close();
server.close();
process.exit(fail ? 1 : 0);
