/* WO32 — CallAssist shared-scripts API for Cloudflare Workers + D1.
   Merge-ready: paste this whole file into the existing callassist Worker (module worker),
   then at the TOP of its fetch handler, before the static fallback, add:
     const url = new URL(request.url);
     if (url.pathname.startsWith('/api/')) return apiRouter(request, env);
    Bindings required: D1 database as `DB` (run schema.sql once in the D1 console; the router
    also self-ensures the schema), secret AGENT_TOKENS="agentId:token,..." (legacy writes).
    WO33 sessions: open one-click enrollment needs NO secret; optional INVITE_CODES=
    "agentId:code,..." maps a code to an admin-chosen identity.
    No Pastebin, no Turso, no external service: content lives in D1 script_versions.content.

   PRIVACY (server-side authority): ONLY the allowlisted reusable template parts below are
   ever stored — assembly script, objections+categories, prospect mind tiles, and (with
   explicit consent) the agent's display name. Customer answers, company, settings, calendar,
   pins, curation, views, shift and internal ids are NEVER extracted. The client sends only
   the parts the agent consented to in the booking preflight; an empty content object records
   an opaque handoff credit with NO content and NO version row.
   Metric honesty: "Booking handoffs" = accepted browser handoff INITIATIONS, not confirmed
   bookings; client-reported events can be fabricated by a token holder — not for payroll.
   Logs: status codes and opaque error names only — never bodies or customer values. */

// SECTION: canonical — allowlisted reusable-content extraction (v2 adds mind), hashing, PII
export const LIMITS = { maxBytes: 200 * 1024, maxStages: 30, maxObjs: 300, maxStr: 4000, maxArr: 100, maxTiles: 12, maxLines: 30 };

const str = (v, max = LIMITS.maxStr) => typeof v === 'string' ? v.slice(0, max) : '';
const arr = (v, max = LIMITS.maxArr) => Array.isArray(v) ? v.slice(0, max) : [];

/* Prospect mind tiles — same shape rules as the desk's mindSan (WO30). */
export function mindSan(v) {
  if (!Array.isArray(v) || !v.length) return null;
  const lines = x => arr(x, LIMITS.maxLines).map(l => typeof l === 'string' ? { t: str(l), cue: '' }
    : (l && typeof l === 'object') ? { t: str(l.t), cue: str(l.cue, 120) } : { t: '', cue: '' }).filter(l => l.t.trim());
  const ok = v.filter(x => x && typeof x.t === 'string' && x.t.trim() && isFinite(+x.h))
    .map(x => ({ t: String(x.t).slice(0, 24), h: Math.max(0, Math.min(360, Math.round(+x.h))), lines: lines(x.lines) }))
    .slice(0, LIMITS.maxTiles);
  return ok.length ? ok : null;
}

/* raw = the consented content object from the client: {script?, obj?, cats?, mind?}.
   Absent parts extract to empty — the version then carries only what was consented. */
export function extractReusable(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const script = arr(raw.script, LIMITS.maxStages).map(s => ({
    tag: str(s.tag, 80), short: str(s.short, 80), title: str(s.title, 200),
    next: str(s.next, 200), coach: str(s.coach, 1000),
    blocks: arr(s.blocks, 50).map(b => ({
      title: str(b.title, 200),
      lines: arr(b.lines, 100).map(l => typeof l === 'string' ? { t: str(l), cue: '' } : { t: str(l && l.t), cue: str(l && l.cue, 120) }),
      phrases: arr(b.phrases, 50).map(p => str(p, 500)),
      note: str(b.note, 500),
      branches: arr(b.branches, 20).map(br => ({ k: str(br.k, 20), label: str(br.label, 120), say: arr(br.say, 30).map(x => str(x)) }))
    }))
  }));
  const obj = arr(raw.obj, LIMITS.maxObjs).map(o => ({
    cat: str(o.cat, 60), em: str(o.em, 16), title: str(o.title, 200),
    cues: arr(o.cues, 30).map(c => str(c, 200)), kw: arr(o.kw, 30).map(k => str(k, 60)),
    say: arr(o.say, 30).map(s => str(s)), next: str(o.next, 200),
    branches: arr(o.branches, 20).map(br => ({ k: str(br.k, 20), label: str(br.label, 120), say: arr(br.say, 30).map(x => str(x)) }))
  }));
  const cats = {};
  if (raw.cats && typeof raw.cats === 'object')
    for (const k of Object.keys(raw.cats).slice(0, 40)) {
      const c = raw.cats[k] || {};
      cats[str(k, 60)] = { em: str(c.em, 16), name: str(c.name, 80), sub: str(c.sub, 80) };
    }
  return { schema: 'callassist-reusable-v2', script, obj, cats, mind: mindSan(raw.mind) };
}

export function hasContent(c) {
  return !!(c && ((c.script && c.script.length) || (c.obj && c.obj.length) || (c.mind && c.mind.length)));
}

/* stable canonical JSON: object keys sorted, array order preserved (order is meaningful) */
export function canonicalJSON(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonicalJSON).join(',') + ']';
  return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonicalJSON(v[k])).join(',') + '}';
}

/* Web Crypto SHA-256 (Workers-native; replaces node:crypto). */
export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
export async function contentHash(content) { return sha256Hex(canonicalJSON(content)); }

/* Cryptographically random opaque hex (Workers-native). */
export function randHex(bytes) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map(b => b.toString(16).padStart(2, '0')).join('');
}

/* PII heuristics — a REVIEW FLAG, not a guarantee. Flags: emails, long digit runs (phones),
   street-address shapes. Placeholders pass. Scans the whole consented content incl mind. */
export function piiFlags(content) {
  const text = JSON.stringify(content);
  const flags = [];
  if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text.replace(/example\.(com|org|net)/gi, ''))) flags.push('email-like');
  if (/(?:\+?\d[\d ().-]{6,}\d)/.test(text)) flags.push('phone-like');
  if (/\b\d{1,5}\s+[A-Z][a-z]+\s+(St|Street|Ave|Avenue|Rd|Road|Blvd|Drive|Dr|Lane|Ln|Way|Court|Ct)\b/.test(text)) flags.push('address-like');
  return flags;
}

export function titleSlug(title) {
  return String(title || 'script').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'script';
}

// SECTION: weeks (WO34) — leaderboard weeks run Friday 00:00 -> Thursday 24:00 in
// America/Los_Angeles (the app's default campaign zone). DST-safe: the boundary is the
// actual LA midnight of the most recent Friday, found by checking the two possible offsets.
export const WEEK_TZ = 'America/Los_Angeles';
const LA_FMT = new Intl.DateTimeFormat('en-US', { timeZone: WEEK_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function laParts(ms) {
  const p = {};
  for (const x of LA_FMT.formatToParts(ms)) if (x.type !== 'literal') p[x.type] = Number(x.value);
  return p;
}
/* epoch ms of Friday 00:00 LA at-or-before `now` */
export function weekStart(now = Date.now()) {
  const p = laParts(now);
  const dayUTC = Date.UTC(p.year, p.month - 1, p.day);
  const dow = new Date(dayUTC).getUTCDay(); // 0 Sun .. 6 Sat
  const fridayUTC = dayUTC - ((dow - 5 + 7) % 7) * 86400000;
  for (const off of [7, 8]) { // PDT / PST
    const t = fridayUTC + off * 3600000;
    const q = laParts(t);
    if (Date.UTC(q.year, q.month - 1, q.day) === fridayUTC && q.hour === 0 && q.minute === 0) return t;
  }
  return fridayUTC + 8 * 3600000;
}
/* week=0 current, 1..4 previous weeks (re-derive the boundary so DST weeks stay exact) */
export function weekStartFor(now, week) {
  let ws = weekStart(now);
  for (let i = 0; i < week; i++) ws = weekStart(ws - 7 * 86400000 + 12 * 3600000);
  return ws;
}
// SECTION: schema — same statements as schema.sql; self-ensured once per isolate so a fresh
// D1 binding works even before the console step. No customer data in any table.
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
  `CREATE INDEX IF NOT EXISTS idx_entries_week ON leaderboard_entries(campaign_key, week_start)`
];
let schemaReady = false;
export async function ensureSchema(db) {
  if (schemaReady) return;
  for (const sql of SCHEMA_SQL) await db.prepare(sql).run();
  schemaReady = true;
}
export function _resetSchemaFlag() { schemaReady = false; }
// SECTION: auth — server-verifiable bearer tokens (env.AGENT_TOKENS), DB-persisted fixed
// windows, payload validation. A typed name is NOT authentication. No tokens => writes 503.
export const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
export const CAMPAIGN_RE = /^[a-z0-9:_-]{2,80}$/;

export function agentFromAuth(header, env) {
  const conf = (env && env.AGENT_TOKENS) || '';
  if (!conf.trim()) return { err: 'auth-unconfigured' };
  const m = /^Bearer\s+([A-Za-z0-9_-]{16,128})$/.exec(header || '');
  if (!m) return { err: 'unauthorized' };
  for (const pair of conf.split(',')) {
    const [id, token] = pair.split(':').map(s => s && s.trim());
    if (id && token && token === m[1]) return { agentId: id.slice(0, 40) };
  }
  return { err: 'unauthorized' };
}

// SECTION: sessions (WO33) — one-click recording via persistent server-side sessions.
// OPEN ENROLLMENT: POST /api/auth/login with no code mints a pseudonymous per-browser
// agent identity — no secret is ever distributed to agents. An OPTIONAL invite code
// (server secret INVITE_CODES="agentId:code,...") maps to an admin-chosen stable identity;
// codes never appear in Git, the frontend, URLs or logs. Login delivers an opaque random
// session id as an HttpOnly SameSite=Lax cookie (Secure on https); D1 stores only its
// SHA-256 hash, so a DB leak cannot replay sessions. Each session carries a CSRF token
// (double-submit: the client keeps it in JS memory only and echoes it via x-csrf-token on
// state-changing requests). Identity is ALWAYS derived server-side from the session row.
// The legacy AGENT_TOKENS bearer path stays accepted during migration (no cookie => bearer
// fallback). Open enrollment means anyone can record — counts stay indicative, not for payroll.
export const SESSION_COOKIE = 'ca_session';
export const SESSION_TTL_MS = 30 * 24 * 3600 * 1000; // 30 days, server-side expiry

export function cookieVal(request, name) {
  const h = request.headers.get('cookie') || '';
  for (const part of h.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}
function sessionSetCookie(sid, maxAgeSec, request) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return SESSION_COOKIE + '=' + sid + '; HttpOnly; SameSite=Lax; Path=/' + secure + '; Max-Age=' + maxAgeSec;
}
async function sessionRow(db, sid) {
  if (!/^[a-f0-9]{64}$/.test(sid)) return null;
  const hash = await sha256Hex(sid);
  const row = await db.prepare('SELECT agent_id, csrf, expires_at FROM sessions WHERE id=?').bind(hash).first();
  if (!row) return null;
  if (Number(row.expires_at) <= Date.now()) {
    await db.prepare('DELETE FROM sessions WHERE id=?').bind(hash).run();
    return null;
  }
  return row;
}
/* Session first (cookie present => session authority, invalid/expired => 401, never a
   silent bearer fallback); no cookie => legacy bearer. CSRF is enforced by the caller
   for session-authenticated state-changing requests. */
export async function resolveAuth(request, env) {
  const sid = cookieVal(request, SESSION_COOKIE);
  if (sid) {
    const s = await sessionRow(env.DB, sid);
    if (!s) return { err: 'session-invalid' };
    return { agentId: s.agent_id, csrf: s.csrf, via: 'session' };
  }
  const a = agentFromAuth(request.headers.get('authorization'), env);
  return a.err ? a : { agentId: a.agentId, via: 'bearer' };
}
export function csrfOk(request, auth) {
  return auth.via !== 'session' || request.headers.get('x-csrf-token') === auth.csrf;
}

/* POST /api/auth/login {code?} — open enrollment: no code → pseudonymous per-browser
   identity; a valid optional invite code → the admin-configured identity. Codes are
   compared server-side only; failures return an opaque error name, never the code. */
async function hLogin(request, env) {
  const db = env.DB;
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  if (!(await rateLimit(db, 'login:' + ip, 10, 60000))) return jsonResp(429, { error: 'rate-limited' });
  let body;
  try { body = await readJson(request, 4096); } catch (e) { return jsonResp(e.code === 413 ? 413 : 400, { error: e.message }); }
  const code = body && typeof body.code === 'string' ? body.code.trim() : '';
  let agentId = null;
  if (code) {
    const conf = (env && env.INVITE_CODES) || '';
    if (!conf.trim()) return jsonResp(503, { error: 'auth-unconfigured' });
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(code)) return jsonResp(401, { error: 'invalid-invite' });
    for (const pair of conf.split(',')) {
      const [id, c] = pair.split(':').map(s => s && s.trim());
      if (id && c && c === code) { agentId = id.slice(0, 40); break; }
    }
    if (!agentId) return jsonResp(401, { error: 'invalid-invite' });
  } else {
    agentId = 'agent-' + randHex(6); // open enrollment: pseudonymous, server-minted
  }
  const now = Date.now(), expires = now + SESSION_TTL_MS;
  const sid = randHex(32), csrf = randHex(24);
  await db.prepare('DELETE FROM sessions WHERE expires_at<?').bind(now).run();
  try {
    await db.prepare('INSERT INTO sessions(id,agent_id,csrf,created_at,expires_at) VALUES(?,?,?,?,?)')
      .bind(await sha256Hex(sid), agentId, csrf, now, expires).run();
  } catch (e) { return jsonResp(500, { error: 'write-failed' }); }
  const resp = jsonResp(200, { agentId, csrfToken: csrf, expiresAt: expires });
  resp.headers.append('Set-Cookie', sessionSetCookie(sid, Math.floor(SESSION_TTL_MS / 1000), request));
  return resp;
}

/* POST /api/auth/logout — session + CSRF required; deletes the row, clears the cookie. */
async function hLogout(request, env) {
  const sid = cookieVal(request, SESSION_COOKIE);
  const s = sid ? await sessionRow(env.DB, sid) : null;
  if (!s) return jsonResp(401, { error: 'no-session' });
  if (request.headers.get('x-csrf-token') !== s.csrf) return jsonResp(403, { error: 'csrf-rejected' });
  await env.DB.prepare('DELETE FROM sessions WHERE id=?').bind(await sha256Hex(sid)).run();
  const resp = jsonResp(200, { status: 'signed-out' });
  resp.headers.append('Set-Cookie', sessionSetCookie('', 0, request));
  return resp;
}

/* GET /api/auth/me — current session identity + CSRF token (memory-only on the client). */
async function hMe(request, env) {
  const sid = cookieVal(request, SESSION_COOKIE);
  const s = sid ? await sessionRow(env.DB, sid) : null;
  if (!s) return jsonResp(401, { error: 'no-session' });
  return jsonResp(200, { agentId: s.agent_id, csrfToken: s.csrf, expiresAt: Number(s.expires_at) });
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

/* WO32: content may be EMPTY (master consent unchecked) — that records an opaque credit
   with no version. Any present parts must still pass the allowlist + caps. */
export function validateHandoff(body) {
  if (!body || typeof body !== 'object') return 'body must be an object';
  if (!ID_RE.test(body.eventId || '')) return 'eventId must be opaque 8-64 [A-Za-z0-9_-]';
  if (!ID_RE.test(body.leadSessionId || '')) return 'leadSessionId must be opaque 8-64 [A-Za-z0-9_-]';
  if (!CAMPAIGN_RE.test(body.campaignKey || '')) return 'campaignKey invalid';
  if (typeof body.title !== 'string' || !body.title.trim() || body.title.length > 120) return 'title required (<=120 chars)';
  if (!body.content || typeof body.content !== 'object' || Array.isArray(body.content)) return 'content object required (may be empty = no sharing)';
  if (body.content.agentName !== undefined && typeof body.content.agentName !== 'string') return 'agentName must be a string';
  /* WO34: leaderboard identity choice — record as the agent's first name or the file name */
  if (body.recordAs !== undefined && body.recordAs !== 'agent' && body.recordAs !== 'file') return 'recordAs must be agent or file';
  if (body.firstName !== undefined && typeof body.firstName !== 'string') return 'firstName must be a string';
  if (body.recordAs === 'agent' && (typeof body.firstName !== 'string' || !body.firstName.trim() || body.firstName.length > 48)) return 'firstName required (1-48 chars) when recording as agent';
  if (JSON.stringify(body).length > 220 * 1024) return 'payload too large';
  return null;
}

const jsonResp = (code, obj) => new Response(JSON.stringify(obj), {
  status: code, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
});
async function readJson(request, maxBytes = 220 * 1024) {
  const text = await request.text();
  if (text.length > maxBytes) { const e = new Error('payload-too-large'); e.code = 413; throw e; }
  if (!text) return null;
  try { return JSON.parse(text); } catch { throw new Error('invalid-json'); }
}
// SECTION: handlers
/* POST /api/handoff — ONE booking-handoff credit per lead session per campaign.
   Consent-gated content: only the parts the agent checked are stored; empty content =
   opaque credit (version_id NULL). Atomic batch; immutable versions; first handoff wins
   attribution. */
async function hHandoff(request, env) {
  const db = env.DB;
  const auth = await resolveAuth(request, env);
  if (auth.err) return jsonResp(auth.err === 'auth-unconfigured' ? 503 : 401, { error: auth.err });
  if (!csrfOk(request, auth)) return jsonResp(403, { error: 'csrf-rejected' });
  if (!(await rateLimit(db, 'handoff:' + auth.agentId, 30, 60000))) return jsonResp(429, { error: 'rate-limited' });
  let body;
  try { body = await readJson(request); } catch (e) { return jsonResp(e.code === 413 ? 413 : 400, { error: e.message }); }
  const vErr = validateHandoff(body);
  if (vErr) return jsonResp(400, { error: 'invalid-payload', detail: vErr });

  const reusable = extractReusable(body.content);
  if (JSON.stringify(reusable).length > LIMITS.maxBytes) return jsonResp(413, { error: 'content-too-large' });
  const withContent = hasContent(reusable);
  const now = Date.now();
  let versionId = null, flags = [];
  const stmts = [
    db.prepare('INSERT INTO campaigns(key,name,created_at) VALUES(?,?,?) ON CONFLICT(key) DO NOTHING')
      .bind(body.campaignKey, String(body.campaignName || body.campaignKey).slice(0, 80), now)
  ];
  if (withContent) {
    const hash = await contentHash(reusable);
    versionId = 'v' + (await contentHash({ campaign: body.campaignKey, content: reusable })).slice(0, 32); // campaign-scoped identity
    flags = piiFlags(reusable);
    const scriptId = body.campaignKey + ':' + titleSlug(body.title);
    const agentName = typeof body.content.agentName === 'string' ? body.content.agentName.trim().slice(0, 48) : null;
    stmts.push(
      db.prepare('INSERT INTO scripts(id,campaign_key,title,created_at) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING')
        .bind(scriptId, body.campaignKey, body.title.slice(0, 120), now),
      db.prepare('INSERT INTO script_versions(id,script_id,campaign_key,content_hash,content,pii_flag,agent_name,created_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(campaign_key,content_hash) DO NOTHING')
        .bind(versionId, scriptId, body.campaignKey, hash, JSON.stringify(reusable), flags.length ? 1 : 0, agentName || null, now)
    );
  }
  stmts.push(
    db.prepare('INSERT INTO handoff_events(event_id,lead_session_id,campaign_key,version_id,agent_id,status,created_at) VALUES(?,?,?,?,?,\'recorded\',?) ON CONFLICT DO NOTHING')
      .bind(body.eventId, body.leadSessionId, body.campaignKey, versionId, auth.agentId, now)
  );
  let batchRes;
  try { batchRes = await db.batch(stmts); } catch (e) { return jsonResp(500, { error: 'write-failed' }); }
  /* a NEW event row (not an idempotent replay or a non-credited duplicate) */
  const last = batchRes && batchRes[batchRes.length - 1];
  const freshEvent = !!(last && last.meta && Number(last.meta.changes) > 0);

  const ev = await db.prepare('SELECT event_id, version_id FROM handoff_events WHERE event_id=?').bind(body.eventId).first();
  const sessionEv = await db.prepare('SELECT event_id, version_id FROM handoff_events WHERE lead_session_id=? AND campaign_key=?').bind(body.leadSessionId, body.campaignKey).first();
  const credited = !!ev && ev.event_id === body.eventId;
  /* WO34: a CREDITED handoff with an identity choice upserts this week's leaderboard
     entry — same agent first name / file name overwrites (latest version + label) and
     counts +1. Duplicate replays / non-credited events never increment. */
  if (credited && freshEvent && (body.recordAs === 'agent' || body.recordAs === 'file')) {
    const label = body.recordAs === 'agent' ? body.firstName.trim().slice(0, 48) : body.title.slice(0, 120);
    const entryKey = body.recordAs + ':' + titleSlug(label);
    const ws = weekStart(now);
    try {
      await db.prepare(`INSERT INTO leaderboard_entries(campaign_key,entry_key,week_start,label,version_id,handoffs,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?)
        ON CONFLICT(campaign_key,entry_key,week_start) DO UPDATE SET handoffs=handoffs+1, version_id=COALESCE(excluded.version_id,leaderboard_entries.version_id), label=excluded.label, updated_at=excluded.updated_at`)
        .bind(body.campaignKey, entryKey, ws, label, versionId, now, now).run();
    } catch (e) { return jsonResp(500, { error: 'write-failed' }); }
  }
  return jsonResp(200, {
    status: credited ? 'recorded' : 'duplicate',
    credited,
    eventId: body.eventId,
    versionId: credited ? versionId : (sessionEv ? sessionEv.version_id : versionId),
    piiFlag: flags.length ? flags : null,
    metric: 'booking-handoffs'
  });
}

/* GET /api/leaderboard?campaign=&week=0..4&q=&page=&pageSize= — WO34 WEEKLY ranking.
   One entry per agent-first-name / file-name identity per Friday->Thursday week (PT);
   each credited handoff overwrites the entry (latest version) and counts +1. week=0 is
   the current week, 1..4 the previous four. Read-only, no auth; no customer data. */
async function hLeaderboard(request, env) {
  const db = env.DB;
  const q = new URL(request.url).searchParams;
  const campaign = q.get('campaign') || '';
  if (!CAMPAIGN_RE.test(campaign)) return jsonResp(400, { error: 'campaign-invalid' });
  const weekRaw = q.get('week') || '0';
  if (!/^[0-4]$/.test(weekRaw)) return jsonResp(400, { error: 'week-invalid' });
  const week = Number(weekRaw);
  const now = Date.now();
  const ws = weekStartFor(now, week);
  const we = weekStart(ws + 7 * 86400000 + 12 * 3600000); // next Friday boundary (DST-safe)
  const search = (q.get('q') || '').slice(0, 80);
  const page = Math.max(1, Math.min(1000, parseInt(q.get('page') || '1', 10) || 1));
  const pageSize = Math.max(1, Math.min(25, parseInt(q.get('pageSize') || '10', 10) || 10));
  const like = '%' + search.replace(/[%_]/g, '') + '%';
  const where = 'e.campaign_key=? AND e.week_start=? AND (e.label LIKE ? OR v.content LIKE ?)';
  const total = Number((await db.prepare(`SELECT COUNT(*) c FROM leaderboard_entries e LEFT JOIN script_versions v ON v.id=e.version_id WHERE ${where}`).bind(campaign, ws, like, like).first()).c);
  const rows = (await db.prepare(
    `SELECT e.entry_key, e.label, e.handoffs, e.created_at, e.updated_at, e.version_id,
       v.content, v.pii_flag, v.shared, v.agent_name
     FROM leaderboard_entries e LEFT JOIN script_versions v ON v.id=e.version_id
     WHERE ${where} ORDER BY e.handoffs DESC, e.updated_at ASC LIMIT ? OFFSET ?`
  ).bind(campaign, ws, like, like, pageSize, (page - 1) * pageSize).all()).results;
  const campaignHandoffs = Number((await db.prepare('SELECT COUNT(*) c FROM handoff_events WHERE campaign_key=? AND created_at>=? AND created_at<?').bind(campaign, ws, we).first()).c);
  const items = rows.map(r => {
    let preview = '', objCount = 0, stageCount = 0, mindCount = 0;
    try {
      const c = JSON.parse(r.content);
      stageCount = (c.script || []).length; objCount = (c.obj || []).length; mindCount = (c.mind || []).length;
      const lines = [];
      for (const s of c.script || []) { for (const b of s.blocks || []) { for (const l of b.lines || []) { if (l.t) lines.push(l.t); if (lines.length >= 2) break; } if (lines.length >= 2) break; } if (lines.length >= 2) break; }
      preview = lines.join(' ').slice(0, 220);
    } catch { /* opaque entry (no content) or server-generated JSON; tolerate */ }
    return { entryKey: r.entry_key, label: r.label, versionId: r.version_id, title: r.label,
      handoffs: Number(r.handoffs), createdAt: Number(r.created_at), updatedAt: Number(r.updated_at),
      preview, stageCount, objCount, mindCount, piiFlag: !!Number(r.pii_flag),
      publication: Number(r.shared) ? 'shared' : 'private', agentName: r.agent_name || null };
  });
  return jsonResp(200, { campaign, metric: 'booking-handoffs', week, weekStart: ws, weekEnd: we, campaignHandoffs, page, pageSize, total, items });
}

/* GET /api/script?id=<versionId> — full allowlisted content of ONE immutable version for
   preview + selective Load. Client renders as text / validates structure; never executes. */
async function hScript(request, env) {
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!ID_RE.test(id)) return jsonResp(400, { error: 'id-invalid' });
  const r = await env.DB.prepare(
    `SELECT v.id, v.content, v.campaign_key, v.created_at, v.shared, v.agent_name, s.title,
       (SELECT COUNT(*) FROM handoff_events e WHERE e.version_id=v.id) AS handoffs
     FROM script_versions v JOIN scripts s ON s.id=v.script_id WHERE v.id=?`).bind(id).first();
  if (!r) return jsonResp(404, { error: 'not-found' });
  let content;
  try { content = JSON.parse(r.content); } catch { return jsonResp(500, { error: 'content-corrupt' }); }
  return jsonResp(200, { versionId: r.id, title: r.title, campaign: r.campaign_key, createdAt: Number(r.created_at),
    handoffs: Number(r.handoffs), agentName: r.agent_name || null,
    publication: Number(r.shared) ? 'shared' : 'private', content });
}

/* POST /api/publish {versionId} — WO32: marks the version SHARED in D1 (no Pastebin).
   PII-flagged versions are blocked pending review. Idempotent; never touches credits. */
async function hPublish(request, env) {
  const db = env.DB;
  const auth = await resolveAuth(request, env);
  if (auth.err) return jsonResp(auth.err === 'auth-unconfigured' ? 503 : 401, { error: auth.err });
  if (!csrfOk(request, auth)) return jsonResp(403, { error: 'csrf-rejected' });
  if (!(await rateLimit(db, 'publish:' + auth.agentId, 10, 60000))) return jsonResp(429, { error: 'rate-limited' });
  let body;
  try { body = await readJson(request, 4096); } catch (e) { return jsonResp(400, { error: e.message }); }
  if (!body || !ID_RE.test(body.versionId || '')) return jsonResp(400, { error: 'versionId-invalid' });
  const r = await db.prepare('SELECT id, pii_flag FROM script_versions WHERE id=?').bind(body.versionId).first();
  if (!r) return jsonResp(404, { status: 'not-found', versionId: body.versionId });
  if (Number(r.pii_flag)) return jsonResp(200, { status: 'review-required', versionId: r.id, detail: 'Possible personal info flagged — sharing blocked pending review.' });
  await db.prepare('UPDATE script_versions SET shared=1 WHERE id=?').bind(r.id).run();
  return jsonResp(200, { status: 'shared', versionId: r.id });
}
// SECTION: router — same-origin /api/* (no CORS needed when merged into the app Worker).
export async function apiRouter(request, env) {
  try {
    if (!env || !env.DB) return jsonResp(503, { error: 'db-unconfigured' });
    await ensureSchema(env.DB);
    const path = new URL(request.url).pathname.replace(/\/+$/, '');
    const m = request.method;
    const allow = (meth, fn) => m === meth ? fn(request, env) : jsonResp(405, { error: 'method-not-allowed' });
    if (path === '/api/handoff') return allow('POST', hHandoff);
    if (path === '/api/leaderboard') return allow('GET', hLeaderboard);
    if (path === '/api/script') return allow('GET', hScript);
    if (path === '/api/publish') return allow('POST', hPublish);
    if (path === '/api/auth/login') return allow('POST', hLogin);
    if (path === '/api/auth/logout') return allow('POST', hLogout);
    if (path === '/api/auth/me') return allow('GET', hMe);
    return jsonResp(404, { error: 'not-found' });
  } catch (e) {
    return jsonResp(500, { error: 'internal' }); // opaque: never leak bodies or internals
  }
}