/* GET /api/script?id=<versionId> — full allowlisted reusable content of ONE immutable
   indexed version, for preview and "Load script". Rendered as text/validated structure
   by the client; never executed. No customer data exists in these rows. */
import { db, migrate } from './_lib/db.js';
import { json, method, query } from './_lib/http.js';
import { ID_RE } from './_lib/auth.js';

export default async function handler(req, res) {
  if (!method(req, res, 'GET')) return;
  await migrate();
  const id = query(req).get('id') || '';
  if (!ID_RE.test(id)) return json(res, 400, { error: 'id-invalid' });
  const r = (await db().execute({
    sql: `SELECT v.id, v.content, v.campaign_key, v.created_at, s.title,
          (SELECT COUNT(*) FROM handoff_events e WHERE e.version_id=v.id) AS handoffs
          FROM script_versions v JOIN scripts s ON s.id=v.script_id WHERE v.id=?`, args: [id]
  })).rows[0];
  if (!r) return json(res, 404, { error: 'not-found' });
  let content;
  try { content = JSON.parse(r.content); } catch { return json(res, 500, { error: 'content-corrupt' }); }
  return json(res, 200, { versionId: r.id, title: r.title, campaign: r.campaign_key, createdAt: Number(r.created_at), handoffs: Number(r.handoffs), content });
}