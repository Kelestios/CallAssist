/* GET /api/paste-status?versionId=... — durable publication status/reference.
   Read-only. No credentials ever leave the server. */
import { migrate } from './_lib/db.js';
import { json, method, query } from './_lib/http.js';
import { ID_RE } from './_lib/auth.js';
import { publicationStatus } from './_lib/outbox.js';

export default async function handler(req, res) {
  if (!method(req, res, 'GET')) return;
  await migrate();
  const id = query(req).get('versionId') || '';
  if (!ID_RE.test(id)) return json(res, 400, { error: 'versionId-invalid' });
  return json(res, 200, await publicationStatus(id));
}