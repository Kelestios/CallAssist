/* WO24 server-verifiable auth + rate limiting + payload validation.
   Auth: bearer agent tokens configured SERVER-SIDE via env AGENT_TOKENS="agentId:token,..."
   (tokens are secrets held by the server; a typed Setter Name is NOT authentication).
   No tokens configured => writes rejected 503 'auth-unconfigured' (reads stay open).
   This is a minimal shared-secret scheme: adequate to gate shared writes, NOT fraud-proof;
   client-reported handoffs can still be fabricated by a token holder. Not for payroll. */
import { db } from './db.js';

export function agentFromAuth(header) {
  const conf = process.env.AGENT_TOKENS || '';
  if (!conf.trim()) return { err: 'auth-unconfigured' };
  const m = /^Bearer\s+([A-Za-z0-9_-]{16,128})$/.exec(header || '');
  if (!m) return { err: 'unauthorized' };
  for (const pair of conf.split(',')) {
    const [id, token] = pair.split(':').map(s => s && s.trim());
    if (id && token && token === m[1]) return { agentId: id.slice(0, 40) };
  }
  return { err: 'unauthorized' };
}

/* fixed-window rate limit persisted in the DB (survives serverless cold starts) */
export async function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const row = (await db().execute({ sql: 'SELECT window_start, count FROM rate_limits WHERE key=?', args: [key] })).rows[0];
  if (!row || now - Number(row.window_start) >= windowMs) {
    await db().execute({ sql: 'INSERT INTO rate_limits(key,window_start,count) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET window_start=?, count=1', args: [key, now, now] });
    return true;
  }
  if (Number(row.count) >= max) return false;
  await db().execute({ sql: 'UPDATE rate_limits SET count=count+1 WHERE key=?', args: [key] });
  return true;
}

export const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
export const CAMPAIGN_RE = /^[a-z0-9:_-]{2,80}$/;

export function validateHandoff(body) {
  if (!body || typeof body !== 'object') return 'body must be an object';
  if (!ID_RE.test(body.eventId || '')) return 'eventId must be opaque 8-64 [A-Za-z0-9_-]';
  if (!ID_RE.test(body.leadSessionId || '')) return 'leadSessionId must be opaque 8-64 [A-Za-z0-9_-]';
  if (!CAMPAIGN_RE.test(body.campaignKey || '')) return 'campaignKey invalid';
  if (typeof body.title !== 'string' || !body.title.trim() || body.title.length > 120) return 'title required (<=120 chars)';
  if (!body.script || typeof body.script !== 'object') return 'script content required';
  if (JSON.stringify(body).length > 200 * 1024) return 'payload too large';
  return null;
}