// /api/voice/admin: the review queue, behind VOICE_ADMIN_KEY.
import { db, json, closed, isAdmin, publicRow } from '../../../lib/voice.js';

const deny = () => json({ error: 'Wrong key.' }, 401);

export async function onRequestGet({ request, env }) {
  if (!env.VOICE_ADMIN_KEY) return json({ error: 'VOICE_ADMIN_KEY is not set on the server yet.' }, 503);
  if (!isAdmin(request, env)) return deny();
  const D = await db(env).catch(() => null);
  if (!D) return closed();
  const status = new URL(request.url).searchParams.get('status') || 'pending';
  const { results } = await D.prepare(
    `SELECT * FROM voice WHERE status = ? ORDER BY id DESC LIMIT 200`
  ).bind(['pending', 'approved', 'rejected'].includes(status) ? status : 'pending').all();
  const counts = {};
  const c = await D.prepare(`SELECT status, COUNT(*) AS n FROM voice GROUP BY status`).all();
  for (const r of c.results || []) counts[r.status] = r.n;
  return json({ items: (results || []).map((r) => ({ ...publicRow(r), status: r.status })), counts });
}

export async function onRequestPost({ request, env }) {
  if (!env.VOICE_ADMIN_KEY) return json({ error: 'VOICE_ADMIN_KEY is not set on the server yet.' }, 503);
  if (!isAdmin(request, env)) return deny();
  const D = await db(env).catch(() => null);
  if (!D) return closed();
  let b;
  try { b = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const id = Number(b && b.id);
  const to = { approve: 'approved', reject: 'rejected', hide: 'rejected', restore: 'pending' }[b && b.action];
  if (!Number.isInteger(id) || !to) return json({ error: 'Bad request' }, 400);
  const r = await D.prepare(`UPDATE voice SET status = ?, reviewed_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?`).bind(to, id).run();
  return json({ ok: !!(r.meta && r.meta.changes), status: to });
}
