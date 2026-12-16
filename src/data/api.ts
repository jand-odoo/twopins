// Talks to the Pages Function API (functions/api). Every call goes through
// Cloudflare Access in production; locally Vite proxies /api to wrangler.
import { people, type Kind, type Note, type Person, type Place } from './places';

interface Row {
  id: string; name: string; area: string; address: string | null; lat: number | null; lng: number | null; approx: number;
  category: string; label: string | null; mood: string | null; price_per_person_hkd: number | null; price_from: number;
  price_note: string | null; deal: string | null; hours: string | null; valid_until: string | null; booking: string | null;
  description: string | null; notes: string | null; image_url: string | null; image_alt: string | null; image_w: number | null; image_h: number | null;
  source_url: string | null; status: string;
}
interface Bootstrap {
  me: string;
  users: { key: string; display_name: string; initial: string }[];
  places: Row[];
  saves: { place_id: string; user_key: string }[];
  hearts: { place_id: string; user_key: string }[];
  comments: { id: number; place_id: string; user_key: string; body: string; created_at: string }[];
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch('/api/' + path, {
    method, credentials: 'include',
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error || 'Request failed');
  return data as T;
}

const kindOf = (category: string): Kind =>
  ['restaurant', 'cafe', 'bar'].includes(category) ? 'Eat' : ['market', 'museum', 'viewpoint'].includes(category) ? 'See' : 'Do';

export let meKey = 'jonathan';
const who = (userKey: string): Person => (userKey === meKey ? 'me' : 'partner');

export async function load(): Promise<{ places: Place[]; notes: Note[] }> {
  const b = await call<Bootstrap>('GET', 'bootstrap');
  meKey = b.me;
  for (const u of b.users) people[who(u.key)] = { name: u.display_name, initial: u.initial };
  const by = (list: { place_id: string; user_key: string }[], id: string) => list.filter(x => x.place_id === id).map(x => who(x.user_key));
  const places = b.places.map((r): Place => {
    const hearts = by(b.hearts, r.id);
    return {
      id: r.id, name: r.name, area: r.area, kind: kindOf(r.category), mood: r.mood ?? '',
      price: r.price_per_person_hkd, from: !!r.price_from, deal: r.deal ?? undefined,
      priceNote: r.price_note ?? undefined, hours: r.hours ?? undefined, booking: r.booking ?? undefined,
      validUntil: r.valid_until ?? undefined, notes: r.notes ?? undefined, status: r.status, sourceUrl: r.source_url ?? undefined,
      detail: r.description ?? '', savedBy: [...new Set(by(b.saves, r.id))],
      liked: hearts.includes('me'), partnerLiked: hearts.includes('partner'),
      image: r.image_url ? { src: r.image_url, width: r.image_w ?? 800, height: r.image_h ?? 600, alt: r.image_alt ?? r.name } : undefined,
      lat: r.lat ?? undefined, lng: r.lng ?? undefined, address: r.address ?? undefined, label: r.label ?? undefined,
      approx: !!r.approx, zoom: 15.5,
    };
  });
  const notes = b.comments.map((c): Note => ({ placeId: c.place_id, who: who(c.user_key), text: c.body }));
  return { places, notes };
}

const keyOf = (p: Person) => (p === 'me' ? meKey : meKey === 'jonathan' ? 'partner' : 'jonathan');

export const api = {
  heart: (id: string, on: boolean) => call(on ? 'PUT' : 'DELETE', `places/${encodeURIComponent(id)}/heart`),
  status: (id: string, status: string) => call('PATCH', `places/${encodeURIComponent(id)}`, { status }),
  note: (id: string, body: string) => call('POST', `places/${encodeURIComponent(id)}/comments`, { body }),
  add: (p: { name: string; area: string; category: string; price: number | null; savedBy: Person[] }) =>
    call<{ id: string }>('POST', 'places', { name: p.name, area: p.area, category: p.category, price_per_person_hkd: p.price, saved_by: p.savedBy.map(keyOf) }),
  addSavers: (id: string, savedBy: Person[]) => call('POST', `places/${encodeURIComponent(id)}/saves`, { users: savedBy.map(keyOf) }),
};
