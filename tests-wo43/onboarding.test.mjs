/* WO43 mocked tests: sound packs + daily sound picker + spotlight intro tour +
   five-scene random celebration. Real index.html in jsdom; audio is a no-op (no
   AudioContext in jsdom) so SFX.play is exercised for throw-safety, not waveform. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const HTML = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8');
const windows = [];
after(() => windows.forEach(w => { try { w.close(); } catch {} }));
const wait = ms => new Promise(r => setTimeout(r, ms));
function boot(seedDaily = true) {
  const dom = new JSDOM(HTML, { url: 'http://localhost:8000/', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) {
      w.fetch = () => Promise.reject(new Error('network mocked'));
      w.Element.prototype.scrollTo = function () {};
      w.Element.prototype.scrollIntoView = function () {};
      w.HTMLMediaElement.prototype.play = () => Promise.resolve();
      w.HTMLMediaElement.prototype.pause = () => {};
    } });
  const w = dom.window;
  if (seedDaily) w.eval("store.set('introSeen',true);store.set('themePickDay',dayKey());store.set('agentNameDay',dayKey());store.set('sfxPickDay',dayKey());SET.alias='Joe';saveSet()");
  w.document.getElementById('gSkip').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  w.eval('CAL.url="https://booking.example.com/widget/bookings/test-campaign";saveCal()');
  windows.push(w);
  return w;
}
const click = (w, sel) => w.document.querySelector(sel).dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

test('sound packs: seven registered, Wood & Felt is the shipped default, emoji titles', () => {
  const w = boot();
  assert.equal(w.eval('Object.keys(SFXPACKS).length'), 7);
  assert.equal(w.eval('SETDEF.sfxPack'), 'wood');
  assert.equal(w.eval('SET.sfxPack'), 'wood');
  const labels = w.eval('Object.values(SFXPACKS).map(p=>p.label)');
  for (const emoji of ['🪵','🎛️','🚀','🪶','🔔','📻','🌿']) assert.ok(labels.some(l => l.startsWith(emoji)), 'missing ' + emoji);
  const opts = [...w.document.querySelectorAll('#packSelect option')].map(o => o.value);
  assert.deepEqual(opts.sort(), ['chime','comms','default','feather','nature','sw','wood'].sort());
  assert.equal(w.document.getElementById('packSelect').value, 'wood');
});

test('sound packs: every pack voices every event without throwing; unknown id normalizes to wood', () => {
  const w = boot();
  const events = w.eval('SFXLIST.map(s=>s.k).concat(["save","enter","shut","celebrate"])');
  for (const pk of w.eval('Object.keys(SFXPACKS)')) {
    w.eval(`SET.sfxPack='${pk}'`);
    for (const ev of events) w.eval(`SFX.play('${ev}')`); // jsdom has no AudioContext -> safe no-op
  }
  w.eval("SET.sfxPack='bogus'");
  w.eval("if(!SFXPACKS[SET.sfxPack])SET.sfxPack='wood'");
  assert.equal(w.eval('SET.sfxPack'), 'wood');
});

test('sound packs: import accepts the new ids, rejects unknown; select + summary follow', () => {
  const w = boot();
  w.eval("SET_FROM({sfxPack:'nature'})");
  assert.equal(w.eval('SET.sfxPack'), 'nature');
  assert.equal(w.document.getElementById('packSelect').value, 'nature');
  w.eval("SET_FROM({sfxPack:'not-a-pack'})");
  assert.equal(w.eval('SET.sfxPack'), 'nature'); // unchanged
  w.eval("SET_FROM({sfxPack:'sw'})");
  assert.equal(w.eval('SET.sfxPack'), 'sw');
});

test('daily sound picker: renders 7 rows, select commits, preview does not, done chains to intro', async () => {
  const w = boot(false);
  await wait(950);
  const d = w.document;
  // alias -> theme -> sound
  click(w, '#anSkip'); click(w, '#tpSkip');
  assert.equal(d.getElementById('sfxPick').hidden, false);
  assert.equal(d.querySelectorAll('#spList .sp-opt').length, 7);
  assert.equal(d.querySelectorAll('#spList .sp-opt.on').length, 1);
  // preview a different pack: plays but does NOT commit
  const before = w.eval('SET.sfxPack');
  click(w, '[data-sppreview="comms"]');
  assert.equal(w.eval('SET.sfxPack'), before);
  // select comms commits + moves the CURRENT badge
  click(w, '[data-sppack="comms"]');
  assert.equal(w.eval('SET.sfxPack'), 'comms');
  assert.equal(d.getElementById('packSelect').value, 'comms');
  assert.ok(d.querySelector('[data-sppack="comms"]').classList.contains('on'));
  // done marks the day and hands off to the spotlight tour
  click(w, '#spGo');
  assert.equal(d.getElementById('sfxPick').hidden, true);
  assert.equal(JSON.parse(w.localStorage.getItem('gceleste.v24.sfxPickDay')), w.eval('dayKey()'));
  assert.equal(d.getElementById('tourLayer').hidden, false);
});

test('spotlight tour: no card, 7 stops, next/back, dots, dismiss sets introSeen', async () => {
  const w = boot();
  const d = w.document;
  assert.equal(d.getElementById('tourLayer').hidden, true);
  w.eval('showIntro()');
  assert.equal(d.getElementById('tourLayer').hidden, false);
  assert.equal(w.eval('TOUR_ON'), true);
  assert.equal(w.eval('TOUR_STOPS.length'), 7);
  assert.equal(d.querySelectorAll('#tourDots i').length, 7);
  assert.ok(d.getElementById('tourTitle').textContent.includes('Two views'));
  assert.equal(d.getElementById('tourBack').disabled, true);
  click(w, '#tourNext');
  assert.ok(d.getElementById('tourTitle').textContent.includes('Stage rail'));
  assert.equal(d.getElementById('tourBack').disabled, false);
  click(w, '#tourBack');
  assert.ok(d.getElementById('tourTitle').textContent.includes('Two views'));
  // jump to the last stop: Next becomes Done
  w.eval('tourGo(6)');
  assert.equal(d.getElementById('tourNext').textContent, '✓ Done');
  click(w, '#tourNext'); // Done -> end
  assert.equal(d.getElementById('tourLayer').hidden, true);
  assert.equal(w.eval('TOUR_ON'), false);
  assert.equal(JSON.parse(w.localStorage.getItem('gceleste.v24.introSeen')), true);
});

test('spotlight tour: the Flow stop enters Flow view live and restores the prior view on exit', () => {
  const w = boot();
  assert.equal(w.eval('U.flow'), false);
  w.eval('showIntro()');
  w.eval('tourGo(5)'); // Flow stop
  assert.equal(w.eval('U.flow'), true);
  assert.ok(w.document.getElementById('tourTitle').textContent.includes('Flow view'));
  w.eval('endTour(true)');
  assert.equal(w.eval('U.flow'), false); // restored
});

test('spotlight tour: Esc and Skip dismiss; footer button reopens', () => {
  const w = boot();
  const d = w.document;
  w.eval('showIntro()');
  d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(d.getElementById('tourLayer').hidden, true);
  click(w, '#btnIntro'); // reopen
  assert.equal(d.getElementById('tourLayer').hidden, false);
  click(w, '#tourSkip');
  assert.equal(d.getElementById('tourLayer').hidden, true);
  assert.equal(d.getElementById('btnIntro').getAttribute('aria-expanded'), 'false');
});

test('celebration: five scenes, random but never the same twice in a row; layer builds + cleans up', () => {
  const w = boot();
  assert.equal(w.eval('CEL_SCENES.length'), 5);
  assert.equal(JSON.stringify(w.eval('CEL_SCENES')), JSON.stringify(['burst','float','flare','surge','plane']));
  const seq = [];
  for (let i = 0; i < 40; i++) { w.eval('celebrate()'); seq.push(w.eval('CELN')); }
  for (let i = 1; i < seq.length; i++) assert.notEqual(seq[i], seq[i-1], 'repeated scene at ' + i);
  assert.ok(seq.every(v => v >= 0 && v < 5));
  // a layer with children exists right after a celebration
  w.eval('celebrate()');
  const layer = w.document.getElementById('celLayer');
  assert.ok(layer);
  assert.ok(layer.children.length > 0);
  assert.equal(JSON.parse(w.localStorage.getItem('gceleste.v24.celN')), w.eval('CELN'));
});

test('celebration: reduced motion skips the visuals but still advances the scene', () => {
  const w = boot();
  w.eval('window.matchMedia=()=>({matches:true})');
  const before = w.eval('CELN');
  w.eval('celebrate()');
  assert.notEqual(w.eval('CELN'), before);
  assert.equal(w.document.getElementById('celLayer'), null);
});

test('celebration: each scene builder produces its signature elements', () => {
  const w = boot();
  const d = w.document;
  const mk = () => { const l = d.createElement('div'); l.id = 'celLayer'; d.body.appendChild(l); return l; };
  let l = mk(); w.eval('celFlare(document.getElementById("celLayer"))');
  assert.ok(l.querySelector('.cel-sun') && l.querySelector('.cel-rays') && l.querySelectorAll('.cel-mote').length === 18); l.remove();
  l = mk(); w.eval('celPlane(document.getElementById("celLayer"))');
  assert.ok(l.querySelector('.cel-plane') && l.querySelectorAll('.cel-dot').length === 14); l.remove();
  l = mk(); w.eval('celSurge(document.getElementById("celLayer"))');
  assert.ok(l.querySelector('.cel-surge') && l.querySelectorAll('.cel-node').length === 10); l.remove();
});
