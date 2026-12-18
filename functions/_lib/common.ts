// Small pieces every route uses: JSON replies, ids, dates and SQL snippets.

export const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
export const fail = (status: number, error: string) => reply({ error }, status);

/** The body as a JSON object, or null when it isn't one. */
export async function readJson(request: Request) {
  const body = await request.json().catch(() => null);
  return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
}

/** SQL for the current time as ISO 8601 UTC, the format every timestamp column uses. */
export const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";

export const newId = (prefix: string) => prefix + '-' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);

export const exists = (db: D1Database, table: 'places' | 'events' | 'photos', id: string) =>
  db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).bind(id).first();

/** A real calendar day written like 2027-01-10 (so 2027-02-30 is not). */
export const isDay = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && new Date(v + 'T00:00:00Z').toISOString().startsWith(v);

/** A day from 1901 through today, for things that already happened. */
export const isPastDay = (v: unknown): v is string => isDay(v) && v >= '1901-01-01' && v <= hkToday();

/** "Sat, 2 Jan", for notifications. */
export const dayName = (day: string) => new Date(day + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

export const hkToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
