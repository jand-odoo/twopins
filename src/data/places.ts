// Sample places from the approved design. They become the D1 seed in a later
// step (plus the three real places from the brief).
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
  dealNote?: string;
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

export const people: Record<Person, { initial: string; name: string }> = {
  me: { initial: 'J', name: 'Jonathan' },
  partner: { initial: 'P', name: 'Partner' },
};

const img = (id: string, width: number, height: number, alt: string) => ({ src: `/places/${id}.webp`, width, height, alt });

export const samplePlaces: Place[] = [
  { id: 'cable', savedBy: ['me', 'partner'], name: 'Ngong Ping 360', area: 'Tung Chung', kind: 'Do', price: 165, deal: '50% OFF', liked: true, partnerLiked: true,
    image: img('cable', 800, 600, 'Ngong Ping 360 Crystal Cabin'), mood: 'Scenic',
    detail: 'HKID required for the local adult fare. Crystal cabin up, standard cabin down. Offer ends 10 Jan 2027.',
    dealNote: 'Local offer · Until 10 Jan 2027|HK$330 for two adults. The HK$92 fare is for children. Bring your HKID.',
    lat: 22.28997, lng: 113.93873, address: 'Tung Chung Cable Car Terminal, 11 Tat Tung Road', label: 'Cable car', zoom: 14.9 },
  { id: 'bake', savedBy: ['partner'], name: 'Bakehouse', area: 'Wan Chai', kind: 'Eat', price: 14, from: true, liked: false, partnerLiked: true,
    image: img('bake', 960, 640, 'Pastries from the Bakehouse bakery menu'), mood: 'Chill',
    detail: 'Sourdough egg tarts from HK$14 each. Other pastries and drinks are priced separately.',
    lat: 22.275873, lng: 114.171402, address: '14 Tai Wong Street East, Wan Chai', label: 'Bakery', zoom: 15.9 },
  { id: 'museum', savedBy: ['me'], name: 'M+ Museum', area: 'West Kowloon', kind: 'See', price: 120, liked: false, partnerLiked: true,
    image: img('museum', 960, 640, 'M+ museum building in West Kowloon'), mood: 'Indoors',
    detail: 'General admission for one adult. Special exhibitions may have separate ticket prices.',
    lat: 22.30135, lng: 114.15865, address: '38 Museum Drive, West Kowloon', label: 'Art museum', zoom: 14.6 },
  { id: 'wheel', savedBy: ['partner'], name: 'Observation Wheel', area: 'Central', kind: 'Do', price: 20, liked: true, partnerLiked: true,
    image: img('wheel', 960, 639, 'Hong Kong Observation Wheel at the harbourfront'), mood: 'Scenic',
    detail: 'Standard adult ticket for the Hong Kong Observation Wheel. Private gondolas cost extra.',
    lat: 22.285314, lng: 114.161773, address: '33 Man Kwong Street, Central', label: 'Harbour views', zoom: 15 },
  { id: 'dinner', savedBy: ['partner'], name: 'Ho Lee Fook', area: 'SoHo', kind: 'Eat', price: null, liked: false, partnerLiked: false,
    image: img('dinner', 960, 626, 'A dish at Ho Lee Fook'), mood: 'Indoors',
    detail: 'Cantonese dinner on Elgin Street. The total depends on what you order.',
    lat: 22.283006, lng: 114.152541, address: '1–5 Elgin Street, SoHo', label: 'Cantonese', zoom: 16.5 },
  { id: 'market', savedBy: ['me'], name: 'Harbour Christmas Market', area: 'Central', kind: 'See', price: 0, liked: false, partnerLiked: false,
    image: img('market', 720, 960, 'Harbour Christmas Market at Anchor Plaza'), mood: 'Chill',
    detail: 'Anchor Plaza, opposite Central Piers 9 and 10. Entry is free. Food and shopping are extra.',
    lat: 22.28603, lng: 114.16224, address: 'Anchor Plaza, opposite Central Piers 9 and 10', label: 'Market', zoom: 15.6, approx: true },
  { id: 'view', savedBy: ['me'], name: 'Viewing Platform', area: 'Ngong Ping', kind: 'See', price: null, liked: false, partnerLiked: false,
    image: img('view', 800, 600, 'Ngong Ping viewing platform'), mood: 'Scenic',
    detail: 'A stop for mountain views near Ngong Ping Village. Check travel costs separately.',
    lat: 22.259034, lng: 113.903477, address: 'Lantau Trail near Ngong Ping Village', label: 'Lookout', zoom: 14.6, approx: true },
  { id: 'coffee', savedBy: ['me', 'partner'], name: 'Fineprint', area: 'SoHo', kind: 'Eat', price: null, liked: true, partnerLiked: true,
    image: img('coffee', 960, 720, 'Espresso at Fineprint'), mood: 'Chill',
    detail: 'Stop for coffee on Peel Street. Prices vary by drink.',
    lat: 22.282673, lng: 114.15274, address: '38 Peel Street, SoHo', label: 'Café', zoom: 16.5 },
];

export const sampleNotes: Note[] = [
  { placeId: 'bake', who: 'partner', text: 'Egg tarts before our walk?' },
  { placeId: 'cable', who: 'partner', text: 'Let’s try the glass cabin on the way up.' },
];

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
