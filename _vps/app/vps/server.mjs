/* jobs.nextstep4u.in on the VPS: the built site plus the "Your voice" notes.
 *
 * Runs in its own container (vps/compose.yml) behind Caddy. The website files
 * come from a git clone that a timer updates, mounted read-only; THIS code is
 * installed by a person (vps/setup.sh) and never changes on a push. The notes
 * use the same handlers as functions/api/voice, with SQLite standing in for
 * Cloudflare's D1. `node src/build.mjs --serve` previews with this same file.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import * as notes from '../functions/api/voice/index.js';
import * as admin from '../functions/api/voice/admin.js';
import * as helpful from '../functions/api/voice/[id]/helpful.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.pdf': 'application/pdf',
};
const MAX_BODY = 16 * 1024;
const SAFE = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' };

// The little of D1's interface that the handlers use.
function openD1(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const sql = new DatabaseSync(file);
  sql.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  const stmt = (q, args = []) => ({
    bind: (...a) => stmt(q, a),
    all: async () => ({ results: sql.prepare(q).all(...args) }),
    first: async () => sql.prepare(q).get(...args) ?? null,
    run: async () => { const r = sql.prepare(q).run(...args); return { meta: { changes: Number(r.changes) } }; },
  });
  return { sql, DB: { prepare: (q) => stmt(q) } };
}

// One copy a day beside the database, the last 14 kept.
export function backup(sql, dir, keep = 14) {
  fs.mkdirSync(dir, { recursive: true });
  const to = path.join(dir, `voice-${new Date().toISOString().slice(0, 10)}.sqlite`);
  if (!fs.existsSync(to)) {
    const tmp = `${to}.tmp`;
    fs.rmSync(tmp, { force: true });
    sql.prepare('VACUUM INTO ?').run(tmp);
    fs.renameSync(tmp, to);
  }
  const old = fs.readdirSync(dir).filter((f) => /^voice-\d{4}-\d\d-\d\d\.sqlite$/.test(f)).sort().slice(0, -keep);
  for (const f of old) fs.rmSync(path.join(dir, f));
}

export function start({ site, dbFile, port, host = '127.0.0.1', adminKey = '', salt = '', backups = '', jobsApi = '' }) {
  const root = fs.realpathSync(site);
  const { sql, DB } = openD1(dbFile);
  const env = { DB, VOICE_ADMIN_KEY: adminKey, VOICE_SALT: salt };

  if (backups) {
    const run = () => { try { backup(sql, backups); } catch (e) { console.error('backup failed:', e.message); } };
    run();
    setInterval(run, 6 * 3600 * 1000).unref();
  }

  async function voice(req, res, p) {
    let mod, params = {};
    const m = p.match(/^\/api\/voice\/(\d{1,12})\/helpful$/);
    if (p === '/api/voice') mod = notes;
    else if (p === '/api/voice/admin') mod = admin;
    else if (m) { mod = helpful; params = { id: m[1] }; } else return send(res, 404, '{"error":"Not found"}');
    const handler = { GET: mod.onRequestGet, POST: mod.onRequestPost }[req.method];
    if (!handler) return send(res, 405, '{"error":"Not allowed"}');

    const chunks = []; let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > MAX_BODY) { send(res, 413, '{"error":"That note is too long."}', { connection: 'close' }); return; }
      chunks.push(c);
    }
    // Caddy writes the address it saw as the last X-Forwarded-For entry. A
    // visitor's own cf-connecting-ip is replaced, or the daily limit is theirs to skip.
    const seen = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
    const headers = { 'cf-connecting-ip': seen || req.socket.remoteAddress || 'local' };
    for (const h of ['authorization', 'content-type']) if (req.headers[h]) headers[h] = req.headers[h];
    const request = new Request(`http://jobs${req.url}`, { method: req.method, headers, body: chunks.length && req.method === 'POST' ? Buffer.concat(chunks) : undefined });
    const out = await handler({ request, env, params });
    send(res, out.status, Buffer.from(await out.arrayBuffer()), Object.fromEntries(out.headers));
  }

  // A file under the site, never outside it, never .git or a _folder. A link
  // in the repository cannot point out of the clone.
  function find(p) {
    if (p.includes('\0') || p.split('/').some((s) => s.startsWith('.') || s.startsWith('_'))) return null;
    for (const c of p.endsWith('/') ? [`${p}index.html`, `${p.slice(0, -1)}.html`] : [p, `${p}/index.html`, `${p}.html`]) {
      let f;
      try { f = fs.realpathSync(path.join(root, c)); } catch { continue; }
      if ((f === root || f.startsWith(root + path.sep)) && fs.statSync(f).isFile()) return { file: f, folder: c === `${p}/index.html` };
    }
    return null;
  }

  function page(req, res, url, p) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Not allowed');
    let status = 200;
    // /job/<slug>: job.html reads the slug from the address bar.
    let hit = find(/^\/job\/[^/]+\/?$/.test(p) ? '/job.html' : p);
    if (hit?.folder) return send(res, 301, '', { location: `${url.pathname}/${url.search}` });
    if (!hit) { status = 404; hit = find('/'); }
    if (!hit) return send(res, 404, 'Not found');
    const st = fs.statSync(hit.file);
    const etag = `W/"${st.size.toString(16)}-${Math.round(st.mtimeMs).toString(16)}"`;
    const headers = { ...SAFE, 'content-type': TYPES[path.extname(hit.file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'public, max-age=0, must-revalidate', etag };
    if (p.startsWith('/voice-admin')) headers['x-robots-tag'] = 'noindex, nofollow';
    if (status === 200 && req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
    // Read first, then answer: a pull may replace the file at any moment.
    const body = fs.readFileSync(hit.file);
    res.writeHead(status, { ...headers, 'content-length': body.length });
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  function send(res, status, body, headers = {}) {
    const type = typeof body === 'string' && body.startsWith('{') ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8';
    res.writeHead(status, { ...SAFE, 'content-type': type, 'cache-control': 'no-store', ...headers });
    res.end(body);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://jobs');
      let p;
      try { p = decodeURIComponent(url.pathname); } catch { return send(res, 400, 'Bad address'); }
      if (p === '/healthz') { sql.prepare('SELECT 1').get(); return send(res, fs.existsSync(path.join(root, 'index.html')) ? 200 : 503, 'ok'); }
      if (p === '/api/voice' || p.startsWith('/api/voice/')) return await voice(req, res, p);
      if (p.startsWith('/api/')) {
        // On the VPS Caddy sends /api/jobs to the app before it gets here.
        if (!jobsApi || req.method !== 'GET' || !/^\/api\/jobs(\/|$)/.test(p)) return send(res, 404, '{"error":"Not found"}');
        const r = await fetch(jobsApi + url.pathname + url.search);
        return send(res, r.status, Buffer.from(await r.arrayBuffer()), { 'content-type': r.headers.get('content-type') || 'application/json' });
      }
      page(req, res, url, p);
    } catch (e) {
      console.error(req.method, req.url.split('?')[0], e.message);
      if (!res.headersSent) send(res, 500, '{"error":"Something went wrong. Please try again."}'); else res.destroy();
    }
  });
  server.requestTimeout = 15000;
  server.listen(port, host);
  const stop = () => server.close(() => { sql.close(); });
  return { server, sql, stop };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { SITE = '/site', DATA = '/data', PORT = '3200', VOICE_ADMIN_KEY, VOICE_SALT } = process.env;
  if (!VOICE_ADMIN_KEY || VOICE_ADMIN_KEY.length < 24 || !VOICE_SALT) { console.error('VOICE_ADMIN_KEY and VOICE_SALT must be set (setup.sh writes them).'); process.exit(1); }
  const s = start({ site: SITE, dbFile: path.join(DATA, 'voice.sqlite'), backups: path.join(DATA, 'backups'), port: Number(PORT), host: '0.0.0.0', adminKey: VOICE_ADMIN_KEY, salt: VOICE_SALT });
  s.server.on('listening', () => console.log(`jobs site on :${PORT}`));
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { s.stop(); setTimeout(() => process.exit(0), 3000).unref(); });
}
