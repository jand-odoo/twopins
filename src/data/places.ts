import type { Mood } from './moods';
// App-side place model. Rows come from the API (src/data/api.ts).
export type Person = 'me' | 'partner';
export type Kind = 'Eat' | 'Do' | 'See';

export interface Place {
  id: string;
  name: string;
  area: string;
  kind: Kind;
  category: string; // raw category from the database (cafe, market, …)
  mood: string;
  price: number | null; // HK$ per adult; null = varies
  from?: boolean; // "From HK$x"
  deal?: string; // e.g. "50% OFF"
  priceNote?: string; // the catch: what the price includes, member/child prices etc.
  hours?: string;
  booking?: string;
  validUntil?: string; // YYYY-MM-DD
  notes?: string;
  status?: string;
  sourceUrl?: string;
  archived?: boolean;     // hidden from the feed and map; shown under Filters › Status › Archived
  detail: string;
  savedBy: Person[];
  liked: boolean; // my heart
  partnerLiked: boolean; // partner's heart
  image?: { src: string; width: number; height: number; alt: string };
  lat?: number;
  lng?: number;
  address?: string;
  label?: string;
  zoom?: number; // MapLibre zoom when focused
  approx?: boolean;
}

export interface Note { id?: number; placeId: string; who: Person; text: string; at?: string }

// Filled in from the API at start-up (display names live in the database).
export interface Profile { initial: string; name: string; photo: string | null; key: string; mood?: Mood | null }
export const people: Record<Person, Profile> = {
  me: { initial: 'J', name: 'Jonathan', photo: null, key: 'jonathan' },
  partner: { initial: 'P', name: 'Partner', photo: null, key: 'partner' },
};

export const money = (p: Pick<Place, 'price' | 'from'>) =>
  p.price === 0 ? 'Free' : p.price === null ? '' : (p.from ? 'From ' : '') + 'HK$' + p.price;

export type Status = 'idea' | 'shortlisted' | 'planned' | 'done' | 'expired';
export const statusNames: Record<Status, string> = { idea: 'Idea', shortlisted: 'Shortlisted', planned: 'Planned', done: 'Done', expired: 'Expired' };

/** Days until valid_until (Hong Kong time); null if there is no end date. */
export function daysLeft(p: Pick<Place, 'validUntil'>): number | null {
  if (!p.validUntil) return null;
  return Math.floor((Date.parse(p.validUntil + 'T23:59:59+08:00') - Date.now()) / 86_400_000);
}
/** Status as shown: an offer that has ended counts as expired unless you already went. */
export function statusOf(p: Place): Status {
  const s = (p.status ?? 'idea') as Status;
  if (s !== 'done' && (daysLeft(p) ?? 0) < 0) return 'expired';
  return s;
}
export const expiringSoon = (p: Place) => { const d = daysLeft(p); return d !== null && d >= 0 && d <= 14 && statusOf(p) !== 'done'; };

export interface Filters { area: string; budget: string; kind: string; deals: boolean; liked: boolean; mood: string; status: string; expiring: boolean }
// 'To do' hides places you've been to and offers that have ended.
export const initialFilters = (): Filters => ({ area: 'All HK', budget: 'Any', kind: 'All', deals: false, liked: false, mood: 'Any', status: 'To do', expiring: false });
/** How many filters differ from the defaults. */
export const activeFilters = (f: Filters) => { const init = initialFilters(); return (Object.keys(init) as (keyof Filters)[]).filter(k => f[k] !== init[k]).length; };
export const budgetLimit: Record<string, number> = { Free: 0, 'HK$50': 50, 'HK$100': 100, 'HK$200': 200, 'HK$500': 500 };

function statusMatches(p: Place, wanted: string) {
  if (wanted === 'Archived') return !!p.archived;
  if (p.archived) return false;
  const s = statusOf(p);
  if (wanted === 'All') return true;
  if (wanted === 'To do') return s === 'idea' || s === 'shortlisted' || s === 'planned';
  return statusNames[s] === wanted;
}

export function selectPlaces(items: Place[], f: Filters, query: string) {
  const q = query.toLowerCase().trim();
  return items.filter(p =>
    (f.area === 'All HK' || p.area === f.area) &&
    (f.budget === 'Any' || (p.price !== null && p.price <= budgetLimit[f.budget])) &&
    (f.kind === 'All' || p.kind === f.kind) &&
    (!f.deals || !!p.deal) &&
    (!f.liked || p.liked) &&
    (f.mood === 'Any' || p.mood === f.mood) &&
    statusMatches(p, f.status) &&
    (!f.expiring || expiringSoon(p)) &&
    [p.name, p.kind, p.mood, p.area, p.detail].join(' ').toLowerCase().includes(q));
}
