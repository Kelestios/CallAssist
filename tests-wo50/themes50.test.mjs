/* WO50/WO50b mocked (jsdom) suite — eleven textured color themes. WO50 added five
   (Arctic Frost/Nord, Espresso, Blueprint, Synthwave/Outrun, Sakura); WO50b textures the
   five legacy themes (Solar Punk, Dark Mode, Facebook, Red Cream, Violet Cream), adds
   ⬛ Charcoal, gives every label an emoji, and strengthens the Espresso texture. Each theme
   ships a full token block + an inline-SVG desk texture driven by --tex/--texOp on #bg .tex.
   Registry 5 -> 11; the choice rides settings.theme both ways; dark themes use PAL_DARK.
   Real computed-style + screenshot proof lives in tests-live/wo50-e2e.mjs. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const HTML = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8');
const windows = [];
after(() => windows.forEach(w => { try { w.close(); } catch {} }));
const NEW = ['nord', 'espresso', 'blueprint', 'synthwave', 'sakura'];
const LEGACY = ['solar', 'dark', 'fb', 'red', 'violet'];
const ALL = [...LEGACY, ...NEW, 'charcoal'];
const blockOf = k => k === 'solar'
  ? (HTML.match(/:root\{([\s\S]*?)\n\}/) || [])[1]
  : (HTML.match(new RegExp('body\\[data-theme="' + k + '"\\]\\{([\\s\\S]*?)\\n\\}')) || [])[1];

function make(seed) {
  const dom = new JSDOM(HTML, { url: 'http://localhost:8000/', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) {
      w.fetch = () => Promise.reject(new Error('network mocked'));
      w.Element.prototype.scrollTo = function () {};
      w.Element.prototype.scrollIntoView = function () {};
      w.HTMLMediaElement.prototype.play = () => Promise.resolve();
      w.HTMLMediaElement.prototype.pause = () => {};
      w.URL.createObjectURL = () => 'blob:mock';
      w.open = () => ({ opener: {}, close() {} });
      if (seed) seed(w);
    } });
  const w = dom.window;
  w.eval("store.set('introSeen',true);store.set('themePickDay',dayKey());store.set('agentNameDay',dayKey());store.set('sfxPickDay',dayKey());SET.alias='Joe';saveSet()");
  w.document.getElementById('gSkip').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  w.eval("$('#gate').hidden=true;$('#app').classList.add('on')");
  windows.push(w);
  return w;
}

test('WO50b: registry offers 11 themes, every label carries an emoji + a 3-swatch preview', () => {
  const w = make();
  const keys = w.eval('Object.keys(THEMES)');
  assert.equal(keys.length, 11, '11 themes');
  for (const k of ALL) {
    assert.ok(keys.includes(k), k + ' present');
    assert.equal(w.eval(`THEMES['${k}'].sw.length`), 3, k + ' swatch trio');
    const label = w.eval(`THEMES['${k}'].label`);
    assert.ok(/\p{Extended_Pictographic}/u.test(label), k + ' label has an emoji: ' + label);
  }
  assert.match(w.eval("THEMES.solar.label"), /Solar Punk/);
  assert.match(w.eval("THEMES.charcoal.label"), /Charcoal/);
  assert.match(w.eval("THEMES.nord.label"), /Arctic Frost/);
});

test('WO50b: every theme ships a full token block + an inline-SVG desk texture', () => {
  for (const k of ALL) {
    const body = blockOf(k);
    assert.ok(body, k + ' CSS block exists');
    for (const tok of ['--bg0:', '--surf:', '--ink:', '--leaf:', '--honey:', '--on-accent:', '--g-leaf:']) {
      assert.ok(body.includes(tok), k + ' defines ' + tok);
    }
    assert.ok(/--tex:url\("data:image\/svg\+xml,/.test(body), k + ' texture is an inline SVG data URI');
    assert.ok(/--texOp:0?\.\d+/.test(body), k + ' texture opacity set');
    const texVal = body.match(/--tex:[^;]+;/)[0];
    assert.ok(!/https?:|file:|\.png|\.jpe?g/.test(texVal), k + ' texture references no external resource');
  }
});

test('WO50b: the five legacy themes are now textured (no longer inherit --tex:none)', () => {
  for (const k of LEGACY) {
    const body = blockOf(k);
    assert.ok(/--tex:url\("data:image\/svg\+xml,/.test(body), k + ' now sets its own texture');
    assert.ok(/--texOp:0?\.\d+/.test(body) && !/--texOp:0;/.test(body), k + ' texture opacity > 0');
  }
  assert.ok(HTML.includes('<div class="tex"></div>'), 'texture layer present in #bg markup');
  assert.ok(/#bg \.tex\{[^}]*opacity:var\(--texOp,0\)/.test(HTML), '.tex layer reads --texOp');
});

test('WO50b: applyTheme/pickTheme drive dataset + label + model for all 11; select offers 11', () => {
  const w = make();
  assert.equal(w.eval("document.getElementById('themeSelect2').options.length"), 11, '11 select options');
  for (const k of ALL) {
    w.eval(`pickTheme('${k}')`);
    assert.equal(w.eval('document.body.dataset.theme'), k, k + ' dataset');
    assert.equal(w.eval('SET.theme'), k, k + ' model');
    assert.equal(w.eval("document.getElementById('themeSt').textContent"), w.eval(`THEMES['${k}'].label.toUpperCase()`), k + ' status label');
    assert.equal(w.eval("document.getElementById('themeSelect2').value"), k, k + ' select synced');
  }
});

test('WO50b: the daily theme picker lists all 11 choices incl. Charcoal', () => {
  const w = make();
  w.eval("store.set('themePickDay','');showThemePick()");
  assert.equal(w.eval("document.querySelectorAll('#tpList .tp-opt').length"), 11, '11 picker rows');
  for (const k of ALL) assert.ok(w.eval(`!!document.querySelector('#tpList [data-tptheme="${k}"]')`), k + ' picker row');
});

test('WO50b: the choice rides settings.theme in Save Work; import accepts new themes and ignores unknown', () => {
  const w = make();
  w.eval("pickTheme('blueprint')");
  assert.equal(w.eval('fullProfile().settings.theme'), 'blueprint', 'export carries the theme');
  w.eval("SET_FROM({theme:'charcoal'})");
  assert.equal(w.eval('SET.theme'), 'charcoal', 'import applies Charcoal');
  w.eval("SET_FROM({theme:'sakura'})");
  assert.equal(w.eval('SET.theme'), 'sakura', 'import applies Sakura');
  w.eval("SET_FROM({theme:'not-a-theme'})");
  assert.equal(w.eval('SET.theme'), 'sakura', 'unknown theme leaves the current choice intact');
  w.eval("SET_FROM({})");
  assert.equal(w.eval('SET.theme'), 'sakura', 'absence keeps the current choice');
});

test('WO50b: dark themes (incl. Charcoal + legacy Dark) use PAL_DARK; Sakura stays light', () => {
  const w = make();
  for (const k of ['dark', 'nord', 'espresso', 'blueprint', 'synthwave', 'charcoal']) {
    assert.ok(w.eval(`DARK_THEMES.has('${k}')`), k + ' is a dark theme');
    w.eval(`pickTheme('${k}')`);
    assert.equal(w.eval('palFor()===PAL_DARK'), true, k + ' resolves the dark palette');
  }
  for (const k of ['solar', 'fb', 'red', 'violet', 'sakura']) {
    w.eval(`pickTheme('${k}')`);
    assert.equal(w.eval('palFor()===PAL_LIGHT'), true, k + ' resolves the light palette');
  }
});

test('WO50b: the Espresso texture is strengthened (screen blend, opacity >= 0.18)', () => {
  const body = blockOf('espresso');
  assert.ok(/--texBlend:screen;/.test(body), 'espresso now screen-blends');
  const op = parseFloat(body.match(/--texOp:([\d.]+);/)[1]);
  assert.ok(op >= 0.18, 'espresso opacity raised: ' + op);
});

test('WO50b: texture payload is inline and modest (no asset files, < 40 KB across all 11)', () => {
  const texBytes = ALL.reduce((n, k) => {
    const body = blockOf(k);
    const m = body && body.match(/--tex:([^;]+);/);
    return n + (m ? m[1].length : 0);
  }, 0);
  assert.ok(texBytes > 0 && texBytes < 40000, 'texture CSS payload bounded: ' + texBytes);
  assert.ok(!/\.png|\.jpg|\.svg["']/.test(HTML.match(/--tex:[^;]+;/g).join('')), 'no external image files referenced');
});
