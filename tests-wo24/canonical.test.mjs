/* WO32 canonical extraction / hashing / PII tests (worker-api.js, v2 allowlist incl mind). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractReusable, contentHash, canonicalJSON, piiFlags, titleSlug, mindSan, hasContent } from '../worker-api.js';

const RAW = {
  script: [{ tag: '01', short: 'HOOK', title: 'Opener', next: 'REASON', coach: 'c', blocks: [{ title: 'B', lines: [{ t: 'Hi [NAME], about [ADDRESS] {{WAIT}}', cue: 'WAIT' }], phrases: ['p'], note: 'n', branches: [{ k: 'yes', label: 'IF YES', say: ['r'] }] }] }],
  obj: [{ id: 'o1', cat: 'quick', em: '🚫', title: 'Not interested', cues: ['not interested'], kw: ['busy'], say: ['Reply {{SLOW}}'], next: 'n', branches: [] }],
  cats: { quick: { em: '⚡', name: 'QUICK', sub: 's', c: '#fff', cd: '#000', bg: '#eee', g: 'grad' } },
  mind: [{ t: 'INTEREST', h: 0, lines: [{ t: 'Are you the homeowner at [ADDRESS]?', cue: 'OPEN LOOP' }] }],
  // customer / private / unrelated data that must NEVER be extracted:
  company: { name: 'Acme', phone: '555-1234' }, settings: { agent: 'Joe' }, calendar: { ghlId: 'X' },
  lead: { name: 'Real Customer', phone: '+15559999' }, pins: ['o1'], pivPins: ['o1'], shift: { days: {} }, views: []
};

test('extraction is an explicit allowlist — no customer/private/unrelated data', () => {
  const c = extractReusable(RAW);
  const s = JSON.stringify(c);
  assert.equal(c.schema, 'callassist-reusable-v2');
  for (const banned of ['Real Customer', '+15559999', 'Acme', '555-1234', 'ghlId', 'pivPins', 'shift', 'views', '"id"', 'agentName'])
    assert.ok(!s.includes(banned), banned);
  assert.ok(s.includes('[NAME]') && s.includes('[ADDRESS]') && s.includes('{{WAIT}}') && s.includes('{{SLOW}}'));
  assert.equal(c.obj[0].id, undefined);
  assert.equal(c.cats.quick.c, undefined);
  assert.equal(c.mind.length, 1); // mind IS allowlisted (consented)
  assert.equal(c.mind[0].t, 'INTEREST');
});

test('mind sanitization caps + shape (same rules as desk mindSan)', () => {
  assert.equal(mindSan(null), null);
  assert.equal(mindSan([]), null);
  const m = mindSan([{ t: 'X'.repeat(40), h: 999, lines: ['plain', { t: 'obj', cue: 'C' }, '', { t: '  ' }] },
    ...Array.from({ length: 15 }, (_, i) => ({ t: 'T' + i, h: -5, lines: Array.from({ length: 40 }, (_, k) => ({ t: 'l' + k })) })),
    { t: '  ', h: 0 }, { h: 1 }]);
  assert.equal(m.length, 12);
  assert.equal(m[0].t.length, 24); assert.equal(m[0].h, 360); assert.equal(m[1].h, 0);
  assert.equal(m[0].lines.length, 2); assert.equal(m[1].lines.length, 30);
});

test('consented parts: absent parts extract empty; hasContent reflects presence', () => {
  const onlyObj = extractReusable({ obj: RAW.obj, cats: RAW.cats });
  assert.equal(onlyObj.script.length, 0); assert.equal(onlyObj.mind, null);
  assert.ok(hasContent(onlyObj));
  const empty = extractReusable({});
  assert.ok(!hasContent(empty));
  assert.equal(extractReusable(null), null);
});

test('hash is stable, order-sensitive, key-order-insensitive (async Web Crypto)', async () => {
  const a = extractReusable(RAW), b = extractReusable(JSON.parse(JSON.stringify(RAW)));
  assert.equal(await contentHash(a), await contentHash(b));
  const reordered = { mind: a.mind, cats: a.cats, obj: a.obj, script: a.script, schema: a.schema };
  assert.equal(await contentHash(a), await contentHash(reordered));
  const edited = JSON.parse(JSON.stringify(a)); edited.script[0].blocks[0].lines[0].t = 'Different line';
  assert.notEqual(await contentHash(a), await contentHash(edited));
  const swapped = JSON.parse(JSON.stringify(a)); swapped.obj.push({ ...swapped.obj[0], title: 'Second' });
  const swapped2 = JSON.parse(JSON.stringify(swapped)); swapped2.obj.reverse();
  assert.notEqual(await contentHash(swapped), await contentHash(swapped2));
});

test('PII heuristics flag emails/phones/addresses but pass placeholders (incl mind)', () => {
  assert.deepEqual(piiFlags(extractReusable(RAW)), []);
  const dirty = extractReusable({ script: [{ blocks: [{ lines: [{ t: 'call john@real.com or +1 (555) 987-6543 at 123 Main Street' }] }] }], obj: [], cats: {} });
  const f = piiFlags(dirty);
  assert.ok(f.includes('email-like') && f.includes('phone-like') && f.includes('address-like'));
  const mindDirty = extractReusable({ mind: [{ t: 'T', h: 0, lines: [{ t: 'email jane@doe.com' }] }] });
  assert.ok(piiFlags(mindDirty).includes('email-like'));
});

test('limits and slug', () => {
  const big = { script: Array.from({ length: 100 }, () => ({ blocks: [] })), obj: [], cats: {} };
  assert.equal(extractReusable(big).script.length, 30);
  assert.equal(titleSlug('My Script!! v2'), 'my-script-v2');
  assert.equal(canonicalJSON({ b: 1, a: [2, 1] }), '{"a":[2,1],"b":1}');
});