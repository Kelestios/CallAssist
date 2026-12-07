/* WO25 REAL-browser check: How-to❓ opens a blob: PDF tab with the embedded guide;
   footer order; blocked-popup fallback. Run: node tests-wo25/howto-browser.mjs [chrome] */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.argv[2] || '/opt/playwright-browsers/chromium-1209/chrome-linux64/chrome';
let pass = 0, fail = 0; const fails = [];
const ok = (n, c) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; fails.push(n); console.log('FAIL ' + n); } };
const wait = ms => new Promise(r => setTimeout(r, ms));

const server = spawn('node', ['server/local.mjs'], { cwd: root, env: { ...process.env, PORT: '8000', LIBSQL_URL: 'file:/tmp/qwenwork/wo25-browser.db' }, stdio: 'ignore' });
await wait(1200);
const browser = await chromium.launch({ headless: true, executablePath: EXE, args: ['--no-sandbox'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext|autoplay|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
  await page.goto('http://localhost:8000/', { waitUntil: 'load' });
  await wait(500);
  await page.evaluate(() => { store.set('introSeen', true); document.getElementById('gSkip').click(); });
  await wait(500);
  await page.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; });

  ok('footer order Quick intro → How-to❓ → Terms → Support', await page.evaluate(() => {
    const ids = [...document.querySelectorAll('#keys > button')].map(b => b.id);
    return JSON.stringify(ids.slice(-4)) === JSON.stringify(['btnIntro', 'btnFeatures', 'btnTerms', 'credit']) &&
      document.getElementById('btnFeatures').textContent === 'How-to❓';
  }));

  const newTabP = ctx.waitForEvent('page', { timeout: 8000 });
  await page.evaluate(() => document.getElementById('btnFeatures').click());
  const tab = await newTabP;
  await wait(1500);
  ok('How-to opens a blob: tab', tab.url().startsWith('blob:'));
  const pdfInfo = await tab.evaluate(async () => {
    const r = await fetch(location.href);
    const b = await r.arrayBuffer();
    const head = new TextDecoder().decode(b.slice(0, 8));
    return { type: r.headers.get('content-type'), size: b.byteLength, head };
  }).catch(e => ({ err: String(e) }));
  ok('tab content is the embedded PDF (application/pdf, %PDF header, >500KB)',
    pdfInfo.type === 'application/pdf' && pdfInfo.head.startsWith('%PDF-') && pdfInfo.size > 500000);
  await tab.screenshot({ path: path.join(root, 'tests-wo25', 'howto-pdf-tab.png') }).catch(() => {});
  await tab.close();

  // blocked popup fallback: override window.open then click
  await page.evaluate(() => { window.open = () => null; });
  await page.evaluate(() => document.getElementById('btnFeatures').click());
  await wait(600);
  ok('blocked popup → in-desk fallback with PDF iframe', await page.evaluate(() =>
    !document.getElementById('howtoGuide').hidden && document.getElementById('howtoFrame').src.startsWith('blob:')));
  await page.screenshot({ path: path.join(root, 'tests-wo25', 'howto-fallback.png') });
  await page.keyboard.press('Escape');
  await wait(200);
  ok('Esc closes the fallback', await page.evaluate(() => document.getElementById('howtoGuide').hidden));
  ok('zero page/console errors', errors.length === 0);
  if (errors.length) console.log(errors.join('\n'));
  await page.screenshot({ path: path.join(root, 'tests-wo25', 'howto-footer.png') });
} finally {
  await browser.close();
  server.kill();
}
console.log(`\n${pass} passed, ${fail} failed`);
if (fails.length) console.log('FAILED: ' + fails.join(' | '));
process.exit(fail ? 1 : 0);