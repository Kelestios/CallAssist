/* GET /api/leaderboard?campaign=<key>&q=<search>&page=<n>&pageSize=<n>
   Campaign-specific ranking by Booking handoffs (accepted handoff-initiation events).
   Only application-indexed immutable versions are listed — never arbitrary Pastebin
   content. Read-only, no auth required (no customer data in these records). */
import { db, migrate } from './_lib/db.js';
import { json, method, query } from './_lib/http.js';
import { CAMPAIGN_RE } from './_lib/auth.js';

export default async function handler(req, res) {
  if (!method(req, res, 'GET')) return;
  await migrate();
  const q = query(req);
  const campaign = q.get('campaign') || '';
  if (!CAMPAIGN_RE.test(campaign)) return json(res, 400, { error: 'campaign-invalid' });
  const search = (q.get('q') || '').slice(0, 80);
  const page = Math.max(1, Math.min(1000, parseInt(q.get('page') || '1', 10) || 1));
  const pageSize = Math.max(1, Math.min(25, parseInt(q.get('pageSize') || '10', 10) || 10));
  const like = '%' + search.replace(/[%_]/g, '') + '%';
  const where = 'v.campaign_key=? AND (s.title LIKE ? OR v.content LIKE ?)';
  const total = Number((await db().execute({ sql: `SELECT COUNT(*) c FROM script_versions v JOIN scripts s ON s.id=v.script_id WHERE ${where}`, args: [campaign, like, like] })).rows[0].c);
  const rows = (await db().execute({
    sql: `SELECT v.id, v.content, v.pii_flag, v.created_at, s.title,
          (SELECT COUNT(*) FROM handoff_events e WHERE e.version_id=v.id) AS handoffs,
          p.status AS pub_status, p.paste_url
          FROM script_versions v JOIN scripts s ON s.id=v.script_id
          LEFT JOIN paste_publications p ON p.version_id=v.id
          WHERE ${where} ORDER BY handoffs DESC, v.created_at ASC LIMIT ? OFFSET ?`,
    args: [campaign, like, like, pageSize, (page - 1) * pageSize]
  })).rows;
  const items = rows.map(r => {
    let preview = '', objCount = 0, stageCount = 0;
    try {
      const c = JSON.parse(r.content);
      stageCount = (c.script || []).length; objCount = (c.obj || []).length;
      const lines = [];
      for (const s of c.script || []) { for (const b of s.blocks || []) { for (const l of b.lines || []) { if (l.t) lines.push(l.t); if (lines.length >= 2) break; } if (lines.length >= 2) break; } if (lines.length >= 2) break; }
      preview = lines.join(' ').slice(0, 220);
    } catch { /* stored content is server-generated JSON; tolerate */ }
    return { versionId: r.id, title: r.title, handoffs: Number(r.handoffs), createdAt: Number(r.created_at), preview, stageCount, objCount, piiFlag: !!Number(r.pii_flag), publication: r.pub_status || 'unpublished', pasteUrl: r.paste_url || null };
  });
  return json(res, 200, { campaign, metric: 'booking-handoffs', page, pageSize, total, items });
}