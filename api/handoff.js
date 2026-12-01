/* POST /api/handoff — record ONE booking-handoff credit for a lead session.
   Server-verifiable bearer auth; server-side canonical extraction + hash; atomic,
   idempotent writes with DB uniqueness. Metric = "Booking handoffs" (browser handoff
   initiation only — NOT a confirmed booking/sale/conversion). Client-reported events
   can be fabricated by a token holder; this is not fraud-proof and not for payroll. */
import { db, migrate } from './_lib/db.js';
import { json, readBody, method } from './_lib/http.js';
import { agentFromAuth, rateLimit, validateHandoff } from './_lib/auth.js';
import { extractReusable, contentHash, piiFlags, titleSlug, LIMITS } from './_lib/canonical.js';
import { ensurePublicationRow } from './_lib/outbox.js';
import { createPastebinAdapter, createMockPastebinAdapter } from './_lib/pastebin.js';

export default async function handler(req, res) {
  if (!method(req, res, 'POST')) return;
  await migrate();
  const auth = agentFromAuth(req.headers.authorization);
  if (auth.err) return json(res, auth.err === 'auth-unconfigured' ? 503 : 401, { error: auth.err });
  if (!(await rateLimit('handoff:' + auth.agentId, 30, 60000))) return json(res, 429, { error: 'rate-limited' });
  let body;
  try { body = await readBody(req); } catch (e) { return json(res, e.message === 'payload-too-large' ? 413 : 400, { error: e.message }); }
  const vErr = validateHandoff(body);
  if (vErr) return json(res, 400, { error: 'invalid-payload', detail: vErr });

  const reusable = extractReusable(body.script);
  if (!reusable || !reusable.script.length) return json(res, 400, { error: 'invalid-payload', detail: 'no script stages' });
  if (JSON.stringify(reusable).length > LIMITS.maxBytes) return json(res, 413, { error: 'content-too-large' });
  const hash = contentHash(reusable);
  const versionId = 'v' + contentHash({ campaign: body.campaignKey, content: reusable }).slice(0, 32); // campaign-scoped identity
  const flags = piiFlags(reusable);
  const scriptId = body.campaignKey + ':' + titleSlug(body.title);
  const now = Date.now();
  const content = JSON.stringify(reusable);

  /* Atomic: campaign/script/version upserts (immutable) + event insert in one write batch.
     Uniqueness: UNIQUE(event_id) via PK; UNIQUE(lead_session_id, campaign_key) => one credit. */
  try {
    await db().batch([
      { sql: 'INSERT INTO campaigns(key,name,created_at) VALUES(?,?,?) ON CONFLICT(key) DO NOTHING', args: [body.campaignKey, String(body.campaignName || body.campaignKey).slice(0, 80), now] },
      { sql: 'INSERT INTO scripts(id,campaign_key,title,created_at) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING', args: [scriptId, body.campaignKey, body.title.slice(0, 120), now] },
      { sql: 'INSERT INTO script_versions(id,script_id,campaign_key,content_hash,content,pii_flag,created_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(campaign_key,content_hash) DO NOTHING', args: [versionId, scriptId, body.campaignKey, hash, content, flags.length ? 1 : 0, now] },
      { sql: 'INSERT INTO handoff_events(event_id,lead_session_id,campaign_key,version_id,agent_id,status,created_at) VALUES(?,?,?,?,?,\'recorded\',?) ON CONFLICT DO NOTHING', args: [body.eventId, body.leadSessionId, body.campaignKey, versionId, auth.agentId, now] }
    ], 'write');
  } catch (e) { return json(res, 500, { error: 'write-failed' }); }

  const ev = (await db().execute({ sql: 'SELECT event_id, version_id FROM handoff_events WHERE event_id=?', args: [body.eventId] })).rows[0];
  const sessionEv = (await db().execute({ sql: 'SELECT event_id, version_id FROM handoff_events WHERE lead_session_id=? AND campaign_key=?', args: [body.leadSessionId, body.campaignKey] })).rows[0];
  const credited = !!ev && ev.event_id === body.eventId;
  const adapter = (process.env.PASTEBIN_API_DEV_KEY) ? createPastebinAdapter() : createMockPastebinAdapter({ configured: false });
  await ensurePublicationRow(versionId, flags.length ? 1 : 0, adapter, now);

  return json(res, 200, {
    status: credited ? 'recorded' : 'duplicate',
    credited,                              // true only when THIS event owns the session credit
    eventId: body.eventId,
    versionId: credited ? versionId : (sessionEv ? sessionEv.version_id : versionId), // attribution immutable: first handoff wins
    piiFlag: flags.length ? flags : null,  // heuristic review flag; sharing blocked, handoff unaffected
    metric: 'booking-handoffs'
  });
}