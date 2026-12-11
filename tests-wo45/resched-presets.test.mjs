/* WO45 mocked (jsdom) suite: ⏭ Resched presets — 🌇 Later · 5pm (today 17:00 in the callback
   zone, rolls to tomorrow once 5pm passes) beside ⏭ Tomorrow · same time and 🕐 Custom time…,
   shared by the CALLBACK LOG rows and the ringing alarm bar (#reschedPop). WO31 parity kept:
   shared applyResched commit (re-arm + Undo), Alarm.stop() alerted quirk, custom composer prefill.
   Real geometry/clicks live in tests-live/wo45-e2e.mjs. §4.16: compare via JSON (j helper). */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const HTML = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8');
const windows = [];
after(() => windows.forEach(w => { try { w.close(); } catch {} }));

function mocks(w) {
  w.fetch = () => Promise.reject(new Error('network mocked'));
  w.Element.prototype.scrollTo = function () {};
  w.Element.prototype.scrollIntoView = function () {};
  w.HTMLMediaElement.prototype.play = () => Promise.resolve();
  w.HTMLMediaElement.prototype.pause = () => {};
  w.URL.createObjectURL = () => 'blob:mock-wo45';
}
function boot() {
  const dom = new JSDOM(HTML, { url: 'http://localhost:8000/', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) { mocks(w); } });
  const w = dom.window;
  w.eval("store.set('introSeen',true);store.set('themePickDay',dayKey());store.set('agentNameDay',dayKey());store.set('sfxPickDay',dayKey());SET.alias='Joe';saveSet()");
  w.document.getElementById('gSkip').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  w.eval("$('#gate').hidden=true;$('#app').classList.add('on')");
  windows.push(w);
  return w;
}
const click = (w, sel) => w.document.querySelector(sel).dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const ev = (w, code) => w.eval(code);
const j = (w, code) => JSON.parse(ev(w, 'JSON.stringify(' + code + ')'));
/* seed one pending callback; zone defaults to 'local' so wall math is host-TZ independent */
function seedCb(w, over) {
  const base = { id: 'wo45t', name: 'Test Lead', phone: '555-0100', address: '', notes: '', sample: false,
    due: ev(w, 'Date.now()+72e5'), zone: 'local', status: 'pending', alerted: false, snoozeUntil: null };
  const c = Object.assign(base, over || {});
  ev(w, `CBS.push(${JSON.stringify(c)});saveCbs();renderCbs()`);
  return c;
}
const freeze = (w, y, mo, d, h, mi) => ev(w, `Date.now=()=>new Date(${y},${mo - 1},${d},${h},${mi},0,0).getTime();Date.now()`);
const localMs = (w, y, mo, d, h, mi) => ev(w, `new Date(${y},${mo - 1},${d},${h},${mi},0,0).getTime()`);
const dueWall = (w, id, zk) => j(w, `epochToWall(CBS.find(c=>c.id==='${id}').due,'${zk}')`);

test('WO45: resched pop ships three stacked presets — Later 5pm, Tomorrow same time, Custom', () => {
  const w = boot();
  const opts = [...w.document.querySelectorAll('#reschedPop .rsOpts .btn')].map(b => b.id);
  assert.deepEqual(opts, ['rsLater5', 'rsTomorrow', 'rsCustom']);
  assert.match(w.document.getElementById('rsLater5').textContent, /Later · 5pm/);
  assert.equal(w.getComputedStyle(w.document.getElementById('rsNote')).whiteSpace, 'pre-line');
});

test('WO45: openResched note lists both preset targets + titles resolve the actual dates', () => {
  const w = boot(); seedCb(w); freeze(w, 2026, 12, 12, 14, 0);
  ev(w, "openResched('wo45t',document.querySelector('[data-cbresched]'))");
  const note = w.document.getElementById('rsNote').textContent;
  assert.match(note, /Now: /); assert.match(note, /🌇/); assert.match(note, /⏭/);
  assert.match(note, /5:00 PM/);
  assert.ok(w.document.getElementById('rsLater5').title.length > 10);
  assert.ok(w.document.getElementById('rsTomorrow').title.length > 10);
  assert.equal(ev(w, "U.reschedId"), 'wo45t');
});

test('WO45: Later 5pm before 5pm → TODAY 17:00 local, re-armed, pop closed, Undo toast', () => {
  const w = boot(); const c = seedCb(w); freeze(w, 2026, 12, 12, 14, 0);
  ev(w, "openResched('wo45t',null);reschedLater5('wo45t')");
  assert.equal(ev(w, "CBS.find(c=>c.id==='wo45t').due"), localMs(w, 2026, 12, 12, 17, 0));
  const st = j(w, "(()=>{const c=CBS.find(c=>c.id==='wo45t');return{status:c.status,alerted:c.alerted,snooze:c.snoozeUntil}})()");
  assert.deepEqual(st, { status: 'pending', alerted: false, snooze: null });
  assert.equal(w.document.getElementById('reschedPop').hidden, true);
  assert.equal(ev(w, "U.reschedId"), null);
  const t = w.document.querySelector('#toasts .toast');
  assert.match(t.textContent, /Rescheduled/); assert.ok(t.querySelector('button'), 'Undo action present');
  assert.equal(ev(w, "store.get('cbs',[]).find(c=>c.id==='wo45t').due"), localMs(w, 2026, 12, 12, 17, 0), 'persisted');
  assert.deepEqual(Object.keys(ev(w, "CBS.find(c=>c.id==='wo45t')")).sort(), Object.keys(c).sort(), 'no new cb fields');
});

test('WO45: Later 5pm after 5pm → rolls to TOMORROW 17:00 (never schedules the past)', () => {
  const w = boot(); seedCb(w); freeze(w, 2026, 12, 12, 18, 30);
  ev(w, "reschedLater5('wo45t')");
  assert.equal(ev(w, "CBS.find(c=>c.id==='wo45t').due"), localMs(w, 2026, 12, 13, 17, 0));
  assert.equal(ev(w, "later5Target('local').rolled"), true);
});

test('WO45: Later 5pm exactly at 17:00 rolls (target must be strictly future)', () => {
  const w = boot(); seedCb(w); freeze(w, 2026, 12, 12, 17, 0);
  ev(w, "reschedLater5('wo45t')");
  assert.equal(ev(w, "CBS.find(c=>c.id==='wo45t').due"), localMs(w, 2026, 12, 13, 17, 0));
});

test('WO45: Later 5pm honors the callback zone over SET.cbZone (ET vs PT)', () => {
  const w = boot(); seedCb(w, { zone: 'ET' });
  ev(w, "SET.cbZone='PT'"); freeze(w, 2026, 12, 12, 14, 0);
  ev(w, "reschedLater5('wo45t')");
  const wall = dueWall(w, 'wo45t', 'ET');
  assert.equal(wall.time, '17:00');
  const etToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ev(w, 'Date.now()')));
  assert.equal(wall.date, etToday, 'ET calendar day, not PT/local');
  assert.ok(ev(w, "CBS.find(c=>c.id==='wo45t').due") > ev(w, 'Date.now()'));
});

test('WO45: Undo restores the exact previous due/alerted/snooze/status', () => {
  const w = boot(); seedCb(w, { alerted: true, snoozeUntil: ev(w, 'Date.now()+6e5') });
  const before = j(w, "(()=>{const c=CBS.find(c=>c.id==='wo45t');return{due:c.due,alerted:c.alerted,snoozeUntil:c.snoozeUntil,status:c.status}})()");
  freeze(w, 2026, 12, 12, 14, 0);
  ev(w, "reschedLater5('wo45t')");
  click(w, '#toasts .toast button');
  assert.deepEqual(j(w, "(()=>{const c=CBS.find(c=>c.id==='wo45t');return{due:c.due,alerted:c.alerted,snoozeUntil:c.snoozeUntil,status:c.status}})()"), before);
});

test('WO45: delegated click on #rsLater5 routes through the pop (real MouseEvent)', () => {
  const w = boot(); seedCb(w); freeze(w, 2026, 12, 12, 9, 15);
  click(w, '[data-cbresched="wo45t"]');
  assert.equal(w.document.getElementById('reschedPop').hidden, false);
  click(w, '#rsLater5');
  assert.equal(ev(w, "CBS.find(c=>c.id==='wo45t').due"), localMs(w, 2026, 12, 12, 17, 0));
  assert.equal(w.document.getElementById('reschedPop').hidden, true);
});

test('WO45: WO31 parity — Tomorrow · same time still +1 day same wall time, DST-safe zone math', () => {
  const w = boot(); seedCb(w, { zone: 'ET' });
  const w0 = dueWall(w, 'wo45t', 'ET');
  ev(w, "reschedTomorrow('wo45t')");
  const w1 = dueWall(w, 'wo45t', 'ET');
  assert.equal(w1.time, w0.time);
  assert.equal(ev(w, "reschedNextDay('" + w0.date + "')"), w1.date);
});

test('WO45: alarm bar ⏭ Reschedule opens the same pop; Later 5pm stops the ring and re-arms', () => {
  const w = boot(); const c = seedCb(w, { due: ev(w, 'Date.now()-6e4') });
  freeze(w, 2026, 12, 12, 14, 0);
  ev(w, "Alarm.start(CBS.find(c=>c.id==='wo45t'))");
  assert.equal(ev(w, "Alarm.ringing"), 'wo45t');
  click(w, '#abResched');
  assert.equal(ev(w, "Alarm.ringing"), null, 'alarm-bar path stops first');
  assert.equal(w.document.getElementById('reschedPop').hidden, false);
  assert.ok(w.document.getElementById('rsLater5'), 'preset present on the alarm path');
  click(w, '#rsLater5');
  assert.equal(ev(w, "CBS.find(c=>c.id==='wo45t').due"), localMs(w, 2026, 12, 12, 17, 0));
  assert.equal(ev(w, "CBS.find(c=>c.id==='wo45t').alerted"), false, 're-armed for the new slot');
  assert.equal(w.document.getElementById('alarmBar').classList.contains('show'), false);
});

test('WO45: WO31 parity — row resched WHILE ringing keeps alerted=true (🔔 Re-arm shows)', () => {
  const w = boot(); seedCb(w, { due: ev(w, 'Date.now()-6e4') });
  ev(w, "Alarm.start(CBS.find(c=>c.id==='wo45t'))");
  click(w, '[data-cbresched="wo45t"]');
  click(w, '#rsTomorrow');
  assert.equal(ev(w, "CBS.find(c=>c.id==='wo45t').alerted"), true, 'Alarm.stop() inside applyResched marks alerted (unchanged WO31 behavior)');
  assert.ok(w.document.querySelector('[data-cbrearm="wo45t"]'), 'Re-arm button offered');
  click(w, '[data-cbrearm="wo45t"]');
  assert.equal(ev(w, "CBS.find(c=>c.id==='wo45t').alerted"), false);
});

test('WO45: Custom time… still opens the edit composer prefilled to tomorrow', () => {
  const w = boot(); seedCb(w, { zone: 'ET' });
  const w0 = dueWall(w, 'wo45t', 'ET');
  click(w, '[data-cbresched="wo45t"]');
  click(w, '#rsCustom');
  assert.equal(ev(w, "U.cbEdit"), 'wo45t');
  assert.equal(w.document.getElementById('cbDate').value, ev(w, "reschedNextDay('" + w0.date + "')"));
  assert.equal(w.document.getElementById('reschedPop').hidden, true);
});
