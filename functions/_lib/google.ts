// Place search with Google (Places API). The key stays on the server; our phones only talk to us.
// A daily limit keeps us inside Google's free amount, whatever goes wrong.
import type { Env } from './auth';
import { hkToday, newId, NOW } from './common';

const DAY_LIMIT = 300;      // calls to Google a day, all kinds together
const REFRESH_DAYS = 25;    // a pin from Google is looked up again after this
const PER_LOAD = 3;         // places looked up in the background each time the app loads
const HONG_KONG = { lat: 22.32, lng: 114.17 };

export class SearchError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

interface Found {
  id: string; displayName?: { text: string }; formattedAddress?: string; location?: { latitude: number; longitude: number };
  addressComponents?: { longText?: string; shortText?: string; types?: string[] }[];
}

/** Counts this call against today's limit; false once it's used up. */
async function mayCall(db: D1Database) {
  const day = hkToday();
  const row = await db.prepare(`INSERT INTO settings (key, value) VALUES ('google_calls', ?1 || ':1') ON CONFLICT(key) DO UPDATE SET
      value = ?1 || ':' || (CASE WHEN value LIKE ?1 || ':%' THEN CAST(substr(value, 12) AS INTEGER) + 1 ELSE 1 END) RETURNING value`)
    .bind(day).first<{ value: string }>();
  return Number(row?.value.slice(11)) <= DAY_LIMIT;
}

async function google<T>(env: Env, path: string, fields: string, body?: unknown): Promise<T> {
  if (!env.GOOGLE_PLACES_KEY) throw new SearchError(503, 'Google search isn’t set up');
  if (!(await mayCall(env.DB))) throw new SearchError(429, 'That’s enough searching for today');
  let res: Response;
  try {
    res = await fetch('https://places.googleapis.com/v1/' + path, {
      method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(8_000),
      headers: { 'x-goog-api-key': env.GOOGLE_PLACES_KEY, 'x-goog-fieldmask': fields, 'content-type': 'application/json' },
    });
  } catch { throw new SearchError(502, 'Google didn’t answer'); }
  if (!res.ok) {
    console.warn('google', path.split('?')[0], res.status);
    throw new SearchError(res.status === 404 ? 404 : 502, 'Google didn’t answer');
  }
  return res.json();
}

const part = (p: Found, type: string) => p.addressComponents?.find(c => c.types?.includes(type));
const countryOf = (p: Found) => { const c = part(p, 'country')?.shortText ?? ''; return /^[A-Z]{2}$/.test(c) ? c : ''; };
/** The part of town, as we'd say it: Sai Ying Pun, Shibuya, Xinyi District. */
const areaOf = (p: Found) => (['neighborhood', 'sublocality_level_1', 'locality', 'administrative_area_level_2', 'administrative_area_level_1']
  .map(t => part(p, t)?.longText).find(Boolean) ?? '').slice(0, 50);

export const googleId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{10,200}$/.test(v);

/** Places matching what's typed so far, those near our latest dates first. `session` groups the typing into one search. */
export async function searchPlaces(env: Env, q: string, session: string) {
  const near = await env.DB.prepare(`SELECT p.lat, p.lng FROM events e JOIN places p ON p.id = e.place_id WHERE p.lat IS NOT NULL AND p.lng IS NOT NULL
    ORDER BY e.updated_at DESC LIMIT 1`).first<{ lat: number; lng: number }>() ?? HONG_KONG;
  type Line = { placePrediction?: { placeId: string; structuredFormat: { mainText: { text: string }; secondaryText?: { text: string } } } };
  const { suggestions = [] } = await google<{ suggestions?: Line[] }>(env, 'places:autocomplete',
    'suggestions.placePrediction.placeId,suggestions.placePrediction.structuredFormat', {
      input: q, sessionToken: session, languageCode: 'en',
      regionCode: 'us', // only how names are written: without it some Hong Kong places come back in Vietnamese
      locationBias: { circle: { center: { latitude: near.lat, longitude: near.lng }, radius: 30_000 } },
    });
  return suggestions.flatMap(({ placePrediction: p }) => (p ? [{ google_id: p.placeId, name: p.structuredFormat.mainText.text, line: p.structuredFormat.secondaryText?.text ?? '' }] : []));
}

/** Everything we keep about a picked place. */
export async function placeDetails(env: Env, id: string, session: string) {
  const p = await google<Found>(env, `places/${id}?languageCode=en&sessionToken=${encodeURIComponent(session)}`, 'id,displayName,formattedAddress,location,addressComponents');
  if (!p.location) throw new SearchError(404, 'That place has no location');
  return { google_id: p.id, name: (p.displayName?.text ?? '').slice(0, 80), area: areaOf(p), address: (p.formattedAddress ?? '').slice(0, 200), country: countryOf(p), lat: p.location.latitude, lng: p.location.longitude };
}

/** The area and country of a point on the map ('' when nothing is near). */
async function around(env: Env, lat: number, lng: number) {
  const { places = [] } = await google<{ places?: Found[] }>(env, 'places:searchNearby', 'places.addressComponents',
    { maxResultCount: 1, rankPreference: 'DISTANCE', languageCode: 'en', locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius: 2000 } } });
  return places[0] ? { area: areaOf(places[0]), country: countryOf(places[0]) } : { area: '', country: '' };
}

/** A place picked in "Where?" that isn't one of ours yet: kept as a spot, or the one we already have for it. */
export async function keepSpot(env: Env, v: Record<string, unknown>, by: string): Promise<string> {
  const db = env.DB;
  const same = v.google_id
    ? await db.prepare('SELECT id FROM places WHERE google_id = ? ORDER BY collection LIMIT 1').bind(v.google_id).first<{ id: string }>()
    : await db.prepare("SELECT id FROM places WHERE collection = 'spots' AND name = ? AND lat = ? AND lng = ?").bind(v.name, v.lat, v.lng).first<{ id: string }>();
  if (same) return same.id;
  let { area, country } = v as { area?: string; country?: string | null };
  if (!v.google_id) ({ area, country } = await around(env, v.lat as number, v.lng as number).catch(() => ({ area: '', country: null })));
  const id = newId('spot');
  await db.prepare(`INSERT INTO places (id, collection, name, area, address, lat, lng, country, google_id, pin_at, source_type, added_by)
                    VALUES (?, 'spots', ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?)`)
    .bind(id, v.name, area ?? '', v.address ?? null, v.lat, v.lng, country ?? null, v.google_id ?? null, v.google_id ? new Date().toISOString() : null, by).run();
  return id;
}

/** In the background: look up pins from Google again before they're 30 days old, and find the country of places that have none yet. */
export async function freshenPlaces(env: Env) {
  if (!env.GOOGLE_PLACES_KEY) return;
  const db = env.DB;
  const { results } = await db.prepare(`SELECT id, google_id, lat, lng FROM places WHERE (google_id IS NOT NULL AND pin_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${REFRESH_DAYS} days'))
      OR (country IS NULL AND lat IS NOT NULL AND lng IS NOT NULL) LIMIT ${PER_LOAD}`).all<{ id: string; google_id: string | null; lat: number; lng: number }>();
  for (const p of results) {
    try {
      if (!p.google_id) {
        const { country } = await around(env, p.lat, p.lng);
        await db.prepare('UPDATE places SET country = ? WHERE id = ? AND lat = ? AND lng = ?').bind(country, p.id, p.lat, p.lng).run();
        continue;
      }
      const g = await google<Found>(env, `places/${p.google_id}?languageCode=en`, 'id,location,addressComponents');
      if (g.location) await db.prepare(`UPDATE places SET google_id = ?, lat = ?, lng = ?, country = ?, pin_at = ${NOW} WHERE id = ? AND google_id = ?`)
        .bind(g.id, g.location.latitude, g.location.longitude, countryOf(g), p.id, p.google_id).run();
    } catch (e) {
      // Google no longer has it: keep our pin, forget the link.
      if (e instanceof SearchError && e.status === 404) await db.prepare('UPDATE places SET google_id = NULL, pin_at = NULL WHERE id = ?').bind(p.id).run();
      else return console.warn('freshen places', e instanceof Error ? e.message : e);
    }
  }
}
