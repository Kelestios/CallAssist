/* WO24 canonical extraction / hashing / PII tests. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractReusable, contentHash, canonicalJSON, piiFlags, titleSlug } from '../api/_lib/canonical.js';

const RAW = {
  script: [{ tag: '01', short: 'HOOK', title: 'Opener', next: 'REASON', coach: 'c', blocks: [{ title: 'B', lines: [{ t: 'Hi [NAME], about [ADDRESS] {{WAIT}}', cue: 'WAIT' }], phrases: ['p'], note: 'n', branches: [{ k: 'yes', label: 'IF YES', say: ['r'] }] }] }],
  obj: [{ id: 'o1', cat: 'quick', em: '🚫', title: 'Not interested', cues: ['not interested'], kw: ['busy'], say: ['Reply {{SLOW}}'], next: 'n', branches: [] }],
  cats: { quick: { em: '⚡', name: 'QUICK', sub: 's', c: '#fff', cd: '#000', bg: '#eee', g: 'grad' } },
  // customer / private / unrelated data that must NEVER be extracted:
  company: { name: 'Acme', phone: '555-1234' }, settings: { agent: 'Joe' }, calendar: { ghlId: 'X' },
  lead: { name: 'Real Customer', phone: '+15559999' }, pins: ['o1'], pivPins: ['o1'], shift: { days: {} }, views: []
};

test('extraction is an explicit allowlist — no customer/private/unrelated data', () => {
  const c = extractReusable(RAW);
  const s = JSON.stringify(c);
  assert.equal(c.schema, 'callassist-reusable-v1');
  for (const banned of ['Real Customer', '+15559999', 'Acme', '555-1234', 'ghlId', 'pivPins', 'shift', 'views', '"id"'])
    assert.ok(!s.includes(banned), banned);
  assert.ok(s.includes('[NAME]') && s.includes('[ADDRESS]') && s.includes('{{WAIT}}') && s.includes('{{SLOW}}')); // placeholders preserved
  assert.equal(c.obj[0].id, undefined); // internal ids stripped
  assert.equal(c.cats.quick.c, undefined); // runtime colors stripped
});

test('hash is stable, order-sensitive, key-order-insensitive', () => {
  const a = extractReusable(RAW), b = extractReusable(JSON.parse(JSON.stringify(RAW)));
  assert.equal(contentHash(a), contentHash(b));
  const reordered = { cats: a.cats, obj: a.obj, script: a.script, schema: a.schema };
  assert.equal(contentHash(a), contentHash(reordered)); // canonical sorts keys
  const edited = JSON.parse(JSON.stringify(a)); edited.script[0].blocks[0].lines[0].t = 'Different line';
  assert.notEqual(contentHash(a), contentHash(edited));
  const swapped = JSON.parse(JSON.stringify(a)); swapped.obj.push({ ...swapped.obj[0], title: 'Second' });
  const swapped2 = JSON.parse(JSON.stringify(swapped)); swapped2.obj.reverse();
  assert.notEqual(contentHash(swapped), contentHash(swapped2)); // array order is meaningful
});

test('PII heuristics flag emails/phones/addresses but pass placeholders', () => {
  assert.deepEqual(piiFlags(extractReusable(RAW)), []);
  const dirty = extractReusable({ script: [{ blocks: [{ lines: [{ t: 'call john@real.com or +1 (555) 987-6543 at 123 Main Street' }] }] }], obj: [], cats: {} });
  const f = piiFlags(dirty);
  assert.ok(f.includes('email-like') && f.includes('phone-like') && f.includes('address-like'));
});

test('limits and slug', () => {
  const big = { script: Array.from({ length: 100 }, () => ({ blocks: [] })), obj: [], cats: {} };
  assert.equal(extractReusable(big).script.length, 30);
  assert.equal(titleSlug('My Script!! v2'), 'my-script-v2');
  assert.equal(canonicalJSON({ b: 1, a: [2, 1] }), '{"a":[2,1],"b":1}');
});