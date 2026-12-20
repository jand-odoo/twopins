import { useRef, useState } from 'react';
import { Sheet } from './Sheet';
import { Icon } from './Icon';
import { DateRange, rangeText } from './DateRange';
import { PhotoGrid } from './Photos';
import type { Viewing } from '../data/viewing';
import type { Place, Spot } from '../data/places';
import { useWhere, WhereField } from './Where';
import {
  compactPartner, hkDay, isOuting, ownerName, type CalEvent, type Owner,
} from '../data/days';

export function OwnerMark({ who }: { who: Owner }) {
  return <i className="mark" aria-hidden="true" data-person={who}>{who === 'both' && <Icon name="heart" />}</i>;
}

interface Props {
  existing: CalEvent | null;
  mode: Owner;                  // 'both' opens it as "Plan a date"
  place?: Place | null;         // pre-linked place (from a place's detail)
  day: string;                  // default start day
  places: Place[];              // ours, for "Where?"
  start?: Place;                // where a dropped pin starts
  onSave: (e: CalEvent, where: Spot | null) => Promise<void>;
  onDelete: (e: CalEvent) => Promise<void>;
  onVisit: (e: CalEvent) => void;
  onViewPhotos: (v: Viewing) => void;
  onClose: () => void;
}

// Add or edit a calendar entry: someone's busy time, or a date together.
export function EventEditor({ existing, mode, place, day, places, start: around, onSave, onDelete, onVisit, onViewPhotos, onClose }: Props) {
  const dateMode = mode === 'both' || !!place || existing?.datePlan === true;
  const startDefault = existing?.start || (place && day < hkDay() ? hkDay() : day);
  const [who, setWho] = useState<Owner>(dateMode ? 'both' : existing?.owner || mode);
  const [spot, setSpot] = useState<Spot | null>(place ?? null);
  const [title, setTitle] = useState(existing?.title || place?.name || '');
  const [start, setStart] = useState(startDefault);
  const [end, setEnd] = useState(existing?.end || startDefault);
  const [picking, setPicking] = useState(false);
  const [note, setNote] = useState(existing?.note || '');
  const [photos, setPhotos] = useState(existing?.photos ?? []);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<[string, string] | null>(null);
  const [askDelete, setAskDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLDivElement>(null);

  const draft: CalEvent = {
    id: existing?.id || '', owner: who, datePlan: who === 'both', title: title.trim(), start, end,
    pos: existing?.pos ?? 0, place: who === 'both' ? spot?.id ?? null : null, note: note.trim(),
    addedVisit: existing?.addedVisit ?? false, skipped: existing?.skipped ?? false, photos, memory: null,
  };
  const where = who === 'both' ? spot : null;
  const fingerprint = JSON.stringify([draft, where && !where.id ? where : null]);
  const [initial] = useState(fingerprint);
  const unchanged = fingerprint === initial;

  const changed = () => { setError(null); setAskDelete(false); };
  const show = (e: [string, string]) => { setError(e); requestAnimationFrame(() => document.getElementById(e[0])?.focus()); };

  async function save() {
    const d = { ...draft, title: draft.title || where?.name || '' };
    if (!d.title) return show(['evTitle', 'Enter a title for this event.']);
    setBusy(true);
    try { await onSave(d, where); } catch { setError(['saveEvent', 'Couldn’t save that. Try again.']); setBusy(false); }
  }

  const search = useWhere({
    places, start: spot ?? around,
    onPick: s => { if (!title.trim() || title === spot?.name) setTitle(s.name); setSpot(s); changed(); },
  });
  const linked = places.find(p => p.id === where?.id), pictured = !!(linked?.image || linked?.photos.length); // the place brings its own picture

  const heading = dateMode ? (existing ? 'Edit date' : 'Plan a date') : existing ? 'Edit event' : 'New event';
  return (
    <Sheet title={search.page ? search.title : heading} onClose={onClose} {...search.sheet}>
      {search.page ?? <div className="calendar-form" ref={form} onInput={changed}>
        {!dateMode && (
          <fieldset className="group">
            <legend>Who’s busy?</legend>
            <div className="owners">
              {(['me', 'partner', 'both'] as Owner[]).map(o => (
                <button key={o} type="button" className="owner" data-person={o} aria-pressed={o === who} onClick={() => { setWho(o); changed(); }}>
                  <OwnerMark who={o} />{o === 'partner' ? compactPartner() : ownerName(o)}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <label className="od-field">Event title
          <input type="text" id="evTitle" required maxLength={100} placeholder="Trip, meeting or dinner" value={title}
            onChange={e => setTitle(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); save(); } }} />
        </label>
        {who === 'both' && <WhereField label="Where? (optional)" spot={spot} empty="Add a place" onOpen={search.open} onClear={() => { setSpot(null); changed(); }} />}
        <div className="od-field">
          <span id="evWhenLabel">When</span>
          <button type="button" id="evWhen" className="when-field" aria-expanded={picking} aria-labelledby="evWhenLabel evWhen"
            onClick={() => setPicking(!picking)}>
            <Icon name="calendar" /><span className="od-fill">{rangeText(start, end)}</span><Icon name="chevron" />
          </button>
        </div>
        {picking && <DateRange start={start} end={end} onChange={(a, b) => { setStart(a); setEnd(b); changed(); }} />}
        <label className="od-field">Notes (optional)
          <textarea id="evNote" rows={2} maxLength={600} placeholder="Add a detail for each other" value={note} onChange={e => setNote(e.target.value)} />
        </label>
        {(!pictured || photos.length > 0) && (
          <PhotoGrid photos={photos} onPhotos={ids => { setPhotos(ids); changed(); }} busy={uploading} onBusy={setUploading} onError={m => setError(m ? ['saveEvent', m] : null)}
            title={title.trim() || heading} onView={onViewPhotos} />
        )}
        {error && <p className="error" role="alert">{error[1]}</p>}
        <button type="button" className="action primary" id="saveEvent" disabled={busy || uploading} onClick={save}>
          {existing ? 'Save changes' : who === 'both' ? 'Save date' : 'Save event'}
        </button>
        {existing && isOuting(existing) && existing.start <= hkDay() && unchanged && (
          <button type="button" className="action secondary" onClick={() => onVisit(existing)}><Icon name="tick" />Mark as visited</button>
        )}
        {existing && !askDelete && <button type="button" className="remove-date" onClick={() => setAskDelete(true)}>Delete event</button>}
        {existing && askDelete && (
          <div className="od-stack">
            <p className="hint">Remove this event from the calendar{existing.place ? ' and Us' : ''}?</p>
            <div className="od-row">
              <button type="button" className="action secondary od-fill" onClick={() => setAskDelete(false)}>Keep</button>
              <button type="button" className="action remove-confirm od-fill" disabled={busy}
                onClick={async () => { setBusy(true); try { await onDelete(existing); } catch { setError(['saveEvent', 'Couldn’t delete that. Try again.']); setBusy(false); } }}>Delete</button>
            </div>
          </div>
        )}
      </div>}
    </Sheet>
  );
}
