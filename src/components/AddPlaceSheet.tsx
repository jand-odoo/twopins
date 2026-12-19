import { useState } from 'react';
import { Sheet } from './Sheet';
import { savedText } from './bits';
import { people, type Kind, type Person, type Place } from '../data/places';
import { CurrencySelect } from './EditPlaceSheet';

const key = (s: string) => s.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

export function AddPlaceSheet({ places, onSave, onClose }: {
  places: Place[];
  onSave: (result: { added?: Place; merged?: Place }) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [area, setArea] = useState('');
  const [by, setBy] = useState<'me' | 'partner' | 'both'>('me');
  const [kind, setKind] = useState<Kind>('Eat');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('HKD');
  const [error, setError] = useState('');

  const existing = name && area ? places.find(p => key(p.name) === key(name) && key(p.area) === key(area)) : undefined;
  const incoming: Person[] = by === 'both' ? ['me', 'partner'] : [by];
  const changed = existing && incoming.some(id => !existing.savedBy.includes(id));

  function save() {
    const n = name.trim(), a = area.trim();
    if (!n) return setError('Enter the place name.');
    if (!a) return setError('Enter the area.');
    if (existing) return onSave({ merged: { ...existing, savedBy: [...new Set([...existing.savedBy, ...incoming])] } });
    if (amount !== '' && !/^\d{1,8}$/.test(amount)) return setError('Enter the price as a whole number.');
    onSave({ added: { id: 'new' + Date.now().toString(36), name: n, area: a, kind, category: '', mood: '', savedBy: incoming, liked: false, partnerLiked: false, photos: [],
      price: amount === '' ? null : Number(amount), currency, detail: 'Added manually.' } });
  }
  const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); save(); } };

  return (
    <Sheet title="Add a place" onClose={onClose}>
      <div className="edit od-stack">
        <div className="od-field"><label htmlFor="name">Place name (required)</label><input id="name" maxLength={80} required value={name} onChange={e => setName(e.target.value)} onKeyDown={enter} /></div>
        <div className="od-field"><label htmlFor="district">Area (required)</label><input id="district" maxLength={50} required value={area} onChange={e => setArea(e.target.value)} onKeyDown={enter} /></div>
        <div className="od-field"><label htmlFor="savedBy">Saved by</label>
          <select id="savedBy" value={by} onChange={e => setBy(e.target.value as typeof by)}>
            <option value="me">{people.me.name}</option><option value="partner">{people.partner.name}</option><option value="both">Both of us</option>
          </select>
        </div>
        {existing && <p id="duplicateInfo" role="status">{changed ? 'Already here. We’ll show both initials and keep the existing details.' : savedText(existing) + '. This place is already in the collection.'}</p>}
        {!existing && (
          <div className="od-stack">
            <div className="od-field"><label htmlFor="kind">Activity</label><select id="kind" value={kind} onChange={e => setKind(e.target.value as Kind)}><option>Eat</option><option>Do</option><option>See</option></select></div>
            <div className="od-field"><label htmlFor="amount">Price per person</label>
              <div className="price-row"><CurrencySelect value={currency} onChange={setCurrency} /><input type="number" min={0} max={99999999} inputMode="numeric" id="amount" value={amount} onChange={e => setAmount(e.target.value)} onKeyDown={enter} /></div>
            </div>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="action primary" onClick={save}>{existing ? (changed ? 'Keep both initials' : 'Show existing place') : 'Save place'}</button>
      </div>
    </Sheet>
  );
}
