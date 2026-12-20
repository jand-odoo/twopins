// Muse's side of the calendar: /api/muse/plans. It can see everything, and add, change or remove plans.
// Dates we've been on are memories: those it can read but never touch.
import type { Env } from './auth';
import { dayName, fail, hkToday, isDay, readJson, reply } from './common';
import { cleanEvent, insertEvent, settlePastDates, syncPlaceStatus, updateEvent, type EventRow } from './events';
import { photoList, receiveImage } from './photos';
import { PEOPLE } from './places';
import type { Ping } from './push';

const FIELDS = ['owner', 'title', 'start_day', 'end_day', 'place_id', 'note'];
const SELECT = `SELECT e.*, p.name AS place_name, p.area AS place_area, p.image_url AS place_image,
  (SELECT json_group_object(user_key, rating) FROM memory_ratings WHERE event_id = e.id) AS ratings FROM events e LEFT JOIN places p ON p.id = e.place_id`;
type Row = EventRow & { place_name: string | null; place_area: string | null; place_image: string | null; ratings: string };

/** Our ratings: `ratings` by person, `rating` is the average (rounded). */
const rated = (e: Row) => {
  const ratings = JSON.parse(e.ratings) as Record<string, number>, all = Object.values(ratings);
  return { rating: all.length ? Math.round(all.reduce((a, b) => a + b, 0) / all.length) : null, ratings };
};
const shape = (e: Row) => ({
  id: e.id, owner: e.owner, title: e.title, start_day: e.start_day, end_day: e.end_day, note: e.note,
  place: e.place_id ? { id: e.place_id, name: e.place_name, area: e.place_area } : null,
  has_picture: !!e.photo, added_by: e.created_by,
  status: e.visited ? 'visited' : e.skipped ? 'didnt_go' : e.end_day < hkToday() ? 'past' : 'upcoming',
  memory: e.visited ? { note: e.memory_note, ...rated(e), has_photo: !!e.memory_photo } : null,
});
const readPlan = (db: D1Database, id: string) => db.prepare(`${SELECT} WHERE e.id = ?`).bind(id).first<Row>();

/** What's wrong with the fields Muse sent, beyond what cleanEvent checks (that one quietly drops a misfit place). */
function problem(body: Record<string, unknown>, owner: unknown) {
  if (body.place_id != null && typeof body.place_id !== 'string') return 'place_id must be a place id, or null';
  if (body.place_id && owner !== 'both') return "place_id needs owner 'both'";
  if (body.note != null && typeof body.note !== 'string') return 'note must be text';
  return null;
}

export async function musePlans(request: Request, env: Env, path: string, outbox: Ping[]): Promise<Response> {
  const db = env.DB, method = request.method, url = new URL(request.url);
  const tell = (title: string, e: { title: string; start_day: string }) => outbox.push({ from: 'muse', title, body: `${e.title} · ${dayName(e.start_day)}` });
  await settlePastDates(db);

  // GET /plans?when=upcoming|past|all, or ?from=&to= (days) -> the plans, soonest first, and who the owners are.
  if (path === 'plans' && method === 'GET') {
    const from = url.searchParams.get('from'), to = url.searchParams.get('to');
    const when = url.searchParams.get('when') ?? (from || to ? 'all' : 'upcoming');
    if (!['upcoming', 'past', 'all'].includes(when)) return fail(400, 'when must be one of upcoming, past, all');
    if ((from && !isDay(from)) || (to && !isDay(to))) return fail(400, 'from and to must be dates like 2027-01-10');
    const today = hkToday();
    const where = ['e.end_day >= ?', 'e.start_day <= ?', ...(when === 'upcoming' ? ['e.end_day >= ? AND e.visited = 0 AND e.skipped = 0'] : when === 'past' ? ['(e.end_day < ? OR e.visited = 1 OR e.skipped = 1)'] : [])];
    const [plans, users] = await db.batch([
      db.prepare(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY e.start_day, e.position, e.created_at`).bind(from ?? '0000', to ?? '9999', ...(when === 'all' ? [] : [today])),
      db.prepare('SELECT key, display_name AS name FROM users ORDER BY key'),
    ]);
    return reply({ today, people: users.results, plans: (plans.results as Row[]).map(shape) });
  }

  // POST /plans -> add one. The same plan sent twice is only added once.
  if (path === 'plans' && method === 'POST') {
    const body = await readJson(request);
    if (!body) return fail(400, 'Send a JSON object');
    const owner = body.owner ?? 'both';
    const e = await cleanEvent(db, { ...body, owner, end_day: body.end_day ?? body.start_day, photos: [] }, PEOPLE);
    const wrong = problem(body, owner) ?? ('error' in e ? e.error : null);
    if (wrong || 'error' in e) return fail(400, wrong!);
    const same = await db.prepare('SELECT id FROM events WHERE owner = ? AND title = ? AND start_day = ? AND end_day = ?').bind(e.owner, e.title, e.start_day, e.end_day).first<{ id: string }>();
    if (same) return reply({ id: same.id, created: false, plan: shape((await readPlan(db, same.id))!) });
    const id = await insertEvent(db, e, 'muse');
    tell('Muse added a plan', e);
    return reply({ id, created: true, plan: shape((await readPlan(db, id))!) }, 201);
  }

  const m = path.match(/^plans\/([\w-]+)(\/image)?$/);
  if (!m) return fail(404, 'Not found. Plan routes: GET/POST /api/muse/plans, GET/PATCH/DELETE /api/muse/plans/:id, PUT/DELETE /api/muse/plans/:id/image');
  const old = await readPlan(db, m[1]);
  if (!old) return fail(404, 'No such plan');
  if (!m[2] && method === 'GET') return reply({ plan: shape(old) });
  if (old.visited) return fail(409, 'You already went on this one: memories can only be changed in the app');

  // PUT /plans/:id/image -> its picture (bytes or {"url"}); DELETE takes it off (our next photo, if there is one, takes its place). Not for plans whose place has a picture.
  if (m[2]) {
    if (method === 'DELETE') {
      const [, next = null, ...rest] = photoList(old.photo, old.photo_more); // the file goes with the next photo sweep
      await db.prepare('UPDATE events SET photo = ?, photo_more = ? WHERE id = ?').bind(next, rest.length ? JSON.stringify(rest) : null, old.id).run();
      return reply({ plan: shape({ ...old, photo: next }) });
    }
    if (method !== 'PUT' && method !== 'POST') return fail(405, 'Use PUT with image bytes or {"url": …}, or DELETE');
    if (old.place_image) return fail(409, 'This plan shows its place’s picture: use PUT /api/muse/places/:id/image');
    const got = await receiveImage(request, env, 'muse');
    if ('error' in got) return fail(got.status, got.error);
    await db.prepare('UPDATE events SET photo = ? WHERE id = ?').bind(got.saved.id, old.id).run();
    return reply({ plan: shape({ ...old, photo: got.saved.id }) });
  }

  // PATCH /plans/:id -> change only the fields sent. Moving start_day alone keeps the plan's length.
  if (method === 'PATCH') {
    const body = await readJson(request);
    if (!body) return fail(400, 'Send a JSON object');
    if (!FIELDS.some(k => k in body)) return fail(400, 'No known fields to update. Fields: ' + FIELDS.join(', '));
    const next: Record<string, unknown> = { ...Object.fromEntries(FIELDS.map(k => [k, old[k as keyof Row]])), ...body, photos: photoList(old.photo, old.photo_more), photos_were: undefined };
    if ('start_day' in body && !('end_day' in body) && isDay(body.start_day))
      next.end_day = new Date(Date.parse(body.start_day) + Date.parse(old.end_day) - Date.parse(old.start_day)).toISOString().slice(0, 10);
    const e = await cleanEvent(db, next, PEOPLE);
    const wrong = problem(body, next.owner) ?? ('error' in e ? e.error : null);
    if (wrong || 'error' in e) return fail(400, wrong!);
    await updateEvent(db, old, e);
    tell('Muse changed a plan', e);
    return reply({ plan: shape((await readPlan(db, old.id))!) });
  }
  if (method === 'DELETE') {
    await db.prepare('DELETE FROM events WHERE id = ?').bind(old.id).run();
    await syncPlaceStatus(db, old.place_id);
    tell('Muse removed a plan', old);
    return reply({ ok: true, removed: shape(old) });
  }
  return fail(405, 'Method not allowed');
}
