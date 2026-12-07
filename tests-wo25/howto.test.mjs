/* WO25: How-to❓ button (repurposed Features) + footer order + embedded PDF guide. */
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

function boot(openBlocked) {
  const dom = new JSDOM(HTML, { url: 'http://localhost:8000/', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) {
      w.fetch = () => Promise.reject(new Error('network mocked'));
      w.Element.prototype.scrollTo = function () {};
      w.Element.prototype.scrollIntoView = function () {};
      w.HTMLMediaElement.prototype.play = () => Promise.resolve();
      w.HTMLMediaElement.prototype.pause = () => {};
      w.__blobs = [];
      w.URL.createObjectURL = b => { w.__blobs.push(b); return 'blob:http://localhost:8000/mock-' + w.__blobs.length; };
      w.URL.revokeObjectURL = () => {};
      w.__opened = [];
      w.open = url => { if (openBlocked) return null; const win = { opener: {}, location: {} }; w.__opened.push({ url, win }); return win; };
    } });
  const w = dom.window;
  w.document.getElementById('gSkip').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  windows.push(w);
  return w;
}
const click = (w, sel) => w.document.querySelector(sel).dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

test('footer order: Quick intro → How-to❓ → Terms → Support', () => {
  const w = boot(false);
  const ids = [...w.document.querySelectorAll('#keys > button')].map(b => b.id);
  const tail = ids.slice(-4);
  assert.equal(JSON.stringify(tail), JSON.stringify(['btnIntro', 'btnFeatures', 'btnTerms', 'credit']));
  assert.equal(w.document.getElementById('btnFeatures').textContent, 'How-to❓');
  assert.equal(w.document.getElementById('btnFeatures').getAttribute('aria-controls'), null);
});

test('Features modal is gone; intro and terms popups still work', () => {
  const w = boot(false);
  assert.equal(w.document.getElementById('featPop'), null);
  assert.equal(w.eval('typeof showFeatures'), 'undefined');
  click(w, '#btnIntro');
  assert.equal(w.document.getElementById('intro').hidden, false);
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(w.document.getElementById('intro').hidden, true);
  click(w, '#btnTerms');
  assert.equal(w.document.getElementById('termsPop').hidden, false);
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(w.document.getElementById('termsPop').hidden, true);
});

test('How-to opens a blob PDF tab with the embedded guide bytes; opener detached', async () => {
  const w = boot(false);
  click(w, '#btnFeatures');
  await wait(30);
  assert.equal(w.__opened.length, 1);
  assert.ok(w.__opened[0].url.startsWith('blob:'));
  assert.equal(w.__blobs.length, 1);
  assert.equal(w.__blobs[0].type, 'application/pdf');
  const buf = await new Promise(res => { const fr = new w.FileReader(); fr.onload = () => res(Buffer.from(fr.result)); fr.readAsArrayBuffer(w.__blobs[0]); });
  assert.equal(buf.slice(0, 5).toString(), '%PDF-');
  const expected = Buffer.from(w.eval('HOWTO_PDF_B64'), 'base64');
  assert.ok(buf.equals(expected));
  assert.ok(buf.length > 500000); // the real guide, not a stub
  assert.equal(w.__opened[0].win.opener, null);
  // second click reuses the same object URL (no duplicate blobs)
  click(w, '#btnFeatures');
  assert.equal(w.__blobs.length, 1);
  assert.equal(w.__opened.length, 2);
});

test('blocked popup: in-desk fallback iframe with the PDF; Esc and backdrop close it', async () => {
  const w = boot(true);
  click(w, '#btnFeatures');
  await wait(30);
  const o = w.document.getElementById('howtoGuide');
  assert.equal(o.hidden, false);
  assert.ok(w.document.getElementById('howtoFrame').src.startsWith('blob:'));
  assert.ok([...w.document.querySelectorAll('.toast')].some(t => /blocked/i.test(t.textContent)));
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(o.hidden, true);
  click(w, '#btnFeatures');
  o.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.equal(o.hidden, true);
});

test('embedded PDF is the recompressed 8-page guide (size-bounded)', () => {
  const w = boot(false);
  const b64 = w.eval('HOWTO_PDF_B64');
  const buf = Buffer.from(b64, 'base64');
  assert.equal(buf.slice(0, 5).toString(), '%PDF-');
  assert.ok(buf.length < 1600000, 'embedded PDF stays under 1.6 MB');
  assert.ok((buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length >= 8);
});

test('regressions: decks, export shape, F2 pins, live guide untouched', () => {
  const w = boot(false);
  assert.equal(w.eval('OBJ.length'), 24);
  w.eval("activate('builtin')");
  assert.equal(w.eval('SCRIPT.length'), 9);
  assert.equal(w.eval('OBJ.length'), 50);
  const keys = Object.keys(JSON.parse(w.eval('JSON.stringify(fullProfile())'))).sort();
  assert.ok(keys.includes('pivOrd') && keys.includes('pins') && !keys.some(k => /howto|pdf/i.test(k)));
  const pins = w.eval('S.pins.length');
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
  assert.equal(w.eval('S.pins.length'), pins);
  assert.ok(w.document.getElementById('btnLiveGuide'));
  assert.equal(typeof w.eval('liveGuide'), 'function');
});