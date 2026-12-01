/* WO24 DB adapter — libSQL (@libsql/client), ONE adapter for local + production.
   Local dev/tests:  LIBSQL_URL=file:./wo24-local.db  (persistent local file)
   Production:       LIBSQL_URL=libsql://<db>.turso.io  LIBSQL_AUTH_TOKEN=<token>
   Serverless local files are NEVER the authoritative store in production. */
import { createClient } from '@libsql/client';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let client = null, migrated = false;

export function db() {
  if (!client) {
    const url = process.env.LIBSQL_URL || 'file:./wo24-local.db';
    client = createClient({ url, authToken: process.env.LIBSQL_AUTH_TOKEN });
  }
  return client;
}

export async function migrate() {
  if (migrated) return;
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'migrations');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  for (const f of files) {
    const sql = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const stmt of sql.split(/;\s*\n/).map(s => s.replace(/--.*$/gm, '').trim()).filter(Boolean))
      await db().execute(stmt);
  }
  migrated = true;
}

/* test hook: fresh isolated client */
export function _resetForTests(url) {
  client = createClient({ url });
  migrated = false;
}