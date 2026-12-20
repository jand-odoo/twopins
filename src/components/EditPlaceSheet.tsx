import { useState } from 'react';
import { Sheet } from './Sheet';
import { currencies, type Place } from '../data/places';

/** Currency picker that sits before a price field. */
export function CurrencySelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select aria-label="Currency" className="currency" value={value} onChange={e => onChange(e.target.value)}>
      {(currencies.includes(value) ? currencies : [value, ...currencies]).map(c => <option key={c} value={c}>{c}</option>)}
    </select>
  );
}

const categories: [string, string][] = [
  ['restaurant', 'Restaurant'], ['cafe', 'Café'], ['bar', 'Bar'], ['market', 'Market'], ['museum', 'Museum'],
  ['viewpoint', 'Viewpoint'], ['beach', 'Beach'], ['activity', 'Activity'], ['other', 'Other'],
];

/** The editable fields, as text, keyed by their API name. */
function fieldsOf(p: Place) {
  return {
    name: p.name, area: p.area, address: p.address ?? '', category: p.category || 'other', label: p.label ?? '', mood: p.mood,
    price_per_person: p.price == null ? '' : String(p.price), currency: p.currency, deal: p.deal ?? '', valid_until: p.validUntil ?? '',
    price_note: p.priceNote ?? '', hours: p.hours ?? '', booking: p.booking ?? '', description: p.detail,
    notes: p.notes ?? '', source_url: p.sourceUrl ?? '', google_url: p.googleUrl ?? '',
  };
}
type Fields = ReturnType<typeof fieldsOf>;

// Fix a place's details (for when Muse or a quick add got something wrong).
export function EditPlaceSheet({ place, onSave, onClose }: { place: Place; onSave: (changes: Record<string, unknown>) => Promise<void>; onClose: () => void }) {
  const before = fieldsOf(place);
  const [f, setF] = useState<Fields>(before);
  const [from, setFrom] = useState(!!place.from);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function save() {
    if (!f.name.trim()) return setError('Enter the place name.');
    if (!f.area.trim()) return setError('Enter the area.');
    if (f.price_per_person !== '' && !/^\d{1,8}$/.test(f.price_per_person.trim())) return setError('Price must be a whole number.');
    if (f.source_url.trim() && !/^https?:\/\//.test(f.source_url.trim())) return setError('The link should start with https://');
    if (f.google_url.trim() && !/^https:\/\//.test(f.google_url.trim())) return setError('The Google Maps link should start with https://');
    // Send only what changed.
    const changes: Record<string, unknown> = {};
    for (const k of Object.keys(f) as (keyof Fields)[]) {
      if (f[k].trim() === before[k].trim()) continue;
      changes[k] = k === 'price_per_person' ? (f[k].trim() === '' ? null : Number(f[k])) : f[k].trim();
    }
    if (from !== !!place.from) changes.price_from = from;
    if (!Object.keys(changes).length) return onClose();
    setBusy(true); setError('');
    try { await onSave(changes); }
    catch (e) { setError(e instanceof Error && e.message !== 'Request failed' ? e.message : 'Couldn’t save that. Try again.'); setBusy(false); }
  }

  const text = (k: keyof Fields, label: string, max: number, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="od-field"><label htmlFor={'ep-' + k}>{label}</label><input id={'ep-' + k} maxLength={max} value={f[k]} onChange={set(k)} {...extra} /></div>
  );
  const area = (k: keyof Fields, label: string, max: number) => (
    <div className="od-field"><label htmlFor={'ep-' + k}>{label}</label><textarea id={'ep-' + k} rows={3} maxLength={max} value={f[k]} onChange={set(k)} /></div>
  );

  return (
    <Sheet title="Edit place" onClose={onClose}>
      <div className="edit od-stack edit-place">
        {text('name', 'Place name (required)', 80)}
        {text('area', 'Area (required)', 50)}
        {text('address', 'Address', 200)}
        <div className="od-field"><label htmlFor="ep-category">Category</label>
          <select id="ep-category" value={f.category} onChange={set('category')}>
            {categories.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            {!categories.some(([v]) => v === f.category) && <option value={f.category}>{f.category}</option>}
          </select>
        </div>
        {text('label', 'Type shown on the place, e.g. “Cable car”', 40)}
        {text('mood', 'Mood, e.g. Chill or Scenic', 30)}
        <div className="od-field"><label htmlFor="ep-price_per_person">Price per person (blank if it varies)</label>
          <div className="price-row"><CurrencySelect value={f.currency} onChange={v => setF({ ...f, currency: v })} /><input id="ep-price_per_person" maxLength={8} inputMode="numeric" value={f.price_per_person} onChange={set('price_per_person')} /></div>
        </div>
        <label className="all-day">Show as “From …”<input type="checkbox" role="switch" checked={from} onChange={e => setFrom(e.target.checked)} /></label>
        {text('deal', 'Deal badge, e.g. 50% OFF', 40)}
        {text('valid_until', 'Offer or event ends on', 10, { type: 'date' })}
        {area('price_note', 'Price notes (what’s included, catches)', 600)}
        {area('hours', 'Hours', 300)}
        {area('booking', 'Booking', 300)}
        {area('description', 'Description', 2000)}
        {area('notes', 'Good to know', 2000)}
        {text('google_url', 'Google Maps link (if the button opens the wrong page)', 1000, { type: 'url', inputMode: 'url' })}
        {text('source_url', 'Link to the reel or post', 500, { type: 'url', inputMode: 'url' })}
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="action primary" disabled={busy} onClick={save}>Save changes</button>
      </div>
    </Sheet>
  );
}
