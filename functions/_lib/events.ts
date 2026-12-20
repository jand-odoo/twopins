// Calendar entries and their memories, plus keeping a place's status in step.
import { exists, hkToday, isDay, newId, NOW } from './common';
import { cleanPhotos, photoList } from './photos';

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export interface EventInput {
  owner: string; title: string; start_day: string; end_day: string;
  place_id: string | null; note: string | null; date_plan: number; photo: string | null; photo_more: string | null;
}
/** An event as stored. */
export interface EventRow extends EventInput {
  id: string; visited: number; skipped: number; added_visit: number; created_by: string;
  memory_note: string | null; memory_photo: string | null; memory_more: string | null;
}

/** SQL for "after everything already on that day" (binds the day). */
export const lastOnDay = '(SELECT COALESCE(MAX(position), 0) + 1 FROM events WHERE start_day = ?)';

/** Validates an event. `people` are the user keys allowed as owners; `old` keeps its photos (all, or the ones after the cover) when an older app version doesn't send `photos`. */
export async function cleanEvent(db: D1Database, b: Record<string, unknown>, people: string[], old?: EventRow): Promise<EventInput | { error: string }> {
  const owner = str(b.owner);
  if (![...people, 'both'].includes(owner)) return { error: 'owner must be one of ' + [...people, 'both'].join(', ') };
  const title = str(b.title);
  if (!title || title.length > 100) return { error: 'title is required (max 100 characters)' };
  if (!isDay(b.start_day) || !isDay(b.end_day)) return { error: 'start_day and end_day must be dates like 2027-01-10' };
  if (b.end_day < b.start_day) return { error: 'end_day must be on or after start_day' };
  const place = owner === 'both' && typeof b.place_id === 'string' && b.place_id ? b.place_id : null;
  if (place && !(await exists(db, 'places', place))) return { error: 'No such place' };
  const note = str(b.note);
  if (note.length > 600) return { error: 'note must be at most 600 characters' };
  const now = old ? photoList(old.photo, old.photo_more) : [];
  const sent = 'photos' in b ? b.photos : 'photo' in b ? photoList(str(b.photo) || null, old?.photo_more ?? null) : now;
  const pics = await cleanPhotos(db, sent, b.photos_were, now);
  if ('error' in pics) return pics;
  return {
    owner, title, start_day: b.start_day, end_day: b.end_day,
    place_id: place, note: note || null, date_plan: owner === 'both' ? 1 : 0, photo: pics.cover, photo_more: pics.more,
  };
}

export async function insertEvent(db: D1Database, e: EventInput, by: string) {
  const id = newId('event');
  await db.prepare(`INSERT INTO events (id, owner, title, start_day, end_day, place_id, note, date_plan, photo, photo_more, created_by, position)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${lastOnDay})`)
    .bind(id, e.owner, e.title, e.start_day, e.end_day, e.place_id, e.note, e.date_plan, e.photo, e.photo_more, by, e.start_day).run();
  await syncPlaceStatus(db, e.place_id);
  return id;
}

export async function updateEvent(db: D1Database, old: EventRow, e: EventInput) {
  // Moving to another day puts it at the end of that day's list.
  const moved = e.start_day !== old.start_day;
  // New days are a new plan, so a "We didn't go" no longer applies.
  const replanned = moved || e.end_day !== old.end_day;
  await db.prepare(`UPDATE events SET owner = ?, title = ?, start_day = ?, end_day = ?, start_time = NULL, end_time = NULL, place_id = ?, note = ?, date_plan = ?, photo = ?, photo_more = ?,
                    position = ${moved ? lastOnDay : 'position'}, ${replanned ? 'skipped = 0, ' : ''}updated_at = ${NOW} WHERE id = ?`)
    .bind(...[e.owner, e.title, e.start_day, e.end_day, e.place_id, e.note, e.date_plan, e.photo, e.photo_more, ...(moved ? [e.start_day] : []), old.id]).run();
  await syncPlaceStatus(db, old.place_id);
  if (e.place_id !== old.place_id) await syncPlaceStatus(db, e.place_id);
}

/** A planned date moves its place to "planned"; dropping the last one moves it back to "shortlisted". */
export async function syncPlaceStatus(db: D1Database, placeId: string | null) {
  if (!placeId) return;
  const next = await db.prepare("SELECT start_day FROM events WHERE place_id = ? AND owner = 'both' AND visited = 0 AND end_day >= ? ORDER BY start_day LIMIT 1")
    .bind(placeId, hkToday()).first<{ start_day: string }>();
  const place = await db.prepare('SELECT status FROM places WHERE id = ?').bind(placeId).first<{ status: string }>();
  if (!place) return;
  if (next)  // planning a (re)visit puts the place back on the to-do list
    await db.prepare(`UPDATE places SET status = 'planned', planned_date = ?, updated_at = ${NOW} WHERE id = ?`).bind(next.start_day, placeId).run();
  else
    await db.prepare(`UPDATE places SET status = CASE status WHEN 'planned' THEN 'shortlisted' ELSE status END, planned_date = NULL, updated_at = ${NOW} WHERE id = ?`).bind(placeId).run();
}

/** Sets (or with null, clears) one person's rating of a memory. The other person's stays as it is. */
export async function rateMemory(db: D1Database, id: string, who: string, rating: number | null) {
  if (rating == null) await db.prepare('DELETE FROM memory_ratings WHERE event_id = ? AND user_key = ?').bind(id, who).run();
  else await db.prepare('INSERT INTO memory_ratings (event_id, user_key, rating) VALUES (?, ?, ?) ON CONFLICT(event_id, user_key) DO UPDATE SET rating = excluded.rating').bind(id, who, rating).run();
}

/** A memory means we went: the place is done (unless another date there is still coming up) and keeps that memory's rating (our average, rounded). */
export async function markDone(db: D1Database, placeId: string | null, memoryId: string | null) {
  if (!placeId) return;
  const upcoming = await db.prepare("SELECT 1 FROM events WHERE place_id = ? AND owner = 'both' AND visited = 0 AND end_day >= ?").bind(placeId, hkToday()).first();
  await db.prepare(`UPDATE places SET status = CASE WHEN ? THEN status ELSE 'done' END, rating = COALESCE((SELECT CAST(ROUND(AVG(rating)) AS INTEGER) FROM memory_ratings WHERE event_id = ?), rating), updated_at = ${NOW} WHERE id = ?`)
    .bind(upcoming ? 1 : 0, memoryId, placeId).run();
}

/** Dates together that are over count as visited by themselves, unless we said we didn't go. Runs whenever the app loads. */
export async function settlePastDates(db: D1Database) {
  const { results } = await db.prepare(`UPDATE events SET visited = 1, updated_at = ${NOW}
    WHERE owner = 'both' AND (date_plan = 1 OR place_id IS NOT NULL) AND visited = 0 AND skipped = 0 AND end_day < ? RETURNING place_id`)
    .bind(hkToday()).all<{ place_id: string | null }>();
  for (const placeId of new Set(results.map(r => r.place_id))) await markDone(db, placeId, null);
}

/** We didn't go after all: the date stays in the calendar, its memory goes, and the place is no longer done (unless we've been there another time). */
export async function skipDate(db: D1Database, id: string, placeId: string | null) {
  await db.prepare(`UPDATE events SET visited = 0, skipped = 1, memory_note = NULL, memory_photo = NULL, memory_more = NULL, updated_at = ${NOW} WHERE id = ?`).bind(id).run();
  await db.prepare('DELETE FROM memory_ratings WHERE event_id = ?').bind(id).run();
  await unvisit(db, placeId);
}

/** A visit there no longer counts: the place goes back on the to-do list, unless we've been another time. */
async function unvisit(db: D1Database, placeId: string | null) {
  await db.prepare(`UPDATE places SET status = 'shortlisted', updated_at = ${NOW} WHERE id = ? AND status = 'done'
    AND NOT EXISTS (SELECT 1 FROM events WHERE place_id = places.id AND visited = 1)`).bind(placeId).run();
  await syncPlaceStatus(db, placeId);
}

/** Sets where a date or memory was. A visit named after its place takes the new place's name. */
export async function moveEvent(db: D1Database, old: EventRow, placeId: string | null) {
  if (placeId === old.place_id) return;
  await db.prepare(`UPDATE events SET place_id = ?1, updated_at = ${NOW},
      title = CASE WHEN added_visit = 1 AND title = (SELECT name FROM places WHERE id = ?2) THEN COALESCE((SELECT name FROM places WHERE id = ?1), title) ELSE title END WHERE id = ?3`)
    .bind(placeId, old.place_id, old.id).run();
  await unvisit(db, old.place_id);
  if (old.visited) await markDone(db, placeId, old.id); else await syncPlaceStatus(db, placeId);
}
