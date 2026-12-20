// Calendar days are Hong Kong civil dates ("YYYY-MM-DD"). Arithmetic uses UTC noon
// so a phone set to another time zone never shifts a day.
import { people, type Person, type Place } from './places';

export type Owner = Person | 'both';
export interface Memory { note: string; ratings: Record<Person, number>; photos: string[] }  // ratings: each person's stars, 0 = none yet; photos: ids, the first is the cover
export interface CalEvent {
  id: string; owner: Owner; title: string; start: string; end: string;
  pos: number;                       // hand-set order within its start day
  place: string | null; note: string; datePlan: boolean; addedVisit: boolean;
  skipped: boolean;                  // we said we didn't go, so it never marks itself as visited
  photos: string[];                  // its own (ids, the first is the cover), for a plan whose place has no picture
  memory: Memory | null;
}

const hkFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit' });
export const hkDay = () => hkFormatter.format(new Date());

const stamp = (d: Date) => d.toISOString().slice(0, 10);
export const dateAt = (s: string) => new Date(s + 'T12:00:00Z');
export const shiftDay = (s: string, delta: number) => stamp(new Date(dateAt(s).getTime() + 86400000 * delta));
export const daysBetween = (a: string, b: string) => Math.round((dateAt(b).getTime() - dateAt(a).getTime()) / 86400000);
export const showDate = (s: string, opts: Intl.DateTimeFormatOptions) => dateAt(s).toLocaleDateString('en-GB', { timeZone: 'UTC', ...opts });
export const shortDate = (s: string) => showDate(s, { day: 'numeric', month: 'short' });
export const dayText = (s: string) => showDate(s, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const firstDay = (s: string) => s.slice(0, 7) + '-01';
export const validDay = (s: string) => /^\d{4}-\d\d-\d\d$/.test(s) && stamp(dateAt(s)) === s;

/** Moves to the same day in another month, clamped to that month's length. */
export function stepMonth(day: string, n: number) {
  const t = dateAt(firstDay(day));
  t.setUTCMonth(t.getUTCMonth() + n);
  const m = stamp(t);
  t.setUTCMonth(t.getUTCMonth() + 1, 0);
  return m.slice(0, 8) + String(Math.min(t.getUTCDate(), Number(day.slice(8)))).padStart(2, '0');
}

export const ownerName = (o: Owner) => (o === 'me' ? 'You' : o === 'both' ? 'Together' : people.partner.name);
/** Partner's name, or their initial when the name is long (for tight spots). */
export const compactPartner = () => (Array.from(people.partner.name).length > 9 ? people.partner.initial : people.partner.name);

export const orderEvents = (a: CalEvent, b: CalEvent) => a.start.localeCompare(b.start) || a.pos - b.pos;
export const isOuting = (e: CalEvent) => e.owner === 'both' && (e.datePlan || !!e.place);

/** A day's entries: trips spanning several days first, then the hand-set order. */
export const multiDay = (e: CalEvent) => e.start < e.end;
export const dayEvents = (events: CalEvent[], d: string) =>
  events.filter(e => e.start <= d && e.end >= d).sort((a, b) => Number(multiDay(b)) - Number(multiDay(a)) || orderEvents(a, b));

/** "12 – 15 Dec" for a trip; '' for a single day. */
export const eventWhen = (e: CalEvent) => (multiDay(e) ? shortDate(e.start) + ' – ' + shortDate(e.end) : '');

/** The next (or most recent) planned date for a place, not yet visited. */
export function nextLinked(events: CalEvent[], placeId: string) {
  const list = events.filter(e => !e.memory && !e.skipped && e.place === placeId).sort(orderEvents);
  return list.find(e => e.end >= hkDay()) ?? list.at(-1);
}
export const upcomingDates = (events: CalEvent[]) => events.filter(e => isOuting(e) && !e.memory && !e.skipped && e.end >= hkDay()).sort(orderEvents);
export const memories = (events: CalEvent[]) => events.filter(e => e.memory).sort((a, b) => orderEvents(b, a));

/** Our visits to a place, latest first. A date that's on today counts already. */
export const visitsTo = (p: Place, events: CalEvent[]) =>
  events.filter(e => e.place === p.id && !e.skipped && (e.memory || e.start <= hkDay())).sort((a, b) => orderEvents(b, a));

/** A place on "Our places", with our memories there, newest first. */
export interface Outing { place: Place; been: CalEvent[] }
/** Everywhere with a pin that we've been to, latest first. */
export function ourPlaces(places: Place[], events: CalEvent[]): Outing[] {
  const byId = new Map(places.filter(p => p.lat != null && p.lng != null).map(p => [p.id, p])), all = new Map<string, Outing>();
  for (const e of memories(events)) {
    const place = e.place ? byId.get(e.place) : undefined, seen = place && all.get(place.id);
    if (seen) seen.been.push(e); else if (place) all.set(place.id, { place, been: [e] });
  }
  return [...all.values()];
}

/** Calendar span between two days as years, months and days, e.g. "1 year 3 months 5 days". */
export function spanText(from: string, to: string) {
  const [y1, m1, d1] = from.split('-').map(Number), [y2, m2, d2] = to.split('-').map(Number);
  let months = (y2 - y1) * 12 + (m2 - m1);
  if (d2 < d1) months--;
  // Step whole months from `from` (clamping to month end), then count the days left.
  const ay = y1 + Math.floor((m1 - 1 + months) / 12), am = ((m1 - 1 + months) % 12 + 12) % 12;
  const anchor = new Date(Date.UTC(ay, am, Math.min(d1, new Date(Date.UTC(ay, am + 1, 0)).getUTCDate())));
  const d = Math.round((Date.UTC(y2, m2 - 1, d2) - anchor.getTime()) / 864e5);
  const part = (n: number, unit: string) => (n ? n + ' ' + unit + (n === 1 ? '' : 's') : '');
  return [part(Math.floor(months / 12), 'year'), part(months % 12, 'month'), part(d, 'day')].filter(Boolean).join(' ') || '0 days';
}

export function timeLeft(e: CalEvent) {
  const today = hkDay(), delta = daysBetween(today, e.start);
  return delta < 0 ? 'Underway' : delta === 0 ? 'Today' : delta === 1 ? 'Tomorrow' : 'In ' + spanText(today, e.start);
}

export function anniversaryInfo(since: string, today = hkDay()) {
  const elapsed = daysBetween(since, today);
  const inYear = (year: number) => { const c = year + since.slice(4); return validDay(c) ? c : year + '-02-28'; };
  const year = Number(today.slice(0, 4));
  let next = inYear(year);
  if (next < today || next === since) next = inYear(year + 1);
  const remaining = daysBetween(today, next);
  return { elapsed: spanText(since, today), days: elapsed, remaining: remaining ? spanText(today, next) : 'Today', next };
}

export const MAX_PHOTOS = 10; // on one memory, plan or place (same as the API)
/** A date's own photos: its memory's, else its plan's (without any, it shows its place's picture). A memory itself never shows the plan's. */
export const eventPhotos = (e: CalEvent) => (e.memory?.photos.length ? e.memory.photos : e.photos);
export const photoUrl = (id: string) => '/api/photos/' + encodeURIComponent(id);
/** Everything there is to see of a place: our memories there (latest first), the photos we added, then its cover.
 *  While there's nothing of ours yet, a date's picture stands in. The first one is the place's picture, on every screen. */
export function placePhotos(p: Place, events: CalEvent[]) {
  const here = events.filter(e => e.place === p.id && !e.skipped).sort((a, b) => orderEvents(b, a));
  const ours = [...here.flatMap(e => e.memory?.photos ?? []), ...p.photos];
  return [...new Set([...(ours.length ? ours : here.flatMap(e => e.photos)).map(photoUrl), ...(p.image ? [p.image.src] : [])])];
}
/** Gives every place its picture. */
export const withPictures = (places: Place[], events: CalEvent[]) => places.map((p): Place => {
  const src = placePhotos(p, events)[0];
  return { ...p, picture: src === p.image?.src ? p.image : { src, alt: p.name } };
});
/** The 512 px copy of one of our photos, for lists and cards (other links are left alone). */
export const smallPhoto = (src: string) => (src.startsWith('/api/photos/') ? src + '?size=small' : src);

/** Shrinks a picked photo on the phone to a JPEG before upload. */
export async function shrinkPhoto(file: File, limit = 1080): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, limit / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', 0.81));
    if (!blob) throw new Error('Photo could not be prepared.');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}
