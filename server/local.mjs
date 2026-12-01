/* WO24 local dev server: serves the repo root statically AND routes /api/* to the same
   Vercel-style handlers used in production. Loopback only. No external dependencies
   beyond @libsql/client. Run: npm run local  (http://localhost:8000)
   Env: LIBSQL_URL (default file:./wo24-local.db), AGENT_TOKENS, PASTEBIN_* — see .env.example */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const routes = {
  '/api/handoff': (await import('../api/handoff.js')).default,
  '/api/leaderboard': (await import('../api/leaderboard.js')).default,
  '/api/script': (await import('../api/script.js')).default,
  '/api/publish': (await import('../api/publish.js')).default,
  '/api/paste-status': (await import('../api/paste-status.js')).default
};
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.md': 'text/plain; charset=utf-8' };
const PORT = parseInt(process.env.PORT || '8000', 10);

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const route = routes[url.pathname];
  if (route) { try { await route(req, res); } catch (e) { if (!res.writableEnded) { res.statusCode = 500; res.end(JSON.stringify({ error: 'internal' })); } } return; }
  let p = path.normalize(path.join(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)));
  if (!p.startsWith(root) || p.includes('node_modules') || p.includes('.git') || p.includes('wo24-local.db')) { res.statusCode = 403; res.end('forbidden'); return; }
  fs.readFile(p, (err, data) => {
    if (err) { res.statusCode = 404; res.end('not found'); return; }
    res.setHeader('Content-Type', MIME[path.extname(p)] || 'application/octet-stream');
    res.end(data);
  });
}).listen(PORT, '127.0.0.1', () => console.log('CallAssist WO24 local: http://localhost:' + PORT + ' (127.0.0.1 only)'));