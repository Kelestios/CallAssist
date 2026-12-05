/* WO32 local dev server: serves the repo root statically AND routes /api/* through the
   EXACT production worker-api.js router, with a D1-compatible shim over a local libSQL
   file (server/d1-shim.mjs). Loopback only. Run: npm run local  (http://localhost:8000)
   Env: LIBSQL_URL (default file:./wo24-local.db), AGENT_TOKENS="agentId:token,..." (legacy),
   INVITE_CODES="agentId:code,..." (WO33 OPTIONAL admin-named identities; open recording needs none) */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apiRouter } from '../worker-api.js';
import { d1Shim } from './d1-shim.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = {
  DB: d1Shim(process.env.LIBSQL_URL || 'file:./wo24-local.db', process.env.LIBSQL_AUTH_TOKEN),
  AGENT_TOKENS: process.env.AGENT_TOKENS || '',
  INVITE_CODES: process.env.INVITE_CODES || ''
};
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.md': 'text/plain; charset=utf-8', '.sql': 'text/plain; charset=utf-8' };
const PORT = parseInt(process.env.PORT || '8000', 10);

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    try {
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
      let body;
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        body = Buffer.concat(chunks);
      }
      const request = new Request('http://localhost' + req.url, { method: req.method, headers, body });
      const resp = await apiRouter(request, env);
      res.statusCode = resp.status;
      resp.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(await resp.text());
    } catch (e) { if (!res.writableEnded) { res.statusCode = 500; res.end(JSON.stringify({ error: 'internal' })); } }
    return;
  }
  let p = path.normalize(path.join(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)));
  if (!p.startsWith(root) || p.includes('node_modules') || p.includes('.git') || p.includes('wo24-local.db')) { res.statusCode = 403; res.end('forbidden'); return; }
  fs.readFile(p, (err, data) => {
    if (err) { res.statusCode = 404; res.end('not found'); return; }
    res.setHeader('Content-Type', MIME[path.extname(p)] || 'application/octet-stream');
    res.end(data);
  });
}).listen(PORT, '127.0.0.1', () => console.log('CallAssist WO32 local (D1-emulated): http://localhost:' + PORT + ' (127.0.0.1 only)'));