// Calendar entries and their memories, plus keeping a place's status in step.

export const hkToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && new Date(v + 'T00:00:00Z').toISOString().startsWith(v);
const isTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export interface EventInput {
  owner: string; title: string; start_day: string; end_day: string; start_time: string | null; end_time: string | null;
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
  const timed = b.start_time != null || b.end_time != null;
  if (timed && !(isTime(b.start_time) && isTime(b.end_time))) return { error: 'start_time and end_time must both be times like 18:30' };
  if (timed && b.start_day === b.end_day && (b.end_time as string) <= (b.start_time as string)) return { error: 'end_time must be after start_time' };
  const place = owner === 'both' && typeof b.place_id === 'string' && b.place_id ? b.place_id : null;
  if (place && !(await db.prepare('SELECT 1 FROM places WHERE id = ?').bind(place).first())) return { error: 'No such place' };
  const note = str(b.note);
  if (note.length > 600) return { error: 'note must be at most 600 characters' };
  return {
    owner, title, start_day: b.start_day, end_day: b.end_day, start_time: timed ? (b.start_time as string) : null, end_time: timed ? (b.end_time as string) : null,
    place_id: place, note: note || null, date_plan: owner === 'both' ? 1 : 0,
  };
}

/** A planned date moves its place to "planned"; dropping the last one moves it back to "shortlisted". */
export async function syncPlaceStatus(db: D1Database, placeId: string | null) {
  if (!placeId) return;
  const today = hkToday();
  const next = await db.prepare("SELECT start_day FROM events WHERE place_id = ? AND owner = 'both' AND visited = 0 AND end_day >= ? ORDER BY start_day LIMIT 1")
    .bind(placeId, today).first<{ start_day: string }>();
  const place = await db.prepare('SELECT status FROM places WHERE id = ?').bind(placeId).first<{ status: string }>();
  if (!place) return;
  const stamp = "updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')";
  if (next)  // planning a (re)visit puts the place back on the to-do list
    await db.prepare(`UPDATE places SET status = 'planned', planned_date = ?, ${stamp} WHERE id = ?`).bind(next.start_day, placeId).run();
  else
    await db.prepare(`UPDATE places SET status = CASE status WHEN 'planned' THEN 'shortlisted' ELSE status END, planned_date = NULL, ${stamp} WHERE id = ?`).bind(placeId).run();
}
