import { useState } from 'react';
import { Sheet } from './Sheet';
import { useSaveOnClose } from '../data/autosave';
import { budgetLimit, initialFilters, selectPlaces, statusNames, type Filters, type Place } from '../data/places';

type Key = keyof Filters;
export type FilterAnchor = 'refine' | 'map' | 'area' | 'budget';

function labelFor(k: Key, v: string | boolean) {
  if (k === 'deals') return v ? 'Deals only' : 'All places';
  if (k === 'liked') return v ? 'Liked only' : 'All places';
  if (k === 'expiring') return v ? 'Ending within 14 days' : 'All places';
  if (k === 'status' && v === 'To do') return 'Not done yet';
  if (k === 'budget' && budgetLimit[v as string] !== undefined && v !== 'Free') return 'Up to ' + v;
  return String(v);
}

export function FilterSheet({ anchor, places, filters, query, onApply, onChange, onClose }: {
  anchor: FilterAnchor; places: Place[]; filters: Filters; query: string;
  onApply: (f: Filters) => void; onChange: (f: Filters) => void; onClose: () => void;
}) {
  const [draft, setDraft] = useState<Filters>({ ...filters });
  // Closing the sheet any other way keeps what you picked.
  const saved = useSaveOnClose(draft, onChange);
  const opts: Record<Key, [string, (string | boolean)[]]> = {
    area: ['Location', ['All areas', ...new Set(places.map(p => p.area))]],
    budget: ['Budget per person', ['Any', ...Object.keys(budgetLimit)]],
    status: ['Status', ['To do', 'All', ...Object.values(statusNames), 'Archived']],
    expiring: ['Expiring soon', [false, true]],
    kind: ['Activity', ['All', 'Eat', 'Do', 'See']],
    mood: ['Mood', ['Any', ...new Set(places.map(p => p.mood).filter(Boolean))]],
    deals: ['Promotions', [false, true]],
    liked: ['Favourites', [false, true]],
  };
  // On the map, location is what you're looking at: skip it unless it's already narrowed.
  const keys = (anchor === 'refine' ? Object.keys(opts) : anchor === 'map' ? Object.keys(opts).filter(k => k !== 'area' || filters.area !== 'All areas') : [anchor]) as Key[];
  const n = selectPlaces(places, draft, query).length;
  const title = anchor === 'refine' || anchor === 'map' ? 'Filters' : anchor === 'area' ? 'Choose an area' : 'Set a budget';

  return (
    <Sheet title={title} onClose={onClose} footer={
      <div className="od-row">
        <button type="button" className="action secondary" onClick={() => { const init = initialFilters(); setDraft(d => ({ ...d, ...Object.fromEntries(keys.map(k => [k, init[k]])) })); }}>Reset</button>
        <button type="button" className="action primary od-fill" onClick={() => { saved(); onApply(draft); }}>Show {n} {n === 1 ? 'place' : 'places'}</button>
      </div>
    }>
      {keys.map(k => (
        <fieldset className="group" key={k}>
          <legend>{opts[k][0]}</legend>
          <div className="od-cluster">
            {opts[k][1].map(v => (
              <button key={String(v)} type="button" className="choose" aria-pressed={draft[k] === v} onClick={() => setDraft({ ...draft, [k]: v })}>{labelFor(k, v)}</button>
            ))}
          </div>
        </fieldset>
      ))}
    </Sheet>
  );
}
