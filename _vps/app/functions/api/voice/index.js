// GET /api/voice: approved notes, newest first. POST /api/voice: a new note, held for review.
import { db, json, closed, ipHash, clean, publicRow, KINDS, PER_DAY } from '../../../lib/voice.js';

export async function onRequestGet({ env }) {
  const D = await db(env).catch(() => null);
  if (!D) return json({ ready: false, items: [], stats: { notes: 0, jobs: 0 } });
  const { results } = await D.prepare(
    `SELECT id, kind, name, city, company, rating, body, likes, created_at FROM voice WHERE status = 'approved' ORDER BY id DESC LIMIT 120`
  ).all();
  const items = (results || []).map(publicRow);
  const stats = { notes: items.length, jobs: items.filter((i) => i.kind === 'job').length };
  return json({ ready: true, items, stats }, 200, { 'cache-control': 'public, max-age=30' });
}

export async function onRequestPost({ request, env }) {
  const D = await db(env).catch(() => null);
  if (!D) return closed();
  let b;
  try { b = await request.json(); } catch { return json({ error: 'That did not arrive properly. Please try again.' }, 400); }
  if (!b || typeof b !== 'object') return json({ error: 'That did not arrive properly. Please try again.' }, 400);

  // A hidden field people never see, and a form filled in under 3 seconds: bots.
  // Answer as if it worked so they learn nothing.
  if (b.website || (Number(b.ms) > 0 && Number(b.ms) < 3000)) return json({ ok: true }, 201);

  const kind = KINDS.includes(b.kind) ? b.kind : 'feedback';
  const body = clean(b.body, 600, true);
  if (body.replace(/\[(link|email|number) removed\]/g, '').trim().length < 10) {
    return json({ error: 'Please write a little more (at least 10 letters).' }, 400);
  }
  const name = clean(b.name, 40);
  const city = clean(b.city, 40);
  const company = kind === 'job' || kind === 'interview' ? clean(b.company, 60) : '';
  const rating = Math.max(0, Math.min(5, Math.round(Number(b.rating) || 0)));

  const ip = await ipHash(request, env);
  const recent = await D.prepare(
    `SELECT COUNT(*) AS n FROM voice WHERE ip_hash = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 day')`
  ).bind(ip).first();
  if (recent && recent.n >= PER_DAY) return json({ error: 'Thank you! You have sent a few notes today already. Please try again tomorrow.' }, 429);

  await D.prepare(`INSERT INTO voice (kind, name, city, company, rating, body, ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(kind, name, city, company, rating, body, ip).run();
  return json({ ok: true }, 201);
}
