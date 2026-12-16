// Two Pins API for the app (Cloudflare Pages Function, all /api/* routes).
// Every request must come from one of the two people in the `users` table.
import { callerEmail, type Env } from '../_lib/auth';

interface User { key: string; email: string; display_name: string; initial: string }

const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fail = (status: number, error: string) => reply({ error }, status);

const PLACE_FIELDS = ['name', 'area', 'address', 'lat', 'lng', 'approx', 'category', 'label', 'vibe', 'mood', 'indoor_outdoor',
  'price_per_person_hkd', 'price_from', 'price_note', 'deal', 'hours', 'valid_until', 'booking', 'description', 'notes',
  'image_url', 'image_alt', 'image_w', 'image_h', 'source_type', 'source_url', 'status', 'planned_date', 'rating'] as const;

const STATUSES = ['idea', 'shortlisted', 'planned', 'done', 'expired'];
const slugify = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'place';

async function everything(db: D1Database) {
  const [users, places, saves, hearts, comments] = await db.batch([
    db.prepare('SELECT key, display_name, initial FROM users ORDER BY key'),
    db.prepare("SELECT * FROM places WHERE collection = 'places' ORDER BY created_at DESC"),
    db.prepare('SELECT place_id, user_key FROM saves'),
    db.prepare('SELECT place_id, user_key FROM hearts'),
    db.prepare('SELECT id, place_id, user_key, body, created_at FROM comments ORDER BY created_at'),
  ]);
  return { users: users.results, places: places.results, saves: saves.results, hearts: hearts.results, comments: comments.results };
}

export const onRequest: PagesFunction<Env> = async ({ request, env, params }) => {
  const email = await callerEmail(request, env);
  if (!email) return fail(401, 'Not signed in');
  const me = await env.DB.prepare('SELECT * FROM users WHERE lower(email) = ?').bind(email).first<User>();
  if (!me) return fail(403, 'This account is not allowed');

  const path = ((params.route as string[] | undefined) ?? []).join('/');
  const method = request.method;
  const db = env.DB;

  // GET /api/bootstrap -> everything the app shows, plus who "me" is.
  if (method === 'GET' && path === 'bootstrap') return reply({ me: me.key, ...(await everything(db)) });

  // POST /api/places -> add a place by hand.
  if (method === 'POST' && path === 'places') {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const area = typeof body?.area === 'string' ? body.area.trim() : '';
    if (!name || name.length > 80) return fail(400, 'name is required (max 80 characters)');
    if (!area || area.length > 50) return fail(400, 'area is required (max 50 characters)');
    const price = body?.price_per_person_hkd;
    if (price != null && !(Number.isInteger(price) && (price as number) >= 0 && (price as number) <= 999999)) return fail(400, 'price_per_person_hkd must be a whole number 0–999999');
    const savedBy = Array.isArray(body?.saved_by) ? (body!.saved_by as unknown[]).filter(k => k === 'jonathan' || k === 'partner') as string[] : [me.key];
    let id = slugify(name + '-' + area);
    if (await db.prepare('SELECT 1 FROM places WHERE id = ?').bind(id).first()) id += '-' + Date.now().toString(36);
    await db.batch([
      db.prepare(`INSERT INTO places (id, name, area, category, price_per_person_hkd, description, source_type, added_by)
                  VALUES (?, ?, ?, ?, ?, ?, 'manual', ?)`)
        .bind(id, name, area, typeof body?.category === 'string' ? body.category : 'other', price ?? null, 'Added manually.', me.key),
      ...(savedBy.length ? savedBy : [me.key]).map(k => db.prepare('INSERT OR IGNORE INTO saves (place_id, user_key) VALUES (?, ?)').bind(id, k)),
    ]);
    return reply({ id }, 201);
  }

  const m = path.match(/^places\/([^/]+)(?:\/(heart|saves|comments))?$/);
  if (!m) return fail(404, 'Not found');
  const [, placeId, sub] = m;
  if (!(await db.prepare('SELECT 1 FROM places WHERE id = ?').bind(placeId).first())) return fail(404, 'No such place');

  // PATCH /api/places/:id -> update fields (status etc.).
  if (method === 'PATCH' && !sub) {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const keys = PLACE_FIELDS.filter(k => k in body);
    if (!keys.length) return fail(400, 'No known fields to update');
    if ('status' in body && !STATUSES.includes(body.status as string)) return fail(400, 'status must be one of ' + STATUSES.join(', '));
    if (body.rating != null && !(Number.isInteger(body.rating) && (body.rating as number) >= 1 && (body.rating as number) <= 5)) return fail(400, 'rating must be 1–5');
    const values = keys.map(k => (k === 'vibe' && Array.isArray(body[k]) ? JSON.stringify(body[k]) : body[k] ?? null));
    await db.prepare(`UPDATE places SET ${keys.map(k => k + ' = ?').join(', ')}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`)
      .bind(...values, placeId).run();
    return reply({ ok: true });
  }

  // PUT / DELETE /api/places/:id/heart -> heart or un-heart as me.
  if (sub === 'heart' && (method === 'PUT' || method === 'DELETE')) {
    await db.prepare(method === 'PUT' ? 'INSERT OR IGNORE INTO hearts (place_id, user_key) VALUES (?, ?)' : 'DELETE FROM hearts WHERE place_id = ? AND user_key = ?')
      .bind(placeId, me.key).run();
    return reply({ ok: true });
  }

  // POST /api/places/:id/saves -> add savers (when the same place is added twice).
  if (sub === 'saves' && method === 'POST') {
    const body = (await request.json().catch(() => ({}))) as { users?: unknown[] };
    const keys = (body.users ?? [me.key]).filter(k => k === 'jonathan' || k === 'partner') as string[];
    await db.batch(keys.map(k => db.prepare('INSERT OR IGNORE INTO saves (place_id, user_key) VALUES (?, ?)').bind(placeId, k)));
    return reply({ ok: true });
  }

  // POST /api/places/:id/comments -> add a note as me.
  if (sub === 'comments' && method === 'POST') {
    const body = (await request.json().catch(() => ({}))) as { body?: unknown };
    const text = typeof body.body === 'string' ? body.body.trim() : '';
    if (!text || text.length > 350) return fail(400, 'body is required (max 350 characters)');
    const row = await db.prepare('INSERT INTO comments (place_id, user_key, body) VALUES (?, ?, ?) RETURNING id, place_id, user_key, body, created_at')
      .bind(placeId, me.key, text).first();
    return reply(row, 201);
  }

  return fail(405, 'Method not allowed');
};
