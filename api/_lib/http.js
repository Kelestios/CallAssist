/* WO24 HTTP helpers for Vercel-style Node functions and the local dev server.
   PRIVACY: never log request bodies, customer values, or populated booking URLs.
   Only status codes and opaque error names may be logged. */
export function json(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}

export function readBody(req, maxBytes = 220 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > maxBytes) { reject(new Error('payload-too-large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null); } catch { reject(new Error('invalid-json')); } });
    req.on('error', () => reject(new Error('read-error')));
  });
}

export function method(req, res, ...allowed) {
  if (!allowed.includes(req.method)) { json(res, 405, { error: 'method-not-allowed' }); return false; }
  return true;
}

export function query(req) {
  const u = new URL(req.url, 'http://localhost');
  return u.searchParams;
}