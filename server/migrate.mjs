/* WO32: apply schema.sql to the LOCAL D1-emulated database (dev/tests only).
   Production D1 is migrated via the Cloudflare console (or the Worker self-ensures). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { d1Shim } from './d1-shim.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = d1Shim(process.env.LIBSQL_URL || 'file:./wo24-local.db', process.env.LIBSQL_AUTH_TOKEN);
const sql = fs.readFileSync(path.join(root, 'schema.sql'), 'utf8');
for (const stmt of sql.split(/;\s*\n/).map(s => s.replace(/--.*$/gm, '').trim()).filter(Boolean))
  await db.prepare(stmt).run();
console.log('schema applied to ' + (process.env.LIBSQL_URL || 'file:./wo24-local.db'));
await db.close();