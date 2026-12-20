// Talks to the Pages Function API (functions/api). Every call goes through
// Cloudflare Access in production; locally Vite proxies /api to wrangler.
import { people, type Kind, type Note, type Person, type Place, type Spot } from './places';
import type { CalEvent, Memory, Owner } from './days';

interface Row {
  id: string; name: string; area: string; address: string | null; lat: number | null; lng: number | null; approx: number;
  category: string; label: string | null; mood: string | null; price_per_person: number | null; currency: string | null; price_from: number;
  price_note: string | null; deal: string | null; hours: string | null; valid_until: string | null; booking: string | null;
  description: string | null; notes: string | null; archived_at: string | null; image_url: string | null; image_alt: string | null; image_w: number | null; image_h: number | null;
  source_url: string | null; instagram?: string | null; google_id?: string | null; country?: string | null; status: string; photos?: string | null;
}
interface EventRow {
  id: string; owner: string; title: string; start_day: string; end_day: string; position?: number;
  place_id: string | null; note: string | null; date_plan: number; added_visit: number; visited: number; skipped?: number; photo?: string | null; photo_more?: string | null;
  memory_note: string | null; memory_photo: string | null; memory_more?: string | null;
}
interface Bootstrap {
  me: string;
  users: { key: string; display_name: string; initial: string; photo: string | null }[];
  places: Row[];
  spots?: Row[]; // places only used in "Where?"; not in copies saved before those
  saves: { place_id: string; user_key: string }[];
  hearts: { place_id: string; user_key: string }[];
  comments: { id: number; place_id: string; user_key: string; body: string; created_at: string }[];
  events: EventRow[];
  ratings?: { event_id: string; user_key: string; rating: number }[]; // not in copies saved before we each had our own
  moods: { user_key: string; emoji: string; note: string | null; created_at: string }[];
  settings: { anniversary?: string };
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

async function call<T>(method: string, path: string, body?: unknown, timeout = 0): Promise<T> {
  const raw = body instanceof Blob;
  // iOS sometimes leaves a request hanging forever after a restart or a network switch: give up after `timeout` ms.
  const stop = new AbortController();
  const timer = timeout ? setTimeout(() => stop.abort(), timeout) : 0;
  try {
    // A redirect is Cloudflare Access sending us to sign in: say so, rather than fail like a lost connection.
    const res = await fetch('/api/' + path, {
      method, credentials: 'include', signal: stop.signal, redirect: 'manual',
      headers: raw ? { 'content-type': body.type } : body ? { 'content-type': 'application/json' } : undefined,
      body: raw ? body : body ? JSON.stringify(body) : undefined,
    });
    if (res.type === 'opaqueredirect') throw new ApiError(401, 'Signed out');
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error || 'Request failed');
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}

/** Photo ids as the app uses them: one list, the cover first. */
const idList = (cover?: string | null, more?: string | null): string[] => [...(cover ? [cover] : []), ...(more ? JSON.parse(more) as string[] : [])];

const kindOf = (category: string): Kind =>
  ['restaurant', 'cafe', 'bar'].includes(category) ? 'Eat' : ['market', 'museum', 'viewpoint'].includes(category) ? 'See' : 'Do';

const who = (userKey: string): Person => (userKey === people.me.key ? 'me' : 'partner');
const keyOf = (p: Person) => people[p].key;
const ownerOf = (k: string): Owner => (k === 'both' ? 'both' : who(k));
const ownerKey = (o: Owner) => (o === 'both' ? 'both' : keyOf(o));

export interface Loaded { places: Place[]; notes: Note[]; events: CalEvent[]; anniversary: string }

/** Everything from the server. A copy stays on the phone, so the app still opens without a connection. */
export async function load(): Promise<Loaded> {
  const b = await call<Bootstrap>('GET', 'bootstrap', undefined, 12_000);
  keepCopy(b);
  return unpack(b);
}

// The copy lives in Cache Storage, so "Reset app" (which empties every cache) forgets it too.
// Bump `version` when the bootstrap's shape changes, so an old copy is never read as the new shape.
const COPY = { cache: 'two-pins-data', key: '/api/bootstrap', version: 1 };
type Copy = { version: number; at: number; b: Bootstrap };

async function keepCopy(b: Bootstrap) {
  const copy: Copy = { version: COPY.version, at: Date.now(), b };
  try { await (await caches.open(COPY.cache)).put(COPY.key, new Response(JSON.stringify(copy), { headers: { 'content-type': 'application/json' } })); }
  catch { /* no storage here: the app just won't open offline */ }
}

/** The copy saved by the last load that worked, and when (ms), or null if there isn't one. */
export async function loadCopy(): Promise<(Loaded & { at: number }) | null> {
  try {
    const copy = await (await (await caches.open(COPY.cache)).match(COPY.key))?.json() as Copy | undefined;
    return copy?.version === COPY.version ? { ...unpack(copy.b), at: copy.at } : null;
  } catch { return null; }
}

export const dropCopy = () => { window.caches?.delete(COPY.cache).catch(() => {}); };

function unpack(b: Bootstrap): Loaded {
  people.me.key = b.me;
  people.partner.key = b.users.find(u => u.key !== b.me)?.key ?? 'partner';
  // Colours stay with each person on both phones: users come sorted by key, and the first one is green.
  document.documentElement.toggleAttribute('data-swap', !!b.users.length && b.users[0].key !== b.me);
  for (const u of b.users) {
    const m = b.moods?.find(x => x.user_key === u.key);
    Object.assign(people[who(u.key)], { name: u.display_name, initial: u.initial, photo: u.photo, mood: m?.emoji ? { emoji: m.emoji, note: m.note ?? '', at: m.created_at } : null });
  }
  const by = (list: { place_id: string; user_key: string }[], id: string) => list.filter(x => x.place_id === id).map(x => who(x.user_key));
  const toPlace = (r: Row): Place => {
    const hearts = by(b.hearts, r.id);
    return {
      id: r.id, name: r.name, area: r.area, kind: kindOf(r.category), category: r.category, mood: r.mood ?? '',
      price: r.price_per_person, currency: r.currency ?? 'HKD', from: !!r.price_from, deal: r.deal ?? undefined,
      priceNote: r.price_note ?? undefined, hours: r.hours ?? undefined, booking: r.booking ?? undefined,
      validUntil: r.valid_until ?? undefined, notes: r.notes ?? undefined, status: r.status, sourceUrl: r.source_url ?? undefined, instagram: r.instagram ?? undefined, googleId: r.google_id ?? undefined, country: r.country || undefined,
      detail: r.description ?? '', archived: !!r.archived_at, savedBy: [...new Set(by(b.saves, r.id))],
      liked: hearts.includes('me'), partnerLiked: hearts.includes('partner'),
      image: r.image_url ? { src: r.image_url, width: r.image_w ?? 800, height: r.image_h ?? 600, alt: r.image_alt ?? r.name } : undefined,
      photos: idList(null, r.photos),
      lat: r.lat ?? undefined, lng: r.lng ?? undefined, address: r.address ?? undefined, label: r.label ?? undefined,
      approx: !!r.approx,
    };
  };
  const places = [...b.places.map(toPlace), ...(b.spots ?? []).map(r => ({ ...toPlace(r), spot: true }))];
  const notes = b.comments.map((c): Note => ({ id: c.id, placeId: c.place_id, who: who(c.user_key), text: c.body, at: c.created_at }));
  const stars = (id: string) => {
    const all: Record<Person, number> = { me: 0, partner: 0 };
    for (const r of b.ratings ?? []) if (r.event_id === id) all[who(r.user_key)] = r.rating;
    return all;
  };
  const events = b.events.map((e): CalEvent => ({
    id: e.id, owner: ownerOf(e.owner), title: e.title, start: e.start_day, end: e.end_day, pos: e.position ?? 0,
    place: e.place_id, note: e.note ?? '', datePlan: !!e.date_plan, addedVisit: !!e.added_visit, skipped: !!e.skipped, photos: idList(e.photo, e.photo_more),
    memory: e.visited ? { note: e.memory_note ?? '', ratings: stars(e.id), photos: idList(e.memory_photo, e.memory_more) } : null,
  }));
  return { places, notes, events, anniversary: b.settings.anniversary ?? '' };
}

/** "Ask Muse to check now": when it was asked, and when Muse last finished a sweep (ISO 8601). */
export interface MuseRefresh { refresh_requested_at: string | null; last_swept_at: string | null }

/** A search result from Google, and what we keep about the one that's picked. */
export interface Found { google_id: string; name: string; line: string }
interface Details { google_id: string; name: string; area: string; address: string; country: string; lat: number; lng: number }

const enc = encodeURIComponent;
// `were`: the photos it had when we started editing, so ones the other phone added meanwhile aren't lost.
const eventBody = (e: CalEvent, were: string[] = []) => ({
  owner: ownerKey(e.owner), title: e.title, start_day: e.start, end_day: e.end,
  place_id: e.place, note: e.note, photos: e.photos, photos_were: were,
});
// Only my own rating is sent: the other one isn't mine to change.
const memoryBody = (m: Memory, were: string[] = []) => ({ note: m.note, rating: m.ratings.me || null, photos: m.photos, photos_were: were });

export const api = {
  heart: (id: string, on: boolean) => call(on ? 'PUT' : 'DELETE', `places/${enc(id)}/heart`),
  archive: (id: string, on: boolean) => call(on ? 'PUT' : 'DELETE', `places/${enc(id)}/archive`),
  removePlace: (id: string) => call('DELETE', `places/${enc(id)}`),
  status: (id: string, status: string) => call('PATCH', `places/${enc(id)}`, { status }),
  note: (id: string, body: string) => call<{ id: number }>('POST', `places/${enc(id)}/comments`, { body }),
  removeNote: (id: string, noteId: number) => call('DELETE', `places/${enc(id)}/comments/${noteId}`),
  editPlace: (id: string, fields: Record<string, unknown>) => call('PATCH', `places/${enc(id)}`, fields),
  placePhotos: (id: string, photos: string[], were: string[]) => call('PUT', `places/${enc(id)}/photos`, { photos, photos_were: were }),
  add: (p: { name: string; area: string; category: string; price: number | null; currency: string; savedBy: Person[] }) =>
    call<{ id: string }>('POST', 'places', { name: p.name, area: p.area, category: p.category, price_per_person: p.price, currency: p.currency, saved_by: p.savedBy.map(keyOf) }),
  addSavers: (id: string, savedBy: Person[]) => call('POST', `places/${enc(id)}/saves`, { users: savedBy.map(keyOf) }),

  where: (q: string, session: string) => call<{ found: Found[] }>('GET', `where?q=${enc(q)}&session=${session}`, undefined, 10_000),
  whereDetails: (id: string, session: string) => call<Details>('GET', `where/${enc(id)}?session=${session}`, undefined, 10_000),
  addSpot: (s: Spot) => call<{ id: string }>('POST', 'spots', { name: s.name, area: s.area, address: s.address, country: s.country, lat: s.lat, lng: s.lng, google_id: s.googleId }),

  addEvent: (e: CalEvent) => call<{ id: string }>('POST', 'events', eventBody(e)),
  saveEvent: (e: CalEvent, were: string[]) => call('PATCH', `events/${enc(e.id)}`, eventBody(e, were)),
  removeEvent: (id: string) => call('DELETE', `events/${enc(id)}`),
  moveEvent: (id: string, placeId: string | null) => call('PUT', `events/${enc(id)}/place`, { place_id: placeId }),
  orderEvents: (ids: string[]) => call('PUT', 'events/order', { ids }),
  setMood: (emoji: string, note: string) => call('POST', 'mood', { emoji, note }),
  pushKey: () => call<{ key: string | null }>('GET', 'push'),
  pushOn: (sub: PushSubscriptionJSON, hello: boolean) => call('POST', 'push', { ...sub, hello }),
  pushOff: (endpoint: string) => call('DELETE', 'push', { endpoint }),
  askMuse: () => call<MuseRefresh>('POST', 'refresh-request'),
  museRefresh: () => call<MuseRefresh>('GET', 'refresh-request'),
  saveMemory: (id: string, m: Memory, were: string[]) => call('PUT', `events/${enc(id)}/memory`, memoryBody(m, were)),
  /** Only a memory's photos: its note and stars stay as they are. */
  memoryPhotos: (id: string, photos: string[], were: string[]) => call('PUT', `events/${enc(id)}/memory`, { photos, photos_were: were }),
  removeMemory: (id: string) => call('DELETE', `events/${enc(id)}/memory`),
  addVisit: (placeId: string, day: string, m: Memory) => call<{ id: string }>('POST', 'visits', { place_id: placeId, day, ...memoryBody(m) }),

  uploadPhoto: (blob: Blob) => call<{ id: string }>('POST', 'photos', blob),
  saveProfile: (p: Person, v: { name: string; initial: string; photo: string | null }) =>
    call('PATCH', `users/${enc(keyOf(p))}`, { display_name: v.name, initial: v.initial, photo: v.photo }),
  saveAnniversary: (value: string | null) => call('PUT', 'settings/anniversary', { value }),
};
