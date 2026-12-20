// App-side place model. Rows come from the API (src/data/api.ts).
import type { Mood } from './moods';

export type Person = 'me' | 'partner';
export type Kind = 'Eat' | 'Do' | 'See';

export interface Picture { src: string; width?: number; height?: number; alt: string }

export interface Place {
  id: string;
  name: string;
  area: string;
  kind: Kind;
  category: string; // raw category from the database (cafe, market, …)
  mood: string;
  price: number | null; // per adult, in `currency`; null = varies
  currency: string; // HKD, JPY, TWD…
  from?: boolean; // "From HK$x"
  deal?: string; // e.g. "50% OFF"
  priceNote?: string; // the catch: what the price includes, member/child prices etc.
  hours?: string;
  booking?: string;
  validUntil?: string; // YYYY-MM-DD
  notes?: string;
  status?: string;
  sourceUrl?: string;
  instagram?: string; // its own account, without the @
  googleId?: string; // its place on Google Maps, when picked from the search
  country?: string;  // two letters: HK, JP…
  spot?: boolean;    // only used as the "where" of our dates: on our map, but not in the Places list
  archived?: boolean;     // hidden from the feed and map; shown under Filters › Status › Archived
  detail: string;
  savedBy: Person[];
  liked: boolean; // my heart
  partnerLiked: boolean; // partner's heart
  image?: Picture;   // Muse's cover
  picture?: Picture; // the one shown on every screen (see `withPictures` in days.ts)
  photos: string[]; // ids of the photos we added ourselves
  lat?: number;
  lng?: number;
  address?: string;
  label?: string;
  approx?: boolean;
}

/** What "Where?" gives back: one of our places (with its id), or somewhere new that's kept when the date is saved. */
export type Spot = { id?: string } & Pick<Place, 'name' | 'area' | 'address' | 'country' | 'lat' | 'lng' | 'googleId'>;

export interface Note { id?: number; placeId: string; who: Person; text: string; at?: string }

// Filled in from the API at start-up (display names live in the database).
export interface Profile { initial: string; name: string; photo: string | null; key: string; mood?: Mood | null }
export const people: Record<Person, Profile> = {
  me: { initial: 'J', name: 'Jonathan', photo: null, key: 'jonathan' },
  partner: { initial: 'P', name: 'Partner', photo: null, key: 'partner' },
};

/** A price as shown: HK$120, ¥3,000, NT$450… (Hong Kong prices keep their familiar look). */
export function priceText(amount: number, currency = 'HKD') {
  if (currency === 'HKD') return 'HK$' + amount;
  try { return new Intl.NumberFormat('en', { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(amount); }
  catch { return currency + ' ' + amount; }
}
export const money = (p: Pick<Place, 'price' | 'from' | 'currency'>) =>
  p.price === 0 ? 'Free' : p.price === null ? '' : (p.from ? 'From ' : '') + priceText(p.price, p.currency);
/** Opens a place in Google Maps: its own page if we picked it from Google, else a search by name and address, or just the pin we dropped. */
export function googleMapsUrl(p: Pick<Place, 'name' | 'area' | 'address' | 'lat' | 'lng' | 'googleId'>) {
  const search = (query: string) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query);
  if (p.googleId) return search(p.name) + '&query_place_id=' + encodeURIComponent(p.googleId);
  const address = (p.address ?? '').replace(/\s*\([^)]*\)/g, '').trim(); // without side notes like "(5 min from the MTR)"
  return search(address ? p.name + ', ' + address : p.lat != null ? `${p.lat},${p.lng}` : p.name + ', ' + p.area);
}
export interface PlaceLink { href: string; instagram: boolean; name: string; detail: string }
/** A place's links: the reel or post we found it in (or another web page), then its Instagram account, unless that's the same page. */
export function placeLinks(p: Pick<Place, 'sourceUrl' | 'instagram'>): PlaceLink[] {
  const links: PlaceLink[] = [];
  const add = (href: string) => {
    const path = /^https?:\/\/(?:[\w-]+\.)*instagram\.com\/([^?#]*)/i.exec(href)?.[1];
    if (path === undefined) return void links.push({ href, instagram: false, name: 'Website', detail: href.replace(/^https?:\/\/(www\.)?/i, '').split(/[/?#]/)[0] });
    const account = /^([\w.]+)\/?$/.exec(path)?.[1];
    const name = /(^|\/)(reels?|tv)\//i.test(path) ? 'Reel' : /(^|\/)p\//i.test(path) ? 'Post' : /^stories\//i.test(path) ? 'Story' : account ? 'Account' : 'Instagram';
    const detail = name === 'Account' ? '@' + account : 'Where we found it';
    if (!links.some(l => l.name === 'Account' && l.detail.toLowerCase() === detail.toLowerCase())) links.push({ href, instagram: true, name, detail });
  };
  if (p.sourceUrl && /^https?:\/\//i.test(p.sourceUrl)) add(p.sourceUrl);
  if (p.instagram) add(`https://www.instagram.com/${p.instagram}/`);
  return links;
}
/** What the button says: the one link it opens, or what there is to pick from. */
export const linksLabel = (links: PlaceLink[]) =>
  links.length > 1 ? (links.every(l => l.instagram) ? 'Instagram' : 'Links') : links[0].name;
const countries = new Intl.DisplayNames(['en'], { type: 'region', style: 'short' });
export const countryName = (code: string) => { try { return countries.of(code) ?? code; } catch { return code; } };
/** Currencies offered when adding or editing a place (others still show fine if Muse saves them). */
export const currencies = ['HKD', 'JPY', 'TWD', 'KRW', 'CNY', 'MOP', 'THB', 'SGD', 'MYR', 'VND', 'IDR', 'PHP', 'USD', 'EUR', 'GBP', 'AUD'];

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
export const initialFilters = (): Filters => ({ area: 'All areas', budget: 'Any', kind: 'All', deals: false, liked: false, mood: 'Any', status: 'To do', expiring: false });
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
    (f.area === 'All areas' || p.area === f.area) &&
    (f.budget === 'Any' || (p.currency === 'HKD' && p.price !== null && p.price <= budgetLimit[f.budget])) &&
    (f.kind === 'All' || p.kind === f.kind) &&
    (!f.deals || !!p.deal) &&
    (!f.liked || p.liked) &&
    (f.mood === 'Any' || p.mood === f.mood) &&
    statusMatches(p, f.status) &&
    (!f.expiring || expiringSoon(p)) &&
    [p.name, p.kind, p.mood, p.area, p.detail].join(' ').toLowerCase().includes(q));
}
