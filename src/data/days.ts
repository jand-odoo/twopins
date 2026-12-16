// Calendar days are Hong Kong civil dates ("YYYY-MM-DD"). Arithmetic uses UTC noon
// so a phone set to another time zone never shifts a day.
import { people, type Person } from './places';

export type Owner = Person | 'both';
export interface Memory { note: string; rating: number; photo: string | null }
export interface CalEvent {
  id: string; owner: Owner; title: string; start: string; end: string;
  from: string; to: string;          // "HH:MM", or '' for all day
  place: string | null; note: string; datePlan: boolean; addedVisit: boolean;
  memory: Memory | null;
}

const hkFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit' });
export const hkDay = () => hkFormatter.format(new Date());
export const hkNow = () => hkDay() + 'T' + new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Hong_Kong', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());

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

export const startAt = (e: Pick<CalEvent, 'start' | 'from'>) => e.start + 'T' + (e.from || '00:00');
export const endAt = (e: Pick<CalEvent, 'end' | 'to'>) => e.end + 'T' + (e.to || '24:00');
export const orderEvents = (a: CalEvent, b: CalEvent) => startAt(a).localeCompare(startAt(b));
export const isOuting = (e: CalEvent) => e.owner === 'both' && (e.datePlan || !!e.place);

export const dayEvents = (events: CalEvent[], d: string) =>
  events.filter(e => e.start <= d && e.end >= d && !(e.end === d && e.start < d && e.to === '00:00')).sort(orderEvents);

/** Other entries that clash with this one (same person, or anything involving both). */
export function overlaps(events: CalEvent[], c: Pick<CalEvent, 'id' | 'owner' | 'start' | 'end' | 'from' | 'to' | 'memory'>) {
  if (c.memory) return [];
  return events.filter(e => !e.memory && e.id !== c.id && (e.owner === 'both' || c.owner === 'both' || c.owner === e.owner)
    && startAt(c) < endAt(e) && startAt(e) < endAt(c)).sort(orderEvents);
}

export function eventWhen(e: CalEvent) {
  const times = e.from ? e.from + '–' + e.to : 'All day';
  if (e.start === e.end) return times;
  return e.from ? shortDate(e.start) + ' ' + e.from + ' – ' + shortDate(e.end) + ' ' + e.to : shortDate(e.start) + ' – ' + shortDate(e.end);
}

/** The next (or most recent) planned date for a place, not yet visited. */
export function nextLinked(events: CalEvent[], placeId: string) {
  const list = events.filter(e => !e.memory && e.place === placeId).sort(orderEvents);
  return list.find(e => e.end >= hkDay()) ?? list.at(-1);
}
export const upcomingDates = (events: CalEvent[]) => events.filter(e => isOuting(e) && !e.memory && e.end >= hkDay()).sort(orderEvents);
export const memories = (events: CalEvent[]) => events.filter(e => e.memory).sort((a, b) => orderEvents(b, a));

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

export const photoUrl = (id: string) => '/api/photos/' + encodeURIComponent(id);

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
