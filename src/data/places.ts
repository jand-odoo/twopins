// App-side place model. Rows come from the API (src/data/api.ts).
export type Person = 'me' | 'partner';
export type Kind = 'Eat' | 'Do' | 'See';

export interface Place {
  id: string;
  name: string;
  area: string;
  kind: Kind;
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

export interface Note { placeId: string; who: Person; text: string }

// Filled in from the API at start-up (display names live in the database).
export const people: Record<Person, { initial: string; name: string }> = {
  me: { initial: 'J', name: 'Jonathan' },
  partner: { initial: 'P', name: 'Partner' },
};

export const money = (p: Pick<Place, 'price' | 'from'>) =>
  p.price === 0 ? 'Free' : p.price === null ? '' : (p.from ? 'From ' : '') + 'HK$' + p.price;

export interface Filters { area: string; budget: string; kind: string; deals: boolean; liked: boolean; mood: string }
export const initialFilters = (): Filters => ({ area: 'All HK', budget: 'Any', kind: 'All', deals: false, liked: false, mood: 'Any' });
export const budgetLimit: Record<string, number> = { Free: 0, 'HK$50': 50, 'HK$100': 100, 'HK$200': 200, 'HK$500': 500 };

export function selectPlaces(items: Place[], f: Filters, query: string) {
  const q = query.toLowerCase().trim();
  return items.filter(p =>
    (f.area === 'All HK' || p.area === f.area) &&
    (f.budget === 'Any' || (p.price !== null && p.price <= budgetLimit[f.budget])) &&
    (f.kind === 'All' || p.kind === f.kind) &&
    (!f.deals || !!p.deal) &&
    (!f.liked || p.liked) &&
    (f.mood === 'Any' || p.mood === f.mood) &&
    [p.name, p.kind, p.mood, p.area, p.detail].join(' ').toLowerCase().includes(q));
}
