// Calendar entries and their memories, plus keeping a place's status in step.
import { exists, hkToday, isDay, NOW } from './common';

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export interface EventInput {
  owner: string; title: string; start_day: string; end_day: string;
  place_id: string | null; note: string | null; date_plan: number;
}

/** Validates an event from the app. `people` are the user keys allowed as owners. */
export async function cleanEvent(db: D1Database, b: Record<string, unknown>, people: string[]): Promise<EventInput | { error: string }> {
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
  return {
    owner, title, start_day: b.start_day, end_day: b.end_day,
    place_id: place, note: note || null, date_plan: owner === 'both' ? 1 : 0,
  };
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
