/* WO32 — D1-compatible shim over @libsql/client for LOCAL dev + tests only.
   Production uses Cloudflare D1 natively (env.DB); this shim implements the same
   prepare/bind/all/run/first/batch surface against a local libSQL file so the exact
   worker-api.js router runs unchanged in Node. Never used in the Worker. */
import { createClient } from '@libsql/client';

export function d1Shim(url, authToken) {
  const client = createClient({ url, authToken });
  const stmt = (sql, args = []) => ({
    _sql: sql, _args: args,
    bind(...a) { return stmt(sql, a); },
    async all() { const r = await client.execute({ sql, args }); return { results: r.rows, success: true, meta: { changes: r.rowsAffected } }; },
    async run() { const r = await client.execute({ sql, args }); return { success: true, meta: { changes: r.rowsAffected } }; },
    async first() { const r = await client.execute({ sql, args }); return r.rows[0] || null; }
  });
  return {
    prepare: sql => stmt(sql),
    async batch(stmts) {
      const rs = await client.batch(stmts.map(s => ({ sql: s._sql, args: s._args })), 'write');
      return rs.map(r => ({ results: r.rows, success: true, meta: { changes: r.rowsAffected } }));
    },
    async close() { client.close(); }
  };
}