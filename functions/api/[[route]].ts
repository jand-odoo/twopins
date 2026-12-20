// Two Pins API (Cloudflare Pages Function, all /api/* routes).
//
// /api/muse/*  Muse, the AI assistant. Needs the service key (Authorization: Bearer …).
// /api/*       The app. Needs a Cloudflare Access login that matches a row in `users`.
import { callerEmail, museAllowed, type Env } from '../_lib/auth';
import { dayName, exists, fail, hkToday, isPastDay, newId, NOW, readJson, reply } from '../_lib/common';
import { cleanPlace, describePlaces, insertPlace, keepPicked, PEOPLE, savedByList, slugify, STATUSES, updatePlace } from '../_lib/places';
import { cleanEvent, insertEvent, lastOnDay, markDone, moveEvent, rateMemory, settlePastDates, skipDate, syncPlaceStatus, updateEvent, type EventRow } from '../_lib/events';
import { freshenPlaces, googleId, keepSpot, placeDetails, SearchError, searchPlaces } from '../_lib/google';
import { musePlans } from '../_lib/muse-plans';
import { deliver, validEndpoint, validKey, type Ping } from '../_lib/push';
import { cleanPhotos, photoIdOf, photoList, photoPath, readPhoto, receiveImage, removePhoto, savePhoto, sweepPhotos } from '../_lib/photos';

interface User { key: string; email: string; display_name: string; initial: string; photo: string | null }

// Labels for the preset moods on the Us tab (same list as src/data/moods.ts); any other single emoji is a custom one.
const MOOD_LABELS: Record<string, string> = { '🥰': 'Loved', '😊': 'Happy', '🤩': 'Excited', '🥹': 'Grateful', '😌': 'Calm', '🤗': 'Need a hug',
  '🥺': 'Miss you', '🤤': 'Hungry', '🥱': 'Tired', '😴': 'Sleepy', '🥶': 'Cold', '🫠': 'Busy', '😐': 'Meh', '😫': 'Stressed', '😢': 'Sad',
  '😤': 'Annoyed', '😡': 'Angry', '😏': 'In the mood', '🤒': 'Unwell' };
/** One emoji (one grapheme with a pictograph or flag in it), as the custom mood tile sends. */
const isOneEmoji = (t: string) => t.length <= 16 && Array.from(new Intl.Segmenter().segment(t)).length === 1 && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(t);
const clip = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t);

// "Ask Muse to check now": the app sets a flag, Muse polls it (cheap: one indexed read) and acks after a sweep.
// Kept in `settings` as ISO 8601 UTC timestamps, so they compare correctly in any time zone.
const REFRESH_KEYS = ['refresh_requested_at', 'refresh_requested_by', 'last_swept_at'] as const;
async function readRefresh(db: D1Database) {
  const rows = await db.prepare('SELECT key, value FROM settings WHERE key IN (?, ?, ?)').bind(...REFRESH_KEYS).all<{ key: string; value: string }>();
  const got = Object.fromEntries(rows.results.map(r => [r.key, r.value]));
  return Object.fromEntries(REFRESH_KEYS.map(k => [k, got[k] ?? null])) as Record<(typeof REFRESH_KEYS)[number], string | null>;
}
const putSetting = (db: D1Database, key: string, value: string) =>
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, value);

// Live updates: every open app keeps a WebSocket to one shared room; after a change we tell the room,
// and it tells the apps to reload their data. These change nothing the other phone shows.
const room = (env: Env) => env.LIVE?.get(env.LIVE.idFromName('us'));
const QUIET = new Set(['refresh-request', 'muse/refresh/ack', 'push', 'photos', 'spots']);
function changed(env: Env, waitUntil: (p: Promise<unknown>) => void, request: Request, res: Response, by: string, path: string) {
  if (request.method === 'GET' || !res.ok || QUIET.has(path)) return res;
  const live = room(env);
  if (live) waitUntil(live.fetch('https://live/notify', { method: 'POST', body: JSON.stringify({ by, what: path.split('/')[0] }) }).catch(e => console.warn('live notify failed', e)));
  return res;
}

export const onRequest: PagesFunction<Env> = async ({ request, env, params, waitUntil }) => {
  const path = ((params.route as string[] | undefined) ?? []).join('/');
  // Notifications queued by the handlers go out after the reply, and only if the change worked.
  const outbox: Ping[] = [];
  const send = (res: Response) => { if (res.ok && outbox.length) waitUntil(deliver(env, outbox).catch(e => console.warn('push', e))); return res; };
  try {
    // The one open route: Muse's 30-second checker runs with no secrets at all. It only reveals when a check
    // was asked for and when Muse last swept; who pressed stays behind the key, and nothing here can be forged
    // (pressing needs the app login, acking needs the key). Never cached.
    if (path === 'muse/refresh' && request.method === 'GET' && !request.headers.has('Authorization')) {
      const { refresh_requested_at, last_swept_at } = await readRefresh(env.DB);
      return reply({ refresh_requested_at, last_swept_at });
    }
    if (path === 'muse' || path.startsWith('muse/')) {
      if (!(await museAllowed(request, env))) return fail(401, 'Missing or wrong service key');
      return send(changed(env, waitUntil, request, await muse(request, env, path.slice(5), outbox), 'muse', path));
    }
    const email = await callerEmail(request, env);
    if (!email) return fail(401, 'Not signed in');
    const me = await env.DB.prepare('SELECT * FROM users WHERE lower(email) = ?').bind(email).first<User>();
    if (!me) return fail(403, 'This account is not allowed');
    // GET /api/live (WebSocket) -> join the live room.
    if (path === 'live') {
      const live = room(env);
      if (!live) return fail(503, 'Live updates are off');
      if (request.headers.get('Upgrade') !== 'websocket') return fail(426, 'Open this as a WebSocket');
      return live.fetch(request);
    }
    return send(changed(env, waitUntil, request, await app(request, env, path, me, outbox, waitUntil), me.key, path));
  } catch (e) {
    if (e instanceof SearchError) return fail(e.status, e.message);
    console.error(e);
    return fail(500, 'Something went wrong');
  }
};

// ---------------------------------------------------------------- Muse

async function muse(request: Request, env: Env, path: string, outbox: Ping[]): Promise<Response> {
  const db = env.DB;
  const method = request.method;
  const url = new URL(request.url);

  // GET /api/muse/refresh (with the key) -> the flag, including who pressed it.
  if (path === 'refresh' && method === 'GET') return reply(await readRefresh(db));
  // POST /api/muse/refresh/ack {swept_at} -> Muse finished a sweep (leaves the request timestamp alone).
  if (path === 'refresh/ack' && method === 'POST') {
    const body = await readJson(request);
    const at = typeof body?.swept_at === 'string' ? Date.parse(body.swept_at) : NaN;
    if (!/^\d{4}-\d\d-\d\dT[\d:.]+(Z|[+-]\d\d:?\d\d)$/.test(String(body?.swept_at)) || Number.isNaN(at)) return fail(400, 'swept_at must be an ISO 8601 timestamp with a time zone');
    if (at > Date.now() + 5 * 60_000) return fail(400, 'swept_at is in the future');
    await putSetting(db, 'last_swept_at', new Date(at).toISOString()).run();
    return reply(await readRefresh(db));
  }

  if (path === 'plans' || path.startsWith('plans/')) return musePlans(request, env, path, outbox);

  // GET /api/muse/places?status=idea -> list (with hearts and savers).
  if (method === 'GET' && path === 'places') {
    const status = url.searchParams.get('status');
    if (status && !STATUSES.includes(status)) return fail(400, 'status must be one of ' + STATUSES.join(', '));
    return reply({ places: await describePlaces(db, status ? 'AND status = ?' : '', status ? [status] : [], false) });
  }

  // POST /api/muse/places -> create; with an existing slug it updates instead (same reel shared twice).
  if (method === 'POST' && path === 'places') {
    const body = await readJson(request);
    if (!body) return fail(400, 'Send a JSON object');
    const slug = body.slug ?? body.id;
    if (slug != null && (typeof slug !== 'string' || !/^[a-z0-9][a-z0-9-]{0,59}$/.test(slug))) return fail(400, 'slug must be lowercase letters, numbers and dashes (max 60)');
    const savedBy = savedByList(body.saved_by) ?? [];
    if (slug && (await exists(db, 'places', slug))) {
      const clean = cleanPlace(body, false);
      if ('error' in clean) return fail(400, clean.error);
      await updatePlace(db, slug, await keepPicked(db, slug, clean.values), savedBy);
      return reply({ id: slug, created: false, place: (await describePlaces(db, 'AND id = ?', [slug], true))[0] });
    }
    const clean = cleanPlace({ source_type: 'reel', ...body }, true);
    if ('error' in clean) return fail(400, clean.error);
    let id = (slug as string | undefined) ?? slugify(`${clean.values.name}-${clean.values.area}`);
    if (!slug && (await exists(db, 'places', id))) id += '-' + Date.now().toString(36);
    await insertPlace(db, id, clean.values, 'muse', savedBy);
    outbox.push({ from: 'muse', title: 'Muse added a place', body: `${clean.values.name} · ${clean.values.area}` });
    return reply({ id, created: true, place: (await describePlaces(db, 'AND id = ?', [id], true))[0] }, 201);
  }

  const m = path.match(/^places\/([^/]+)(\/image)?$/);
  if (!m) return fail(404, 'Not found. Muse routes: GET/POST /api/muse/places, GET/PATCH /api/muse/places/:id, PUT /api/muse/places/:id/image, /api/muse/plans (see, add, change, remove), GET /api/muse/refresh, POST /api/muse/refresh/ack');
  const id = decodeURIComponent(m[1]);
  if (!(await db.prepare("SELECT 1 FROM places WHERE id = ? AND collection = 'places'").bind(id).first())) return fail(404, 'No such place');

  // PUT (or POST) /api/muse/places/:id/image -> set the cover photo, stored as WebP.
  // Body: the image bytes (Content-Type image/*), or JSON {"url": "https://…", "alt": "…"} to fetch it.
  if (m[2]) {
    if (method !== 'PUT' && method !== 'POST') return fail(405, 'Use PUT with image bytes or {"url": …}');
    const got = await receiveImage(request, env, 'muse');
    if ('error' in got) return fail(got.status, got.error);
    const { saved, alt } = got;
    const old = await db.prepare('SELECT image_url FROM places WHERE id = ?').bind(id).first<{ image_url: string | null }>();
    await db.prepare(`UPDATE places SET image_url = ?, image_w = ?, image_h = ?, image_alt = COALESCE(?, image_alt), updated_at = ${NOW} WHERE id = ?`)
      .bind(photoPath(saved.id), saved.width, saved.height, alt, id).run();
    await removePhoto(env, photoIdOf(old?.image_url ?? null));
    return reply({ id, image: { url: photoPath(saved.id), type: saved.mime, width: saved.width, height: saved.height, bytes: saved.size } });
  }

  // GET /api/muse/places/:id -> detail with hearts and comments.
  if (method === 'GET') return reply({ place: (await describePlaces(db, 'AND id = ?', [id], true))[0] });

  // PATCH /api/muse/places/:id -> update any fields.
  if (method === 'PATCH') {
    const body = await readJson(request);
    if (!body) return fail(400, 'Send a JSON object');
    const clean = cleanPlace(body, false);
    if ('error' in clean) return fail(400, clean.error);
    const savedBy = savedByList(body.saved_by) ?? [];
    if (!Object.keys(clean.values).length && !savedBy.length) return fail(400, 'No known fields to update');
    await updatePlace(db, id, await keepPicked(db, id, clean.values), savedBy);
    return reply({ id, place: (await describePlaces(db, 'AND id = ?', [id], true))[0] });
  }
  return fail(405, 'Method not allowed');
}

// ---------------------------------------------------------------- App

async function everything(db: D1Database) {
  const [users, places, saves, hearts, comments, events, settings, moods, ratings, spots] = await db.batch([
    db.prepare('SELECT key, display_name, initial, photo FROM users ORDER BY key'),
    db.prepare("SELECT * FROM places WHERE collection = 'places' ORDER BY created_at DESC"),
    db.prepare('SELECT place_id, user_key FROM saves'),
    db.prepare('SELECT place_id, user_key FROM hearts'),
    db.prepare('SELECT id, place_id, user_key, body, created_at FROM comments ORDER BY created_at'),
    db.prepare('SELECT * FROM events ORDER BY start_day, position, created_at'),
    db.prepare('SELECT key, value FROM settings'),
    db.prepare('SELECT user_key, emoji, note, created_at FROM moods m WHERE id = (SELECT MAX(id) FROM moods WHERE user_key = m.user_key)'),
    db.prepare('SELECT event_id, user_key, rating FROM memory_ratings'),
    db.prepare("SELECT * FROM places WHERE collection = 'spots' ORDER BY created_at DESC"), // apart, so they never land in the Places list
  ]);
  return {
    users: users.results, places: places.results, spots: spots.results, saves: saves.results, hearts: hearts.results, comments: comments.results,
    events: events.results, moods: moods.results, ratings: ratings.results, settings: Object.fromEntries((settings.results as { key: string; value: string }[]).map(s => [s.key, s.value])),
  };
}

async function app(request: Request, env: Env, path: string, me: User, outbox: Ping[], waitUntil: (p: Promise<unknown>) => void): Promise<Response> {
  const db = env.DB;
  const method = request.method;

  // GET /api/bootstrap -> everything the app shows, plus who "me" is.
  if (method === 'GET' && path === 'bootstrap') {
    await settlePastDates(db).catch(e => console.warn('settle past dates', e)); // never keeps the app from opening
    waitUntil(freshenPlaces(env).catch(e => console.warn('freshen places', e)));
    return reply({ me: me.key, today: hkToday(), ...(await everything(db)) });
  }

  // Notifications for this phone: GET /api/push (our public key), POST /api/push {endpoint, keys} to turn
  // them on (we send a "they're on" message right away), DELETE /api/push {endpoint} to turn them off.
  if (path === 'push') {
    if (method === 'GET') return reply({ key: env.VAPID_PUBLIC ?? null });
    const body = await readJson(request);
    if (!body || !validEndpoint(body.endpoint)) return fail(400, 'endpoint must be a push service address');
    if (method === 'DELETE') {
      await db.prepare('DELETE FROM push_subs WHERE endpoint = ? AND user_key = ?').bind(body.endpoint, me.key).run();
      return reply({ ok: true });
    }
    if (method === 'POST') {
      const keys = body.keys as { p256dh?: unknown; auth?: unknown } | undefined;
      if (!keys || !validKey(keys.p256dh, 65) || !validKey(keys.auth, 16)) return fail(400, 'keys.p256dh and keys.auth are required');
      await db.prepare(`INSERT INTO push_subs (endpoint, user_key, p256dh, auth) VALUES (?, ?, ?, ?)
        ON CONFLICT(endpoint) DO UPDATE SET user_key = excluded.user_key, p256dh = excluded.p256dh, auth = excluded.auth`)
        .bind(body.endpoint, me.key, keys.p256dh, keys.auth).run();
      if (body.hello) outbox.push({ from: me.key, to: body.endpoint as string, title: 'Notifications on', body: 'You’re all set 💕' });
      return reply({ ok: true }, 201);
    }
  }

  // POST /api/mood {emoji, note?} -> how I'm feeling now (one emoji, note up to 80 characters).
  // An empty emoji clears my mood (kept as a row so the history shows it).
  if (method === 'POST' && path === 'mood') {
    const body = await readJson(request);
    if (!body) return fail(400, 'Send a JSON object');
    const emoji = typeof body.emoji === 'string' ? body.emoji : '';
    if (emoji && !isOneEmoji(emoji)) return fail(400, 'emoji must be a single emoji, or empty to clear');
    const note = typeof body.note === 'string' ? body.note.trim().replace(/\s+/g, ' ') : '';
    if (note.length > 80) return fail(400, 'note must be at most 80 characters');
    await db.prepare('INSERT INTO moods (user_key, emoji, note) VALUES (?, ?, ?)').bind(me.key, emoji, (emoji && note) || null).run();
    if (emoji) outbox.push({ from: me.key, title: `${me.display_name} shared a mood`, body: `${emoji} ${note || MOOD_LABELS[emoji] || 'New mood'}` });
    return reply({ ok: true }, 201);
  }

  // POST /api/places -> add a place by hand.
  if (method === 'POST' && path === 'places') {
    const body = await readJson(request);
    if (!body) return fail(400, 'Send a JSON object');
    const clean = cleanPlace({ source_type: 'manual', description: 'Added manually.', ...body }, true);
    if ('error' in clean) return fail(400, clean.error);
    let id = slugify(`${clean.values.name}-${clean.values.area}`);
    if (await exists(db, 'places', id)) id += '-' + Date.now().toString(36);
    const savedBy = savedByList(body.saved_by);
    await insertPlace(db, id, clean.values, me.key, savedBy?.length ? savedBy : [me.key]);
    outbox.push({ from: me.key, title: `${me.display_name} added a place`, body: `${clean.values.name} · ${clean.values.area}` });
    return reply({ id }, 201);
  }

  // "Where?": GET /api/where?q=&session= -> places from Google; GET /api/where/:google_id?session= -> the one we picked.
  const where = path.match(/^where(?:\/([\w-]+))?$/);
  if (where && method === 'GET') {
    const ask = new URL(request.url).searchParams, session = ask.get('session') ?? '', q = (ask.get('q') ?? '').trim();
    if (!/^[\w-]{8,36}$/.test(session)) return fail(400, 'session is required');
    if (where[1]) return googleId(where[1]) ? reply(await placeDetails(env, where[1], session)) : fail(400, 'Not a Google place');
    if (!q || q.length > 100) return fail(400, 'q is required (max 100 characters)');
    return reply({ found: await searchPlaces(env, q, session) });
  }
  // POST /api/spots {name, lat, lng, area?, address?, country?, google_id?} -> a place for "Where?" that isn't in our list.
  if (method === 'POST' && path === 'spots') {
    const body = await readJson(request);
    if (!body) return fail(400, 'Send a JSON object');
    const clean = cleanPlace({ ...body, area: body.area || '-' }, true);
    if ('error' in clean) return fail(400, clean.error);
    const v = clean.values;
    if (v.lat == null || v.lng == null) return fail(400, 'lat and lng are required');
    return reply({ id: await keepSpot(env, { ...v, area: body.area ? v.area : '' }, me.key) }, 201);
  }

  // Photos: POST /api/photos (image bytes) and GET /api/photos/:id (?size=small for the 512 px copy).
  // Each upload also clears out old photos that nothing shows any more.
  if (method === 'POST' && path === 'photos') {
    const saved = await savePhoto(env, new Uint8Array(await request.arrayBuffer()), me.key);
    if ('error' in saved) return fail(saved.status, saved.error);
    await sweepPhotos(env).catch(e => console.warn('photo sweep failed', e));
    return reply({ id: saved.id }, 201);
  }
  const photo = path.match(/^photos\/([\w-]+)$/);
  if (photo && method === 'GET') {
    const file = await readPhoto(env, photo[1], new URL(request.url).searchParams.get('size') === 'small');
    if (!file) return fail(404, 'No such photo');
    return new Response(file.body, { headers: {
      'content-type': file.httpMetadata?.contentType ?? 'application/octet-stream', 'content-length': String(file.size),
      'cache-control': 'private, max-age=31536000, immutable', etag: file.httpEtag,
    } });
  }

  // PATCH /api/users/:key -> edit a profile (name, initial, photo).
  const user = path.match(/^users\/([\w-]+)$/);
  if (user && method === 'PATCH') {
    if (!PEOPLE.includes(user[1])) return fail(404, 'No such person');
    const body = await readJson(request);
    if (!body) return fail(400, 'Send a JSON object');
    const name = typeof body.display_name === 'string' ? body.display_name.trim() : '';
    const initial = typeof body.initial === 'string' ? body.initial.trim().normalize('NFC').toUpperCase() : '';
    if (!name || name.length > 36) return fail(400, 'display_name is required (max 36 characters)');
    if (!/^(?:\p{L}\p{M}*){1,2}$/u.test(initial)) return fail(400, 'initial must be one or two letters');
    const pic = body.photo == null || body.photo === '' ? null : String(body.photo);
    if (pic && !(await exists(db, 'photos', pic))) return fail(400, 'No such photo');
    await db.prepare('UPDATE users SET display_name = ?, initial = ?, photo = ? WHERE key = ?').bind(name, initial, pic, user[1]).run();
    return reply({ ok: true });
  }

  // POST /api/refresh-request -> ask Muse to check the inbox now. Taps within 60 s reuse the last request.
  if (method === 'POST' && path === 'refresh-request') {
    const state = await readRefresh(db);
    const last = state.refresh_requested_at ? Date.parse(state.refresh_requested_at) : 0;
    if (Date.now() - last >= 60_000) {
      const at = new Date().toISOString();
      await db.batch([putSetting(db, 'refresh_requested_at', at), putSetting(db, 'refresh_requested_by', me.key)]);
      state.refresh_requested_at = at;
      state.refresh_requested_by = me.key;
    }
    return reply({ refresh_requested_at: state.refresh_requested_at, last_swept_at: state.last_swept_at });
  }
  // GET /api/refresh-request -> the same two timestamps, for the app to poll while it waits.
  if (method === 'GET' && path === 'refresh-request') {
    const state = await readRefresh(db);
    return reply({ refresh_requested_at: state.refresh_requested_at, last_swept_at: state.last_swept_at });
  }
  // PUT /api/settings/anniversary {value} -> shared setting (null removes it).
  if (method === 'PUT' && path === 'settings/anniversary') {
    const body = await readJson(request);
    const value = body?.value;
    if (value == null) await db.prepare("DELETE FROM settings WHERE key = 'anniversary'").run();
    else if (isPastDay(value)) await putSetting(db, 'anniversary', value).run();
    else return fail(400, 'value must be a date from 1901 through today');
    return reply({ ok: true });
  }

  // Calendar: POST /api/events, PATCH/DELETE /api/events/:id, PUT/DELETE /api/events/:id/memory, PUT /api/events/:id/place.
  if (method === 'POST' && path === 'events') {
    const body = await readJson(request);
    if (!body) return fail(400, 'Send a JSON object');
    const e = await cleanEvent(db, body, PEOPLE);
    if ('error' in e) return fail(400, e.error);
    const id = await insertEvent(db, e, me.key);
    outbox.push({ from: me.key, title: `${me.display_name} added a plan`, body: `${e.title || 'A date'} · ${dayName(e.start_day)}` });
    return reply({ id }, 201);
  }
  // POST /api/visits -> "Add memory" for a place we went to without planning it first.
  if (method === 'POST' && path === 'visits') {
    const body = await readJson(request);
    if (!body) return fail(400, 'Send a JSON object');
    const placeId = typeof body.place_id === 'string' ? body.place_id : '';
    const place = await db.prepare('SELECT name FROM places WHERE id = ?').bind(placeId).first<{ name: string }>();
    if (!place) return fail(400, 'Choose a saved place');
    const day = body.day;
    if (!isPastDay(day)) return fail(400, 'day must be today or earlier');
    const memory = await cleanMemory(db, body);
    if ('error' in memory) return fail(400, memory.error);
    const id = newId('visit');
    await db.prepare(`INSERT INTO events (id, owner, title, start_day, end_day, place_id, date_plan, added_visit, visited, memory_note, memory_photo, memory_more, created_by, position)
                      VALUES (?, 'both', ?, ?, ?, ?, 1, 1, 1, ?, ?, ?, ?, ${lastOnDay})`)
      .bind(id, place.name, day, day, placeId, memory.note, memory.cover, memory.more, me.key, day).run();
    await rateMemory(db, id, me.key, memory.rating);
    await markDone(db, placeId, id);
    return reply({ id }, 201);
  }
  // PUT /api/events/order {ids} -> the day's entries in this order (first = top).
  if (method === 'PUT' && path === 'events/order') {
    const body = await readJson(request);
    const ids = body?.ids;
    if (!Array.isArray(ids) || !ids.length || ids.length > 100 || !ids.every(i => typeof i === 'string' && /^[\w-]+$/.test(i)))
      return fail(400, 'ids must be a list of event ids');
    await db.batch(ids.map((id, i) => db.prepare(`UPDATE events SET position = ?, updated_at = ${NOW} WHERE id = ?`).bind(i + 1, id)));
    return reply({ ok: true });
  }
  const ev = path.match(/^events\/([\w-]+)(?:\/(memory|place))?$/);
  if (ev) {
    const [, id, part] = ev, isMemory = part === 'memory';
    const old = await db.prepare('SELECT * FROM events WHERE id = ?').bind(id)
      .first<EventRow>();
    if (!old) return fail(404, 'No such event');
    // PUT /api/events/:id/place {place_id} -> where it was (null = nowhere in particular).
    if (part === 'place') {
      if (method !== 'PUT') return fail(405, 'Method not allowed');
      const placeId = (await readJson(request))?.place_id;
      if (old.owner !== 'both' || (placeId !== null && typeof placeId !== 'string')) return fail(400, 'place_id must be a place, or null');
      if (placeId && !(await exists(db, 'places', placeId))) return fail(400, 'No such place');
      await moveEvent(db, old, placeId || null);
      return reply({ ok: true });
    }
    if (!isMemory && method === 'PATCH') {
      const body = await readJson(request);
      if (!body) return fail(400, 'Send a JSON object');
      const e = await cleanEvent(db, body, PEOPLE, old);
      if ('error' in e) return fail(400, e.error);
      await updateEvent(db, old, e);
      return reply({ ok: true });
    }
    if (!isMemory && method === 'DELETE') {
      await db.prepare('DELETE FROM events WHERE id = ?').bind(id).run();
      await syncPlaceStatus(db, old.place_id);
      return reply({ ok: true });
    }
    if (isMemory && method === 'PUT') {
      if (old.start_day > hkToday()) return fail(400, 'You can mark this visit on the day');
      const body = await readJson(request);
      if (!body) return fail(400, 'Send a JSON object');
      const memory = await cleanMemory(db, body, old);
      if ('error' in memory) return fail(400, memory.error);
      await db.prepare(`UPDATE events SET visited = 1, skipped = 0, memory_note = ?, memory_photo = ?, memory_more = ?, updated_at = ${NOW} WHERE id = ?`)
        .bind(memory.note, memory.cover, memory.more, id).run();
      if ('rating' in body) await rateMemory(db, id, me.key, memory.rating);
      await markDone(db, old.place_id, id);
      return reply({ ok: true });
    }
    if (isMemory && method === 'DELETE') {
      // A visit added straight from "Add memory" only exists for its memory, so it goes too.
      if (old.added_visit) await db.prepare('DELETE FROM events WHERE id = ?').bind(id).run();
      else await skipDate(db, id, old.place_id);
      return reply({ ok: true });
    }
    return fail(405, 'Method not allowed');
  }

  const m = path.match(/^places\/([^/]+)(?:\/(heart|saves|comments|archive|photos)(?:\/(\d+))?)?$/);
  if (!m) return fail(404, 'Not found');
  const [, placeId, sub, commentId] = m;
  if (!(await exists(db, 'places', placeId))) return fail(404, 'No such place');

  // PUT /api/places/:id/archive -> hide it from the feed and map; DELETE -> bring it back.
  if (sub === 'archive' && !commentId && (method === 'PUT' || method === 'DELETE')) {
    await db.prepare(`UPDATE places SET archived_at = ${method === 'PUT' ? NOW : 'NULL'} WHERE id = ?`).bind(placeId).run();
    return reply({ ok: true });
  }

  // PUT /api/places/:id/photos {photos, photos_were} -> the photos we added to it, in order.
  if (sub === 'photos' && !commentId && method === 'PUT') {
    const body = await readJson(request);
    const old = await db.prepare('SELECT photos FROM places WHERE id = ?').bind(placeId).first<{ photos: string | null }>();
    const pics = await cleanPhotos(db, body?.photos, body?.photos_were, photoList(null, old?.photos ?? null));
    if ('error' in pics) return fail(400, pics.error);
    const list = photoList(pics.cover, pics.more);
    await db.prepare(`UPDATE places SET photos = ?, updated_at = ${NOW} WHERE id = ?`).bind(list.length ? JSON.stringify(list) : null, placeId).run();
    return reply({ ok: true });
  }

  // PATCH /api/places/:id -> update fields (status etc.).
  if (method === 'PATCH' && !sub) {
    const body = await readJson(request);
    if (!body) return fail(400, 'Send a JSON object');
    const clean = cleanPlace(body, false);
    if ('error' in clean) return fail(400, clean.error);
    if (!Object.keys(clean.values).length) return fail(400, 'No known fields to update');
    await updatePlace(db, placeId, clean.values);
    return reply({ ok: true });
  }

  // DELETE /api/places/:id -> remove a place with its hearts, savers and notes.
  // Calendar entries and memories stay; they just lose the link to the place.
  if (method === 'DELETE' && !sub) {
    const cover = photoIdOf((await db.prepare('SELECT image_url FROM places WHERE id = ?').bind(placeId).first<{ image_url: string | null }>())?.image_url ?? null);
    await removePhoto(env, cover);
    await db.batch([
      db.prepare('DELETE FROM hearts WHERE place_id = ?').bind(placeId),
      db.prepare('DELETE FROM saves WHERE place_id = ?').bind(placeId),
      db.prepare('DELETE FROM comments WHERE place_id = ?').bind(placeId),
      db.prepare('UPDATE events SET place_id = NULL WHERE place_id = ?').bind(placeId),
      db.prepare('DELETE FROM places WHERE id = ?').bind(placeId),
    ]);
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
    const body = await readJson(request);
    const keys = savedByList(body?.users) ?? [me.key];
    if (keys.length) await db.batch(keys.map(k => db.prepare('INSERT OR IGNORE INTO saves (place_id, user_key) VALUES (?, ?)').bind(placeId, k)));
    return reply({ ok: true });
  }

  // POST /api/places/:id/comments -> add a note as me.
  if (sub === 'comments' && method === 'POST') {
    const body = await readJson(request);
    const text = typeof body?.body === 'string' ? body.body.trim() : '';
    if (!text || text.length > 350) return fail(400, 'body is required (max 350 characters)');
    const row = await db.prepare('INSERT INTO comments (place_id, user_key, body) VALUES (?, ?, ?) RETURNING id, place_id, user_key, body, created_at')
      .bind(placeId, me.key, text).first();
    const place = await db.prepare('SELECT name FROM places WHERE id = ?').bind(placeId).first<{ name: string }>();
    outbox.push({ from: me.key, title: `${me.display_name} left a note`, body: clip(place ? `${place.name}: ${text}` : text, 160) });
    return reply(row, 201);
  }

  // DELETE /api/places/:id/comments/:commentId -> remove one of my own notes.
  if (sub === 'comments' && commentId && method === 'DELETE') {
    const gone = await db.prepare('DELETE FROM comments WHERE id = ? AND place_id = ? AND user_key = ?').bind(Number(commentId), placeId, me.key).run();
    return gone.meta.changes ? reply({ ok: true }) : fail(404, 'No such note of yours');
  }

  return fail(405, 'Method not allowed');
}

/** Validates a memory; `rating` is the caller's own. `old` keeps its note when none is sent ("Add photos" on a place sends only photos),
 *  and its other photos when only one `photo` is sent (an older app version). */
async function cleanMemory(db: D1Database, b: Record<string, unknown>, old?: EventRow): Promise<{ note: string | null; rating: number | null; cover: string | null; more: string | null } | { error: string }> {
  const note = 'note' in b ? (typeof b.note === 'string' ? b.note.trim() : '') : old?.memory_note ?? '';
  if (note.length > 900) return { error: 'note must be at most 900 characters' };
  const rating = b.rating == null || b.rating === 0 ? null : b.rating;
  if (rating != null && !(Number.isInteger(rating) && (rating as number) >= 1 && (rating as number) <= 5)) return { error: 'rating must be 1–5' };
  const photos = await cleanPhotos(db, 'photos' in b ? b.photos : photoList(typeof b.photo === 'string' ? b.photo : null, old?.memory_more ?? null),
    b.photos_were, old ? photoList(old.memory_photo, old.memory_more) : []);
  if ('error' in photos) return photos;
  return { note: note || null, rating: rating as number | null, ...photos };
}
