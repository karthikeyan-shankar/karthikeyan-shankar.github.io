// POST /api/voice/:id/helpful: one "this helped me" per visitor per note.
import { db, json, closed, ipHash } from '../../../../lib/voice.js';

export async function onRequestPost({ request, env, params }) {
  const D = await db(env).catch(() => null);
  if (!D) return closed();
  const id = Number(params.id);
  if (!Number.isInteger(id) || id < 1) return json({ error: 'Not found' }, 404);
  const row = await D.prepare(`SELECT likes FROM voice WHERE id = ? AND status = 'approved'`).bind(id).first();
  if (!row) return json({ error: 'Not found' }, 404);
  const ip = await ipHash(request, env);
  const ins = await D.prepare(`INSERT OR IGNORE INTO voice_like (voice_id, ip_hash) VALUES (?, ?)`).bind(id, ip).run();
  if (ins.meta && ins.meta.changes) await D.prepare(`UPDATE voice SET likes = likes + 1 WHERE id = ?`).bind(id).run();
  const now = await D.prepare(`SELECT likes FROM voice WHERE id = ?`).bind(id).first();
  return json({ likes: now ? now.likes : row.likes });
}
