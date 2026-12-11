/* WO44 real-browser acceptance: Focus Pins <-> Flow ⚡ FOCUS OBJECTIONS mirror, per-profile
   pin memory across a REAL reload and a REAL .json upload, and category-bubble nesting
   (measured gaps), on host Chromium.
   Run: node tests-live/wo44-e2e.mjs [chrome-executable]   (port 8094)
   Mocked logic lives in tests-wo44/pins-flow.test.mjs. Nothing here touches the network
   beyond the local static origin; no provider/Cloudflare/mic claims. */
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.argv[2] || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 8094;
const SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'wo44-shots-'));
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
await page.goto(URL, { waitUntil: 'load' });
await enter();
await page.evaluate(() => activate('builtin'));
await page.waitForTimeout(300);

// 1 ── shipped focus set seeds on first activation
ok('Agent 1 boots with its 5 seeded Focus Pins', await page.evaluate(() => S.pins.length === 5));

// 2 ── category bubbles nestle their objection bubbles (measured gaps, no border touching)
await page.evaluate(() => document.getElementById('btnViewFlow').click());
await page.waitForTimeout(350);
const nest = await page.evaluate(() => {
  const g = [...document.querySelectorAll('#fcolR .fgroup')].find(x => x.querySelector('.fbub'));
  if (!g) return null;
  const gr = g.getBoundingClientRect();
  const bubs = [...g.querySelectorAll('.fbub')];
  const last = bubs[bubs.length - 1].getBoundingClientRect();
  const gaps = bubs.map(b => { const r = b.getBoundingClientRect(); return { l: r.left - gr.left, r: gr.right - r.right, inside: r.right <= gr.right + 0.5 && r.left >= gr.left - 0.5 }; });
  return { minL: Math.min(...gaps.map(x => x.l)), minR: Math.min(...gaps.map(x => x.r)), bottom: gr.bottom - last.bottom, allInside: gaps.every(x => x.inside), n: bubs.length };
});
ok('right-lane bubbles sit inside the category border with >=8px side gaps (measured)', nest && nest.n > 0 && nest.minL >= 8 && nest.minR >= 8 && nest.allInside, JSON.stringify(nest));
ok('last bubble clears the category bottom border by >=8px (measured)', nest && nest.bottom >= 8, JSON.stringify(nest));
await page.screenshot({ path: path.join(SHOTS, 'flow-nesting.png') });

// 3 ── nesting survives whole-canvas zoom (gaps scale, still no touching)
await page.evaluate(() => { flowData().zoom = 1.4; persist(); renderFlow(); });
await page.waitForTimeout(200);
const nestZ = await page.evaluate(() => {
  const g = [...document.querySelectorAll('#fcolR .fgroup')].find(x => x.querySelector('.fbub'));
  const gr = g.getBoundingClientRect(); const r = g.querySelector('.fbub').getBoundingClientRect();
  return { l: r.left - gr.left, r: gr.right - r.right, inside: r.right <= gr.right + 0.5 };
});
ok('nesting holds at 140% canvas zoom (measured)', nestZ.l >= 8 && nestZ.r >= 8 && nestZ.inside, JSON.stringify(nestZ));
await page.evaluate(() => { flowData().zoom = 1; persist(); renderFlow(); });
await page.waitForTimeout(150);

// 4 ── REAL pin from the desk card mirrors into Focus
const rid = await page.evaluate(() => OBJ.find(o => flowBaseSide(o) === 'R' && !S.pins.some(p => p.o.id === o.id)).id);
await page.evaluate(() => document.getElementById('btnViewAsm').click());
await page.waitForTimeout(250);
await page.evaluate(i => openObj(i), rid);
await page.waitForTimeout(150);
await page.evaluate(i => document.querySelector(`[data-pin="${i}"]`).click(), rid);
await page.waitForTimeout(150);
ok('desk 📌 Pin to Live adds the pin (real delegated click)', await page.evaluate(i => S.pins.some(p => p.o.id === i), rid));

// 5 ── measured: the pinned bubble now lives in the LEFT lane, badged, out of the right lane
await page.evaluate(() => document.getElementById('btnViewFlow').click());
await page.waitForTimeout(300);
const mir = await page.evaluate(i => {
  const L = document.getElementById('fcolL').getBoundingClientRect();
  const el = document.querySelector(`[data-fbubwrap="${i}"]`);
  if (!el) return { found: false };
  const r = el.getBoundingClientRect();
  return { found: true, inL: r.left >= L.left - 1 && r.right <= L.right + 1, badge: !!el.querySelector('.fpin'), pinned: el.classList.contains('pinned'), inR: !!document.querySelector(`#fcolR [data-fbubwrap="${i}"]`) };
}, rid);
ok('pinned bubble measured inside the ⚡ FOCUS lane, 📌 badged, absent from late lane', mir.found && mir.inL && mir.badge && mir.pinned && !mir.inR, JSON.stringify(mir));
await page.screenshot({ path: path.join(SHOTS, 'pinned-focus.png') });

// 6 ── edit-mode layout controls lock while pinned (real .disabled)
await page.evaluate(() => document.getElementById('btnFlowEdit').click());
await page.waitForTimeout(200);
const locks = await page.evaluate(i => {
  const el = document.querySelector(`#fcolL [data-fbubwrap="${i}"]`);
  return { side: el.querySelector('[data-fside]').disabled, sel: el.querySelector('[data-fgroupset]').disabled, arch: el.querySelector('[data-farch]').disabled };
}, rid);
ok('pinned bubble: ⇄ / category / archive disabled in edit mode', locks.side && locks.sel && locks.arch, JSON.stringify(locks));
await page.evaluate(() => document.getElementById('btnFlowEdit').click());
await page.waitForTimeout(150);

// 7 ── REAL unpin returns the bubble to its programmed late lane (measured)
await page.evaluate(() => setActive('live', true));
await page.waitForTimeout(150);
await page.evaluate(i => document.querySelector(`[data-unpin="${i}"]`).click(), rid);
await page.waitForTimeout(150);
await page.evaluate(() => document.getElementById('btnViewFlow').click());
await page.waitForTimeout(300);
const back = await page.evaluate(i => {
  const R = document.getElementById('fcolR').getBoundingClientRect();
  const el = document.querySelector(`#fcolR [data-fbubwrap="${i}"]`);
  if (!el) return { found: false };
  const r = el.getBoundingClientRect();
  return { found: true, inR: r.left >= R.left - 1 && r.right <= R.right + 1, badge: !!el.querySelector('.fpin') };
}, rid);
ok('unpin returns the bubble to the late lane, badge gone (measured)', back.found && back.inR && !back.badge, JSON.stringify(back));

// 8 ── a pin overrides the archive; unpin re-hides it
await page.evaluate(i => { flowData().arch.push(i); persist(); renderFlow(); }, rid);
await page.waitForTimeout(150);
const archHidden = await page.evaluate(i => !document.querySelector(`[data-fbubwrap="${i}"]`), rid);
await page.evaluate(i => { S.pins.push({ o: OBJ.find(x => x.id === i), s: 1 }); renderPins(); }, rid);
await page.waitForTimeout(150);
const archShown = await page.evaluate(i => !!document.querySelector(`#fcolL [data-fbubwrap="${i}"]`), rid);
await page.evaluate(i => { S.pins = S.pins.filter(p => p.o.id !== i); renderPins(); }, rid);
await page.waitForTimeout(150);
const archRehidden = await page.evaluate(i => !document.querySelector(`[data-fbubwrap="${i}"]`), rid);
ok('pin overrides archive; unpin re-hides the archived bubble', archHidden && archShown && archRehidden, `${archHidden}/${archShown}/${archRehidden}`);
await page.evaluate(i => { flowData().arch = flowData().arch.filter(x => x !== i); persist(); renderFlow(); }, rid);

// 9 ── pins survive a REAL reload (per-profile browser memory)
const keep = await page.evaluate(() => {
  const ids = OBJ.filter(o => flowBaseSide(o) === 'R').slice(0, 2).map(o => o.id);
  S.pins = ids.map(id => ({ o: OBJ.find(x => x.id === id), s: 1 })); renderPins(); return ids;
});
await page.reload({ waitUntil: 'load' });
await enter();
await page.waitForTimeout(300);
const afterReload = await page.evaluate(() => S.pins.map(p => p.o.id));
ok('pins restored after a real reload', JSON.stringify(afterReload) === JSON.stringify(keep), JSON.stringify({ keep, afterReload }));

// 10 ── REAL .json upload: the file's pins win for the imported profile
const otherId = await page.evaluate(() => OBJ.filter(o => flowBaseSide(o) === 'R')[2].id);
const fileJson = await page.evaluate(() => { const j = fullProfile(); j.name = 'Other Save'; return JSON.stringify(j); });
const parsed = JSON.parse(fileJson); parsed.pins = [otherId];
const tmpFile = path.join(SHOTS, 'other-save.json');
fs.writeFileSync(tmpFile, JSON.stringify(parsed));
await page.evaluate(() => document.getElementById('btnViewAsm').click());
await page.waitForTimeout(200);
await page.setInputFiles('#fileProf', tmpFile);
await page.waitForTimeout(500);
const loaded = await page.evaluate(() => ({ name: P.name, pins: S.pins.map(p => p.o.id) }));
ok('uploaded file applies its own pins', loaded.name === 'other-save' && JSON.stringify(loaded.pins) === JSON.stringify([otherId]), JSON.stringify(loaded));

// 11 ── switching back restores the prior profile's pins WITHOUT re-uploading
await page.evaluate(() => document.getElementById('profPill').click());
await page.waitForTimeout(200);
await page.evaluate(() => document.querySelector('[data-pfactivate="builtin"]').click());
await page.waitForTimeout(300);
const restored = await page.evaluate(() => S.pins.map(p => p.o.id));
ok('switch back to Agent 1 restores its pins without re-upload', JSON.stringify(restored) === JSON.stringify(keep), JSON.stringify({ keep, restored }));

// 12 ── an explicit Clear all is remembered across switches (no defPins re-seed)
await page.evaluate(() => setActive('live', true));
await page.waitForTimeout(150);
await page.evaluate(() => document.querySelector('[data-clearpins]').click());
await page.waitForTimeout(150);
await page.evaluate(() => activate('agency'));
await page.waitForTimeout(200);
await page.evaluate(() => activate('builtin'));
await page.waitForTimeout(200);
ok('cleared stack stays cleared after switching away and back', await page.evaluate(() => S.pins.length === 0));

// 13 ── WO44b: the Prospect Stage toggle swaps the right lane to the user's tiles (or defaults)
await page.evaluate(() => { document.getElementById('btnViewFlow').click(); flowData().prospect = false; flowData().zoom = 1; persist(); renderFlow(); });
await page.waitForTimeout(250);
await page.evaluate(() => document.querySelector('[data-fprospect]').click());
await page.waitForTimeout(300);
const pros = await page.evaluate(() => ({ on: flowData().prospect, hdr: document.querySelector('#fcolR .fcol-h').textContent, ms: document.querySelectorAll('#fcolR [data-fms]').length, mind: MIND.length, late: document.querySelectorAll('#fcolR [data-fbub]').length }));
ok('toggle loads Prospect Stage bubbles (one per tile), late objections hidden', pros.on && pros.ms === pros.mind && pros.late === 0 && /PROSPECT STAGE/.test(pros.hdr), JSON.stringify(pros));
await page.screenshot({ path: path.join(SHOTS, 'prospect-stage.png') });

// 14 ── WO44b: a prospect bubble expands inline with its power phrases
await page.evaluate(() => document.querySelector('[data-fms="0"]').click());
await page.waitForTimeout(200);
ok('prospect bubble expands inline with lines', await page.evaluate(() => { const w = document.querySelector('[data-fmswrap="0"]'); return w.classList.contains('open') && w.querySelectorAll('.fbub-b .osay').length >= 1; }));

// 14b ?? WO44c: long prospect lines wrap INSIDE the bubble (no overflow; parts stack vertically)
await page.evaluate(() => {
  MIND.push({ t: 'WRAP PROBE', h: 200, lines: [
    { t: 'This is a deliberately long power phrase line that must wrap across several lines inside the prospect bubble rather than running past its right edge.', cue: 'OPEN LOOP' },
    { t: 'Token stress [SUPERCALIFRAGILISTICEXPIALIDOCIOUSLONGTOKENNAME] followed by more words to force wrapping.', cue: '' } ] });
  saveMind(); U.flowOpen['ms:' + (MIND.length - 1)] = true; renderFlow();
});
await page.waitForTimeout(300);
const wrapM = await page.evaluate(() => {
  const b = [...document.querySelectorAll('#fcolR .fbub.ms')].pop();
  const br = b.getBoundingClientRect();
  const rect = s => { const e = b.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, width: r.width }; };
  const head = rect('.fbub-h'), body = rect('.fbub-b'), foot = rect('.fbub-f');
  const says = [...b.querySelectorAll('.osay')].map(s => ({ over: s.scrollWidth > s.clientWidth + 1, right: s.getBoundingClientRect().right }));
  return { bubOver: b.scrollWidth > b.clientWidth + 1, stacked: !!(head && body && foot && body.top >= head.bottom - 1 && foot.top >= body.bottom - 1), fullW: !!(head && head.width >= b.clientWidth * 0.85), saysOk: says.every(s => !s.over && s.right <= br.right + 1), n: says.length };
});
ok('WO44c: long prospect lines wrap inside the bubble ? no horizontal overflow', !wrapM.bubOver && wrapM.saysOk && wrapM.n >= 2, JSON.stringify(wrapM));
ok('WO44c: prospect bubble parts stack vertically at full width (desk .ms flex-row reset)', wrapM.stacked && wrapM.fullW, JSON.stringify(wrapM));
await page.screenshot({ path: path.join(SHOTS, 'prospect-wrap.png') });
await page.evaluate(() => { MIND.pop(); saveMind(); renderFlow(); });
await page.waitForTimeout(200);

// 15 ── WO44b: prospect bubbles are goto-programmable; the arrow renders
await page.evaluate(() => document.getElementById('btnFlowEdit').click());
await page.waitForTimeout(150);
await page.evaluate(() => document.querySelector('[data-fgoto="ms:0"]').click());
await page.evaluate(() => document.querySelector('[data-fstage="0"]').click());
await page.waitForTimeout(150);
const linkOk = await page.evaluate(() => P.flow.links.some(l => l.f === 'ms:0' && l.t === 'st:0'));
await page.evaluate(() => document.getElementById('btnFlowEdit').click());
await page.waitForTimeout(150);
await page.evaluate(() => { flowData().showLinks = true; persist(); renderFlow(); flowDraw(); });
await page.waitForTimeout(200);
const arrow = await page.evaluate(() => document.querySelectorAll('#flowSvg .flink').length);
ok('prospect goto programmed and its arrow drawn', linkOk && arrow >= 1, JSON.stringify({ linkOk, arrow }));

// 16 ── WO44b: clicking a Script Flow stage centers it and docks its header to the top (measured)
await page.evaluate(() => { document.querySelector('[data-fprospect]').click(); flowData().zoom = 1; persist(); renderFlow(); });
await page.waitForTimeout(250);
const si = await page.evaluate(() => Math.min(4, SCRIPT.length - 1));
await page.evaluate(i => document.querySelector('[data-fstage="' + i + '"]').click(), si);
await page.waitForTimeout(850);
const focus = await page.evaluate(i => {
  const c = document.getElementById('flowCanvas').getBoundingClientRect();
  const lane = document.querySelector('#fcolC .fcol-b').getBoundingClientRect();
  const wrap = document.querySelector('[data-fstagewrap="' + i + '"]');
  const el = wrap.getBoundingClientRect();
  return { dx: Math.abs((el.left + el.width / 2) - (c.left + c.width / 2)), dock: el.top - lane.top, open: wrap.classList.contains('open') };
}, si);
ok('Script Flow click centers the bubble horizontally (measured)', focus.open && focus.dx < 80, JSON.stringify(focus));
ok('Script Flow click docks the header near the lane top to read top-down (measured)', focus.dock >= 0 && focus.dock <= 48, JSON.stringify(focus));
await page.screenshot({ path: path.join(SHOTS, 'script-read-focus.png') });

// 17 ── WO44b: toggling back restores Late Objections (round-trip from either state)
await page.evaluate(() => { if (!flowData().prospect) document.querySelector('[data-fprospect]').click(); });
await page.waitForTimeout(200);
await page.evaluate(() => document.querySelector('[data-fprospect]').click());
await page.waitForTimeout(250);
ok('toggling back restores the Late Objections lane', await page.evaluate(() => !flowData().prospect && !!document.querySelector('#fcolR [data-fbub]')));

// 18 ── screenshots captured for vision review
ok('screenshots captured', ['flow-nesting.png', 'pinned-focus.png', 'prospect-stage.png', 'script-read-focus.png', 'prospect-wrap.png'].every(f => fs.existsSync(path.join(SHOTS, f))));

// 19 ── zero page/console errors
ok('zero page/console errors (AudioContext/autoplay ignored)', errors.length === 0, errors.join(' | '));

console.log(`\nWO44 real-browser: ${pass} pass, ${fail} fail | shots: ${SHOTS}`);
await browser.close(); server.close();
process.exit(fail ? 1 : 0);
