/* WO24 publication outbox. DB is authoritative; Pastebin is a projection.
   - one paste per immutable version (never per click)
   - durable status: pending|publishing|published|failed|ambiguous|review-required|unconfigured
   - bounded retries (MAX_ATTEMPTS); ambiguous timeouts reconciled via the official list
     API before any re-create (no blind duplicates)
   - publication NEVER touches handoff_events (no double credit, ever)
   - Pastebin failure never blocks the booking handoff (separate endpoint/flow) */
import { db } from './db.js';

const MAX_ATTEMPTS = 5;
const PUBLISHING_STALE_MS = 60000;

export async function ensurePublicationRow(versionId, piiFlag, adapter, now = Date.now()) {
  const status = piiFlag ? 'review-required' : (adapter.configured() ? 'pending' : 'unconfigured');
  await db().execute({ sql: 'INSERT INTO paste_publications(version_id,status,visibility,attempts,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(version_id) DO NOTHING', args: [versionId, status, adapter.visibility, 0, now] });
}

export async function publishVersion(versionId, adapter, now = Date.now()) {
  const vrow = (await db().execute({ sql: 'SELECT id, content, pii_flag FROM script_versions WHERE id=?', args: [versionId] })).rows[0];
  if (!vrow) return { status: 'not-found' };
  let pub = (await db().execute({ sql: 'SELECT * FROM paste_publications WHERE version_id=?', args: [versionId] })).rows[0];
  if (!pub) { await ensurePublicationRow(versionId, Number(vrow.pii_flag), adapter, now); pub = (await db().execute({ sql: 'SELECT * FROM paste_publications WHERE version_id=?', args: [versionId] })).rows[0]; }
  if (pub.status === 'published') return { status: 'published', pasteKey: pub.paste_key, pasteUrl: pub.paste_url, adapter: adapter.kind };
  if (Number(vrow.pii_flag)) return { status: 'review-required', detail: 'Possible personal information in content — sharing blocked pending human review. Booking handoff is unaffected.' };
  if (!adapter.configured()) return { status: 'unconfigured', detail: 'Pastebin credentials not configured (server env). Publication disabled.' };
  if (pub.status === 'publishing' && now - Number(pub.updated_at) < PUBLISHING_STALE_MS) return { status: 'publishing' };
  if (Number(pub.attempts) >= MAX_ATTEMPTS && pub.status !== 'ambiguous') return { status: 'failed', detail: 'Retry budget exhausted: ' + (pub.last_error || ''), attempts: Number(pub.attempts) };

  const title = 'CallAssist ' + versionId; // version id in title => reconciliation key
  /* Ambiguous prior attempt: reconcile via official list BEFORE any re-create. */
  if (pub.status === 'ambiguous' || pub.status === 'publishing') {
    try {
      const found = await adapter.findPasteByTitle(title);
      if (found) {
        await db().execute({ sql: 'UPDATE paste_publications SET status=\'published\', paste_key=?, paste_url=?, updated_at=? WHERE version_id=?', args: [found.pasteKey, found.pasteUrl, now, versionId] });
        return { status: 'published', pasteKey: found.pasteKey, pasteUrl: found.pasteUrl, reconciled: true, adapter: adapter.kind };
      }
    } catch (e) { return { status: 'ambiguous', detail: 'Reconciliation failed; will not re-create blindly.' }; }
    if (Number(pub.attempts) >= MAX_ATTEMPTS) return { status: 'ambiguous', detail: 'Retry budget exhausted after ambiguous upload; manual review needed.' };
  }

  await db().execute({ sql: 'UPDATE paste_publications SET status=\'publishing\', attempts=attempts+1, updated_at=? WHERE version_id=?', args: [now, versionId] });
  try {
    const r = await adapter.createPaste({ title, code: vrow.content });
    await db().execute({ sql: 'UPDATE paste_publications SET status=\'published\', paste_key=?, paste_url=?, last_error=NULL, updated_at=? WHERE version_id=?', args: [r.pasteKey, r.pasteUrl, now, versionId] });
    return { status: 'published', pasteKey: r.pasteKey, pasteUrl: r.pasteUrl, adapter: adapter.kind };
  } catch (e) {
    const status = e.ambiguous ? 'ambiguous' : 'failed';
    await db().execute({ sql: 'UPDATE paste_publications SET status=?, last_error=?, updated_at=? WHERE version_id=?', args: [status, String(e.message).slice(0, 160), now, versionId] });
    return { status, detail: String(e.message).slice(0, 160), adapter: adapter.kind };
  }
}

export async function publicationStatus(versionId) {
  const pub = (await db().execute({ sql: 'SELECT status, visibility, paste_key, paste_url, attempts, last_error, updated_at FROM paste_publications WHERE version_id=?', args: [versionId] })).rows[0];
  return pub || { status: 'unpublished' };
}