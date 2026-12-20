// Place fields: validation, create-or-update, and the JSON shape Muse reads back.
import { isDay, NOW } from './common';
import { googleId } from './google';

export const STATUSES = ['idea', 'shortlisted', 'planned', 'done', 'expired'];
export const PEOPLE = ['jonathan', 'partner'];

type Check = (v: unknown) => string | null; // returns an error message, or null when fine
const text = (max: number, required = false): Check => v =>
  v == null ? (required ? 'is required' : null) : typeof v !== 'string' ? 'must be text' : required && !v.trim() ? 'is required' : v.length > max ? `must be at most ${max} characters` : null;
const int = (min: number, max: number): Check => v => (v == null ? null : Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? null : `must be a whole number ${min}–${max}`);
const num = (min: number, max: number): Check => v => (v == null ? null : typeof v === 'number' && v >= min && v <= max ? null : `must be a number ${min}–${max}`);
const bool: Check = v => (v == null || typeof v === 'boolean' ? null : 'must be true or false');
const day: Check = v => (v == null || isDay(v) ? null : 'must be a date like 2027-01-10');
const oneOf = (list: string[]): Check => v => (v == null ? null : list.includes(v as string) ? null : 'must be one of ' + list.join(', '));
const link = (max: number): Check => v => text(max)(v) ?? (v == null || /^(https:\/\/|http:\/\/|\/)/.test(v as string) ? null : 'must be a link');
// Google's id for a place (from the app's search).
const googlePlace: Check = v => (v == null || googleId(v) ? null : 'must be a Google place id');
const countryCode: Check = v => (v == null || (typeof v === 'string' && /^[A-Z]{2}$/.test(v)) ? null : 'must be two letters like HK or JP');
// An Instagram account: "@name", "name" or a link to its page, all kept as "name".
const accountName = (v: string) => v.replace(/^(https?:\/\/)?(www\.|m\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/\/?(\?.*)?$/, '');
const account: Check = v => (v == null || (typeof v === 'string' && /^[\w.]{1,30}$/.test(v) && !/^(p|reels?|tv|stories|explore)$/i.test(v)) ? null : 'must be an Instagram account like @name');
// A three-letter currency code (HKD, JPY, TWD…) that prices can be shown in.
const code: Check = v => {
  if (v == null) return null;
  if (typeof v !== 'string' || !/^[A-Z]{3}$/.test(v)) return 'must be a currency code like HKD or JPY';
  try { new Intl.NumberFormat('en', { style: 'currency', currency: v }); return null; } catch { return 'must be a currency code like HKD or JPY'; }
};
const tags: Check = v => (v == null ? null : Array.isArray(v) && v.length <= 12 && v.every(t => typeof t === 'string' && t.length <= 30) ? null : 'must be a list of up to 12 short words');

export const PLACE_FIELDS: Record<string, Check> = {
  name: text(80, true), area: text(50, true), address: text(200), lat: num(-90, 90), lng: num(-180, 180), approx: bool,
  category: text(30), label: text(40), vibe: tags, mood: text(30), indoor_outdoor: oneOf(['indoor', 'outdoor', 'both']),
  price_per_person: int(0, 99999999), currency: code, price_from: bool, price_note: text(600), deal: text(40), hours: text(300),
  valid_until: day, booking: text(300), description: text(2000), notes: text(2000), image_url: link(500), image_alt: text(200),
  image_w: int(1, 10000), image_h: int(1, 10000), source_type: text(30), source_url: link(500), instagram: account, google_id: googlePlace, country: countryCode,
  status: oneOf(STATUSES), planned_date: day, rating: int(1, 5),
};
const NOT_NULL = new Set(['name', 'area', 'approx', 'category', 'vibe', 'price_from', 'currency', 'status']);

/** Checks the known fields in `body`. Returns column→value pairs ready for SQL, or an error. */
export function cleanPlace(body: Record<string, unknown>, creating: boolean): { values: Record<string, unknown> } | { error: string } {
  const values: Record<string, unknown> = {};
  // The old name for a Hong Kong price, still accepted (Muse may send it): it means HK$.
  if ('price_per_person_hkd' in body && !('price_per_person' in body)) {
    body = { ...body, price_per_person: body.price_per_person_hkd };
    if (!('currency' in body)) body.currency = 'HKD';
  }
  if (typeof body.currency === 'string') body = { ...body, currency: body.currency.trim().toUpperCase() };
  for (const [k, check] of Object.entries(PLACE_FIELDS)) {
    if (!(k in body)) { if (creating && (k === 'name' || k === 'area')) return { error: `${k} is required` }; continue; }
    let v = body[k];
    if (typeof v === 'string') v = v.trim();
    if (k === 'instagram' && typeof v === 'string') v = accountName(v);
    if (v === '' && !NOT_NULL.has(k)) v = null;
    if (v == null && NOT_NULL.has(k)) return { error: `${k} can’t be empty` };
    const problem = check(v);
    if (problem) return { error: `${k} ${problem}` };
    values[k] = k === 'vibe' ? JSON.stringify(v) : typeof v === 'boolean' ? (v ? 1 : 0) : v;
  }
  if ('google_id' in values) values.pin_at = values.google_id ? new Date().toISOString() : null;
  if ('lat' in values && !values.country) values.country = null; // a new pin: its country is looked up again
  return { values };
}

export const slugify = (s: string) =>
  s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'place';

export async function insertPlace(db: D1Database, id: string, values: Record<string, unknown>, addedBy: string, savedBy: string[]) {
  const cols = Object.keys(values);
  await db.batch([
    db.prepare(`INSERT INTO places (id, added_by, ${cols.join(', ')}) VALUES (?, ?, ${cols.map(() => '?').join(', ')})`).bind(id, addedBy, ...cols.map(c => values[c])),
    ...savedBy.map(k => db.prepare('INSERT OR IGNORE INTO saves (place_id, user_key) VALUES (?, ?)').bind(id, k)),
  ]);
}

export async function updatePlace(db: D1Database, id: string, values: Record<string, unknown>, savedBy: string[] = []) {
  const cols = Object.keys(values);
  const steps = savedBy.map(k => db.prepare('INSERT OR IGNORE INTO saves (place_id, user_key) VALUES (?, ?)').bind(id, k));
  if (cols.length) steps.unshift(db.prepare(`UPDATE places SET ${cols.map(c => c + ' = ?').join(', ')}, updated_at = ${NOW} WHERE id = ?`).bind(...cols.map(c => values[c]), id));
  if (steps.length) await db.batch(steps);
}

/** A location we picked from Google stays when Muse sends its own guess (unless it names another Google place). */
export async function keepPicked(db: D1Database, id: string, values: Record<string, unknown>) {
  if ('google_id' in values || !(await db.prepare('SELECT 1 FROM places WHERE id = ? AND google_id IS NOT NULL').bind(id).first())) return values;
  const { lat: _lat, lng: _lng, approx: _approx, address: _address, country: _country, ...rest } = values;
  return rest;
}

/** People keys from a `saved_by` list; anything unknown is dropped. */
export const savedByList = (v: unknown): string[] | null => (Array.isArray(v) ? [...new Set(v.filter(k => PEOPLE.includes(k as string)) as string[])] : null);

interface PlaceRow { id: string; vibe: string; approx: number; price_from: number; [k: string]: unknown }

/** Places as Muse sees them: tidy JSON, with hearts, savers and (optionally) comments. */
export async function describePlaces(db: D1Database, where: string, binds: unknown[], withComments: boolean) {
  const [places, users, hearts, saves, comments] = await db.batch([
    db.prepare(`SELECT * FROM places WHERE collection = 'places' ${where} ORDER BY created_at DESC`).bind(...binds),
    db.prepare('SELECT key, display_name FROM users'),
    db.prepare('SELECT place_id, user_key, created_at FROM hearts'),
    db.prepare('SELECT place_id, user_key FROM saves'),
    withComments ? db.prepare('SELECT id, place_id, user_key, body, created_at FROM comments ORDER BY created_at') : db.prepare('SELECT 1 WHERE 0'),
  ]);
  const name = new Map((users.results as { key: string; display_name: string }[]).map(u => [u.key, u.display_name]));
  const person = (k: string) => ({ user: k, name: name.get(k) ?? k });
  return (places.results as PlaceRow[]).map(p => {
    const h = (hearts.results as { place_id: string; user_key: string; created_at: string }[]).filter(x => x.place_id === p.id);
    const out: Record<string, unknown> = {
      ...p, slug: p.id, vibe: JSON.parse(p.vibe || '[]'), approx: !!p.approx, price_from: !!p.price_from,
      price_per_person_hkd: p.currency === 'HKD' ? p.price_per_person : null, // old name, kept for Muse
      saved_by: (saves.results as { place_id: string; user_key: string }[]).filter(x => x.place_id === p.id).map(x => x.user_key),
      hearts: h.map(x => ({ ...person(x.user_key), at: x.created_at })),
      both_hearted: PEOPLE.every(k => h.some(x => x.user_key === k)),
    };
    delete out.photos; // ours: Muse never gets them
    delete out.pin_at;
    if (withComments) out.comments = (comments.results as { id: number; place_id: string; user_key: string; body: string; created_at: string }[])
      .filter(c => c.place_id === p.id).map(c => ({ id: c.id, ...person(c.user_key), body: c.body, created_at: c.created_at }));
    return out;
  });
}
