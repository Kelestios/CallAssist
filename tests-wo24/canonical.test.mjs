/* WO37 canonical tests: the scoreboard's pure primitives — Manila Monday week boundary,
   username normalization (documented charset, email-like rejection), recovery-code
   mint/normalize, constant-time compare, event-id shape. (The retired shared-scripts
   allowlist/hash/PII helpers are gone with the directory; local mindSan/sanitizeProfile
   remain in index.html and are covered by the frontend suite.) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { weekStart, WEEK_TZ, WEEK_OFFSET_MS, WEEK_MS, normUsername, mintRecoveryCode, normCode, safeEqual, EVENT_RE, USERNAME_RE } from '../worker-api.js';

test('week: single global cutoff Monday 00:00 Asia/Manila (fixed UTC+8, no DST)', () => {
  assert.equal(WEEK_TZ, 'Asia/Manila');
  assert.equal(WEEK_OFFSET_MS, 8 * 3600000);
  // Mon 2026-12-07 00:00 Manila = Sun 2026-12-06 16:00 UTC
  const boundary = Date.UTC(2026, 11, 6, 16, 0, 0);
  assert.equal(weekStart(boundary), boundary); // exactly at the cutoff
  assert.equal(weekStart(boundary - 1), boundary - WEEK_MS); // 1ms before → previous Monday
  assert.equal(weekStart(boundary + 1), boundary);
  // Sunday 23:59 Manila still belongs to the week that started the previous Monday
  assert.equal(weekStart(Date.UTC(2026, 11, 6, 15, 59, 59)), Date.UTC(2026, 11, 6, 16) - WEEK_MS);
  // mid-week and year edges
  assert.equal(weekStart(Date.UTC(2026, 11, 9, 3, 0, 0)), boundary); // Wed
  assert.equal(weekStart(Date.UTC(2027, 0, 1, 0, 0, 0)), Date.UTC(2026, 11, 27, 16)); // Fri Jan 1 08:00 Manila → Mon Dec 28 00:00 Manila
  // every returned boundary is a Monday 00:00 Manila
  for (let i = 0; i < 40; i++) {
    const t = Date.UTC(2026, 10, 1) + i * 37 * 3600000;
    const ws = weekStart(t);
    assert.ok(ws <= t && t - ws < WEEK_MS);
    const m = new Date(ws + WEEK_OFFSET_MS);
    assert.equal(m.getUTCDay(), 1); // Monday
    assert.equal(m.getUTCHours(), 0); assert.equal(m.getUTCMinutes(), 0);
  }
});

test('username: trim + documented charset [A-Za-z0-9_-]{3,24}; case-insensitive key; email-like rejected', () => {
  assert.deepEqual(normUsername('  SolarSam  '), { display: 'SolarSam', key: 'solarsam' });
  assert.deepEqual(normUsername('ABC'), { display: 'ABC', key: 'abc' });
  assert.equal(normUsername('ABC').key, normUsername('abc').key); // case-insensitive uniqueness
  assert.equal(normUsername('ab'), null); // too short
  assert.equal(normUsername('x'.repeat(25)), null); // too long
  assert.equal(normUsername('has space'), null);
  assert.equal(normUsername('user@example.com'), null); // email-like
  assert.equal(normUsername('first.last'), null); // dots outside charset
  assert.equal(normUsername('naïve'), null); // non-ASCII
  assert.equal(normUsername(''), null);
  assert.equal(normUsername(null), null);
  assert.equal(normUsername(42), null);
  assert.ok(USERNAME_RE.test('a_b-c9'));
});

test('recovery code: 24 unambiguous symbols (~119 bits), grouped display, normalize strips dashes/case', () => {
  const c = mintRecoveryCode();
  assert.match(c, /^[A-HJ-KM-NP-Z2-9]{4}(-[A-HJ-KM-NP-Z2-9]{4}){5}$/);
  const raw = normCode(c);
  assert.equal(raw.length, 24);
  assert.equal(normCode(c.toLowerCase()), raw); // case-insensitive
  assert.equal(normCode(c.replace(/-/g, ' ')), raw); // separators ignored
  const codes = new Set(Array.from({ length: 200 }, () => normCode(mintRecoveryCode())));
  assert.equal(codes.size, 200); // high entropy, no collisions in sample
});

test('safeEqual + event id shape', () => {
  assert.equal(safeEqual('abc123', 'abc123'), true);
  assert.equal(safeEqual('abc123', 'abc124'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
  assert.equal(safeEqual(null, 'x'), false);
  assert.ok(EVENT_RE.test('e1a2b3c4d5e6f7a8b9c0d1e2'));
  assert.ok(!EVENT_RE.test('short'));
  assert.ok(!EVENT_RE.test('x'.repeat(65)));
  assert.ok(!EVENT_RE.test('has space123'));
});