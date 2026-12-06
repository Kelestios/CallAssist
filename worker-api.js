/* WO37 — CallAssist CALENDAR-OPENS scoreboard API for Cloudflare Workers + D1.
   Single global scoreboard: alias + calendar-open counts ONLY. The legacy shared-scripts
   surface (handoff content, script reads, publish, open-enrollment sessions, bearer tokens)
   is RETIRED: those routes answer 410 and no legacy row is ever read or written by this API.
   Legacy tables stay in the schema untouched (no production data deleted); the scoreboard
   starts FRESH in new score_* tables — no alias linking, no import of legacy rows.

   PRIVACY (server-side authority, strict allowlists):
   - Accepted request fields: username, code, eventId, scope. NOTHING else is read.
   - Stored: opaque internal account id, chosen public username (+ lowercase uniqueness
     key), SHA-256 verifier of the recovery code (never the raw code), session state
     (hashed cookie id + CSRF token + expiry), event ids + week bucket + timestamps.
   - Returned: alias, rank, opens, week window, CSRF token, session expiry, and the
     recovery code ONCE at claim. Never account ids, emails, names, calendar URLs,
     campaign/profile names, customer data, scripts or transcripts.
   - Identity = the session row ONLY (never a request field). No IPs/fingerprints as
     identity (IP is used solely for rate-limit keys). No email/OAuth.
   - Usernames: 3-24 chars [A-Za-z0-9_-], trimmed, case-insensitive uniqueness, fixed in
     v1. Email-like input is rejected — agents choose a NICKNAME, not a real name.
   - Recovery: claim mints a high-entropy code shown ONCE; only its SHA-256 is stored.
     An existing username requires its code on a new device; typing a claimed username
     alone never signs in or scores. Losing the code AND all active sessions = no
     automatic recovery (documented in-app).
   - Counting: one random eventId per deliberate calendar launch; atomic idempotent
     INSERT (event_id PK). Replays never increment. Calendar opens are NOT booked
     appointments; counts are client-reported — indicative, not for payroll.
   Logs: status codes and opaque error names only — never bodies, codes or secrets. */

import { pitchRouter } from './pitch-share.js';
// SECTION: helpers (Workers-native, dependency-free)
export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
export function randHex(bytes) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map(b => b.toString(16).padStart(2, '0')).join('');
}
/* constant-time-ish string compare (fixed-length hex digests; no early exit) */
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export function cookieVal(request, name) {
  const h = request.headers.get('cookie') || '';
  for (const part of h.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}
export async function rateLimit(db, key, max, windowMs) {
  const now = Date.now();
  const row = await db.prepare('SELECT window_start, count FROM rate_limits WHERE key=?').bind(key).first();
  if (!row || now - Number(row.window_start) >= windowMs) {
    await db.prepare('INSERT INTO rate_limits(key,window_start,count) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET window_start=?, count=1').bind(key, now, now).run();
    return true;
  }
  if (Number(row.count) >= max) return false;
  await db.prepare('UPDATE rate_limits SET count=count+1 WHERE key=?').bind(key).run();
  return true;
}
const jsonResp = (code, obj) => new Response(JSON.stringify(obj), {
  status: code, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
});
async function readJson(request, maxBytes = 4096) {
  const text = await request.text();
  if (text.length > maxBytes) { const e = new Error('payload-too-large'); e.code = 413; throw e; }
  if (!text) return null;
  try { return JSON.parse(text); } catch { throw new Error('invalid-json'); }
}

// SECTION: week — single global cutoff: Monday 00:00 Asia/Manila (UTC+8, no DST)
export const WEEK_TZ = 'Asia/Manila';
export const WEEK_OFFSET_MS = 8 * 3600000; // Manila is fixed UTC+8 (no DST)
export const WEEK_MS = 7 * 86400000;
/* epoch ms of the most recent Monday 00:00 Manila at-or-before `now` */
export function weekStart(now = Date.now()) {
  const m = new Date(now + WEEK_OFFSET_MS);
  const dayUTC = Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), m.getUTCDate());
  const dow = (new Date(dayUTC).getUTCDay() + 6) % 7; // Monday=0 .. Sunday=6
  return dayUTC - dow * 86400000 - WEEK_OFFSET_MS;
}

// SECTION: schema — legacy statements kept VERBATIM (retired, never read/written by the
// API; no production data deleted) + the fresh WO37 score_* tables. schema.sql parity.
export const SCHEMA_SQL = [
  `CREATE TABLE IF NOT EXISTS campaigns (key TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS scripts (id TEXT PRIMARY KEY, campaign_key TEXT NOT NULL REFERENCES campaigns(key), title TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS script_versions (
     id TEXT PRIMARY KEY, script_id TEXT NOT NULL REFERENCES scripts(id),
     campaign_key TEXT NOT NULL REFERENCES campaigns(key), content_hash TEXT NOT NULL,
     content TEXT NOT NULL, pii_flag INTEGER NOT NULL DEFAULT 0,
     shared INTEGER NOT NULL DEFAULT 0, agent_name TEXT,
     created_at INTEGER NOT NULL, UNIQUE (campaign_key, content_hash))`,
  `CREATE TABLE IF NOT EXISTS handoff_events (
     event_id TEXT PRIMARY KEY, lead_session_id TEXT NOT NULL,
     campaign_key TEXT NOT NULL REFERENCES campaigns(key),
     version_id TEXT REFERENCES script_versions(id),
     agent_id TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('recorded')),
     created_at INTEGER NOT NULL, UNIQUE (lead_session_id, campaign_key))`,
  `CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (
     id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, csrf TEXT NOT NULL,
     created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS leaderboard_entries (
     campaign_key TEXT NOT NULL, entry_key TEXT NOT NULL, week_start INTEGER NOT NULL,
     label TEXT NOT NULL, version_id TEXT, handoffs INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
     PRIMARY KEY (campaign_key, entry_key, week_start))`,
  `CREATE INDEX IF NOT EXISTS idx_events_version ON handoff_events(version_id)`,
  `CREATE INDEX IF NOT EXISTS idx_versions_campaign ON script_versions(campaign_key)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at)`,
  `CREATE INDEX IF NOT EXISTS idx_entries_week ON leaderboard_entries(campaign_key, week_start)`,
  /* WO37 scoreboard — fresh tables; nothing links to legacy rows. */
  `CREATE TABLE IF NOT EXISTS score_accounts (
     id TEXT PRIMARY KEY, username TEXT NOT NULL, username_key TEXT NOT NULL UNIQUE,
     code_hash TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS score_sessions (
     id TEXT PRIMARY KEY, account_id TEXT NOT NULL, csrf TEXT NOT NULL,
     created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS score_events (
     event_id TEXT PRIMARY KEY, account_id TEXT NOT NULL,
     week_start INTEGER NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_score_events_week ON score_events(week_start, account_id)`,
  `CREATE INDEX IF NOT EXISTS idx_score_events_account ON score_events(account_id)`,
  `CREATE INDEX IF NOT EXISTS idx_score_sessions_expiry ON score_sessions(expires_at)`
];
let schemaReady = false;
export async function ensureSchema(db) {
  if (schemaReady) return;
  for (const sql of SCHEMA_SQL) await db.prepare(sql).run();
  schemaReady = true;
}
export function _resetSchemaFlag() { schemaReady = false; }

// SECTION: identity — username normalization + recovery codes + score sessions
/* Documented charset: 3-24 chars of [A-Za-z0-9_-]. Trimmed server-side; uniqueness is
   case-insensitive (username_key = lowercase). '@' and '.' are outside the charset, so
   email-like aliases are rejected with a choose-a-nickname message. Fixed in v1. */
export const USERNAME_RE = /^[A-Za-z0-9_-]{3,24}$/;
export function normUsername(v) {
  const display = typeof v === 'string' ? v.trim() : '';
  if (!USERNAME_RE.test(display)) return null;
  return { display, key: display.toLowerCase() };
}
/* High-entropy recovery code: 24 chars from a 31-symbol unambiguous alphabet (~119 bits;
   no I/L/O/0/1), displayed in 6 groups of 4. Only SHA-256 of the normalized form is stored. */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function mintRecoveryCode() {
  const a = new Uint8Array(24);
  crypto.getRandomValues(a);
  const raw = [...a].map(b => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
  return raw.match(/.{4}/g).join('-');
}
export function normCode(v) {
  return typeof v === 'string' ? v.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
}
export const SCORE_COOKIE = 'ca_score';
export const SCORE_TTL_MS = 30 * 24 * 3600 * 1000; // 30 days, server-side expiry
function scoreSetCookie(sid, maxAgeSec, request) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return SCORE_COOKIE + '=' + sid + '; HttpOnly; SameSite=Lax; Path=/' + secure + '; Max-Age=' + maxAgeSec;
}
async function scoreSessionRow(db, sid) {
  if (!/^[a-f0-9]{64}$/.test(sid)) return null;
  const hash = await sha256Hex(sid);
  const row = await db.prepare('SELECT account_id, csrf, expires_at FROM score_sessions WHERE id=?').bind(hash).first();
  if (!row) return null;
  if (Number(row.expires_at) <= Date.now()) {
    await db.prepare('DELETE FROM score_sessions WHERE id=?').bind(hash).run();
    return null;
  }
  return row;
}
/* The scoring account is derived ONLY from the session row — never from a request field. */
export async function scoreAuth(request, env) {
  const sid = cookieVal(request, SCORE_COOKIE);
  if (!sid) return { err: 'no-session' };
  const s = await scoreSessionRow(env.DB, sid);
  if (!s) return { err: 'session-invalid' };
  return { accountId: s.account_id, csrf: s.csrf, sid };
}
export function scoreCsrfOk(request, auth) {
  return request.headers.get('x-csrf-token') === auth.csrf;
}
async function newScoreSession(db, accountId, request) {
  const now = Date.now(), expires = now + SCORE_TTL_MS;
  const sid = randHex(32), csrf = randHex(24);
  await db.prepare('DELETE FROM score_sessions WHERE expires_at<?').bind(now).run();
  await db.prepare('INSERT INTO score_sessions(id,account_id,csrf,created_at,expires_at) VALUES(?,?,?,?,?)')
    .bind(await sha256Hex(sid), accountId, csrf, now, expires).run();
  return { sid, csrf, expires };
}

// SECTION: handlers — claim / signin / signout / me
/* POST /api/score/claim {username} — claim a unique public nickname. Mints the account
   (opaque internal id), a high-entropy recovery code shown ONCE, and a session. Only the
   SHA-256 verifier of the code is stored. Taken username → 409 (never signs anyone in). */
async function hClaim(request, env) {
  const db = env.DB;
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  if (!(await rateLimit(db, 'sb-claim:' + ip, 5, 60000))) return jsonResp(429, { error: 'rate-limited' });
  let body;
  try { body = await readJson(request); } catch (e) { return jsonResp(e.code === 413 ? 413 : 400, { error: e.message }); }
  const u = normUsername(body && body.username);
  if (!u) return jsonResp(400, { error: 'username-invalid' }); // client: choose a nickname, not an email/real name
  const code = mintRecoveryCode();
  const now = Date.now();
  const accountId = 'a' + randHex(16);
  try {
    await db.prepare('INSERT INTO score_accounts(id,username,username_key,code_hash,created_at) VALUES(?,?,?,?,?)')
      .bind(accountId, u.display, u.key, await sha256Hex(normCode(code)), now).run();
  } catch (e) {
    return jsonResp(409, { error: 'username-taken' }); // UNIQUE(username_key) — case-insensitive
  }
  let s;
  try { s = await newScoreSession(db, accountId, request); } catch (e) { return jsonResp(500, { error: 'write-failed' }); }
  const resp = jsonResp(200, { username: u.display, recoveryCode: code, csrfToken: s.csrf, expiresAt: s.expires });
  resp.headers.append('Set-Cookie', scoreSetCookie(s.sid, Math.floor(SCORE_TTL_MS / 1000), request));
  return resp;
}

/* POST /api/score/signin {username, code} — an existing username REQUIRES its recovery
   code (new device). Typing a claimed username alone never signs in or scores. Same
   username + code recovers the same account and score. Failures are opaque. */
async function hSignin(request, env) {
  const db = env.DB;
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  if (!(await rateLimit(db, 'sb-signin:' + ip, 10, 60000))) return jsonResp(429, { error: 'rate-limited' });
  let body;
  try { body = await readJson(request); } catch (e) { return jsonResp(e.code === 413 ? 413 : 400, { error: e.message }); }
  const u = normUsername(body && body.username);
  const code = normCode(body && body.code);
  if (!u || !/^[A-Z0-9]{24}$/.test(code)) return jsonResp(401, { error: 'signin-failed' });
  const acct = await db.prepare('SELECT id, username, code_hash FROM score_accounts WHERE username_key=?').bind(u.key).first();
  if (!acct) return jsonResp(401, { error: 'signin-failed' });
  if (!safeEqual(await sha256Hex(code), acct.code_hash)) return jsonResp(401, { error: 'signin-failed' });
  let s;
  try { s = await newScoreSession(db, acct.id, request); } catch (e) { return jsonResp(500, { error: 'write-failed' }); }
  const resp = jsonResp(200, { username: acct.username, csrfToken: s.csrf, expiresAt: s.expires });
  resp.headers.append('Set-Cookie', scoreSetCookie(s.sid, Math.floor(SCORE_TTL_MS / 1000), request));
  return resp;
}

/* POST /api/score/signout — session + CSRF; deletes the row, clears the cookie. */
async function hSignout(request, env) {
  const auth = await scoreAuth(request, env);
  if (auth.err) return jsonResp(401, { error: auth.err });
  if (!scoreCsrfOk(request, auth)) return jsonResp(403, { error: 'csrf-rejected' });
  await env.DB.prepare('DELETE FROM score_sessions WHERE id=?').bind(await sha256Hex(auth.sid)).run();
  const resp = jsonResp(200, { status: 'signed-out' });
  resp.headers.append('Set-Cookie', scoreSetCookie('', 0, request));
  return resp;
}

/* GET /api/score/me — session identity + CSRF (memory-only on the client). */
async function hMe(request, env) {
  const auth = await scoreAuth(request, env);
  if (auth.err) return jsonResp(401, { error: auth.err });
  const acct = await env.DB.prepare('SELECT username FROM score_accounts WHERE id=?').bind(auth.accountId).first();
  if (!acct) return jsonResp(401, { error: 'session-invalid' });
  const s = await scoreSessionRow(env.DB, auth.sid);
  return jsonResp(200, { username: acct.username, csrfToken: auth.csrf, expiresAt: Number(s.expires_at) });
}

// SECTION: handlers — open (idempotent +1) / board / rank
export const EVENT_RE = /^[A-Za-z0-9_-]{8,64}$/;
/* POST /api/score/open {eventId} — ONE point per deliberate calendar launch. The account
   comes from the session ONLY. Atomic idempotent write: event_id is the PK, so retries
   with the SAME id never increment; a later deliberate open sends a NEW id and counts.
   No content of any kind is accepted or stored. */
async function hOpen(request, env) {
  const db = env.DB;
  const auth = await scoreAuth(request, env);
  if (auth.err) return jsonResp(401, { error: auth.err });
  if (!scoreCsrfOk(request, auth)) return jsonResp(403, { error: 'csrf-rejected' });
  if (!(await rateLimit(db, 'sb-open:' + auth.accountId, 60, 60000))) return jsonResp(429, { error: 'rate-limited' });
  let body;
  try { body = await readJson(request); } catch (e) { return jsonResp(e.code === 413 ? 413 : 400, { error: e.message }); }
  const eventId = body && typeof body.eventId === 'string' ? body.eventId : '';
  if (!EVENT_RE.test(eventId)) return jsonResp(400, { error: 'eventId-invalid' });
  const now = Date.now(), ws = weekStart(now);
  let ins;
  try {
    ins = await db.prepare('INSERT INTO score_events(event_id,account_id,week_start,created_at) VALUES(?,?,?,?) ON CONFLICT(event_id) DO NOTHING')
      .bind(eventId, auth.accountId, ws, now).run();
  } catch (e) { return jsonResp(500, { error: 'write-failed' }); }
  const counted = !!(ins && ins.meta && Number(ins.meta.changes) > 0);
  const allOpens = Number((await db.prepare('SELECT COUNT(*) c FROM score_events WHERE account_id=?').bind(auth.accountId).first()).c);
  const weekOpens = Number((await db.prepare('SELECT COUNT(*) c FROM score_events WHERE account_id=? AND week_start=?').bind(auth.accountId, ws).first()).c);
  return jsonResp(200, { counted, weekOpens, allOpens });
}

/* Stable tie rule (documented): more opens first; ties → earlier account creation first;
   then lowercase username ascending. Ranks are sequential positions after that sort. */
const BOARD_ORDER = 'opens DESC, a.created_at ASC, a.username_key ASC';
async function boardRows(db, scope, ws) {
  const where = scope === 'week' ? 'WHERE e.week_start=?' : '';
  const sql = `SELECT a.username, COUNT(e.event_id) opens FROM score_events e
     JOIN score_accounts a ON a.id=e.account_id ${where}
     GROUP BY a.id ORDER BY ${BOARD_ORDER} LIMIT 100`;
  const stmt = db.prepare(sql);
  return (await (scope === 'week' ? stmt.bind(ws) : stmt).all()).results;
}
/* GET /api/score/board?scope=week|all — PUBLIC read: alias + rank + opens only. */
async function hBoard(request, env) {
  const db = env.DB;
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  if (!(await rateLimit(db, 'sb-board:' + ip, 120, 60000))) return jsonResp(429, { error: 'rate-limited' });
  const scope = new URL(request.url).searchParams.get('scope') || 'week';
  if (scope !== 'week' && scope !== 'all') return jsonResp(400, { error: 'scope-invalid' });
  const ws = weekStart();
  const rows = await boardRows(db, scope, ws);
  const items = rows.map((r, i) => ({ alias: r.username, rank: i + 1, opens: Number(r.opens) }));
  return jsonResp(200, { scope, cutoff: 'Monday 00:00 Asia/Manila', weekStart: ws, weekEnd: ws + WEEK_MS, total: items.length, items });
}

/* GET /api/score/rank — session-only "Your Rank": own opens + position in BOTH scopes.
   rank null = unranked (no opens in that scope). Never exposes the account id. */
async function hRank(request, env) {
  const db = env.DB;
  const auth = await scoreAuth(request, env);
  if (auth.err) return jsonResp(401, { error: auth.err });
  const acct = await db.prepare('SELECT username, created_at, username_key FROM score_accounts WHERE id=?').bind(auth.accountId).first();
  if (!acct) return jsonResp(401, { error: 'session-invalid' });
  const ws = weekStart();
  const one = async (scope) => {
    const where = scope === 'week' ? 'AND week_start=?' : '';
    const bindArgs = scope === 'week' ? [auth.accountId, ws] : [auth.accountId];
    const opens = Number((await db.prepare(`SELECT COUNT(*) c FROM score_events WHERE account_id=? ${where}`).bind(...bindArgs).first()).c);
    if (!opens) return { opens: 0, rank: null };
    const w2 = scope === 'week' ? 'WHERE week_start=?' : '';
    const ahead = await db.prepare(
      `WITH t AS (SELECT account_id, COUNT(*) opens FROM score_events ${w2} GROUP BY account_id)
       SELECT COUNT(*) c FROM t JOIN score_accounts a ON a.id=t.account_id
       WHERE t.opens>? OR (t.opens=? AND (a.created_at<? OR (a.created_at=? AND a.username_key<?)))`
    );
    const args = scope === 'week' ? [ws, opens, opens, acct.created_at, acct.created_at, acct.username_key] : [opens, opens, acct.created_at, acct.created_at, acct.username_key];
    const rank = 1 + Number((await ahead.bind(...args).first()).c);
    return { opens, rank };
  };
  return jsonResp(200, { username: acct.username, week: await one('week'), all: await one('all') });
}

// SECTION: router — same-origin /api/*; legacy routes are 410 Gone.
const RETIRED = ['/api/handoff', '/api/leaderboard', '/api/script', '/api/publish', '/api/auth/login', '/api/auth/logout', '/api/auth/me'];
export async function apiRouter(request, env) {
  try {
    if (!env || !env.DB) return jsonResp(503, { error: 'db-unconfigured' });
    // WO38 has an explicit migration and fail-closed feature gate, independent of scores.
    if (new URL(request.url).pathname.startsWith('/api/pitch/')) {
      return await pitchRouter(request, env, { scoreAuth, scoreCsrfOk, randHex, rateLimit });
    }
    await ensureSchema(env.DB);
    const path = new URL(request.url).pathname.replace(/\/+$/, '');
    const m = request.method;
    const allow = (meth, fn) => m === meth ? fn(request, env) : jsonResp(405, { error: 'method-not-allowed' });
    if (RETIRED.includes(path)) return jsonResp(410, { error: 'retired' }); // no legacy reads/writes, ever
    if (path === '/api/score/claim') return allow('POST', hClaim);
    if (path === '/api/score/signin') return allow('POST', hSignin);
    if (path === '/api/score/signout') return allow('POST', hSignout);
    if (path === '/api/score/me') return allow('GET', hMe);
    if (path === '/api/score/open') return allow('POST', hOpen);
    if (path === '/api/score/board') return allow('GET', hBoard);
    if (path === '/api/score/rank') return allow('GET', hRank);
    return jsonResp(404, { error: 'not-found' });
  } catch (e) {
    return jsonResp(500, { error: 'internal' }); // opaque: never leak bodies or internals
  }
}
