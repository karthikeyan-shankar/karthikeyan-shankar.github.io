/* "Your voice": notes, feedback and "I got the job" stories from visitors.
 *
 * Stored in Cloudflare D1, bound to the Pages project as DB. Nothing is shown
 * until a person approves it on /voice-admin/ (key: the VOICE_ADMIN_KEY
 * environment variable, set in the Cloudflare dashboard, never in this repo).
 * A jobs site attracts "pay us for placement" posts, which is exactly what the
 * site tells people never to do, so there is no auto-publish.
 *
 * Personal data kept: what the visitor types (name and city are optional) and
 * a one-way hash of their IP address, used only to limit spam. Phone numbers,
 * email addresses and links are removed from the text before it is stored. */

export const KINDS = ['job', 'interview', 'feedback', 'issue'];
const PER_DAY = 3;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS voice (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    company TEXT NOT NULL DEFAULT '',
    rating INTEGER NOT NULL DEFAULT 0,
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    likes INTEGER NOT NULL DEFAULT 0,
    ip_hash TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
    reviewed_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS voice_status ON voice (status, id)`,
  `CREATE INDEX IF NOT EXISTS voice_ip ON voice (ip_hash, created_at)`,
  `CREATE TABLE IF NOT EXISTS voice_like (
    voice_id INTEGER NOT NULL,
    ip_hash TEXT NOT NULL,
    PRIMARY KEY (voice_id, ip_hash)
  )`,
];

let ready = null;
export function db(env) {
  if (!env || !env.DB) return null;
  if (!ready) ready = (async () => { for (const s of SCHEMA) await env.DB.prepare(s).run(); })().catch((e) => { ready = null; throw e; });
  return ready.then(() => env.DB);
}

export const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });

export const closed = () => json({ error: 'Notes are not open yet. Please try again a little later.' }, 503);

export async function ipHash(request, env) {
  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'local';
  const data = new TextEncoder().encode(ip + '|' + (env.VOICE_SALT || 'nextstep4u-jobs-voice'));
  const buf = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(buf)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* Text a visitor typed: trimmed, one line where it should be, and without
 * anything that would let a stranger contact them or a spammer advertise. */
export function clean(s, max, multiline = false) {
  let t = String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  t = t.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email removed]');
  t = t.replace(/https?:\/\/\S+|www\.\S+/gi, '[link removed]');
  // Bare domains only in lower case, so "ASP.NET" or "Node.js" stay as written.
  t = t.replace(/\b[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|in|net|org|io|xyz|info|link|ly|me)(\/\S*)?\b/g, '[link removed]');
  t = t.replace(/(\+?\d[\d\s-]{7,}\d)/g, (m) => (m.replace(/\D/g, '').length >= 10 ? '[number removed]' : m));
  t = multiline ? t.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[ \t]+/g, ' ') : t.replace(/\s+/g, ' ');
  t = t.trim();
  return t.length > max ? t.slice(0, max).trim() : t;
}

export const publicRow = (r) => ({
  id: r.id, kind: r.kind, name: r.name, city: r.city, company: r.company,
  rating: r.rating, body: r.body, likes: r.likes, at: r.created_at,
});

export function isAdmin(request, env) {
  const key = env.VOICE_ADMIN_KEY || '';
  const got = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (key.length < 12 || got.length !== key.length) return false;
  let diff = 0;
  for (let i = 0; i < key.length; i++) diff |= key.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

export { PER_DAY };
