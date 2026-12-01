/* POST /api/publish {versionId} — enqueue/run the publication outbox for one immutable
   version. Auth + rate limited. Never creates a paste per click; never touches credits.
   GET /api/publish?versionId=... is NOT supported here (see paste-status.js). */
import { migrate } from './_lib/db.js';
import { json, readBody, method } from './_lib/http.js';
import { agentFromAuth, rateLimit, ID_RE } from './_lib/auth.js';
import { publishVersion } from './_lib/outbox.js';
import { createPastebinAdapter, createMockPastebinAdapter } from './_lib/pastebin.js';

export default async function handler(req, res) {
  if (!method(req, res, 'POST')) return;
  await migrate();
  const auth = agentFromAuth(req.headers.authorization);
  if (auth.err) return json(res, auth.err === 'auth-unconfigured' ? 503 : 401, { error: auth.err });
  if (!(await rateLimit('publish:' + auth.agentId, 10, 60000))) return json(res, 429, { error: 'rate-limited' });
  let body;
  try { body = await readBody(req, 4096); } catch (e) { return json(res, 400, { error: e.message }); }
  if (!body || !ID_RE.test(body.versionId || '')) return json(res, 400, { error: 'versionId-invalid' });
  const adapter = process.env.PASTEBIN_API_DEV_KEY ? createPastebinAdapter() : createMockPastebinAdapter({ configured: false });
  const r = await publishVersion(body.versionId, adapter);
  return json(res, r.status === 'not-found' ? 404 : 200, r);
}