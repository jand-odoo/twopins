import { useRef, useState } from 'react';
import { Sheet } from './Sheet';
import { Icon } from './Icon';
import { Photo } from './bits';
import type { Place } from '../data/places';
import { dayText, hkDay, isOuting, photoUrl, shrinkPhoto, type CalEvent, type Memory } from '../data/days';
import { api } from '../data/api';

export function Stars({ n }: { n: number }) {
  return <span className="saved-stars" role="img" aria-label={n + ' out of 5 stars'}>{Array.from({ length: n }, (_, i) => <Icon key={i} name="star" />)}</span>;
}

/** Our own photo if there is one, else the place's photo, else a heart. */
export function MemoryImage({ photo, place, title }: { photo?: string | null; place?: Place; title: string }) {
  if (photo) return <img className="od-media od-media-cover" alt={'Our photo from ' + title} src={photoUrl(photo)} loading="lazy" decoding="async" />;
  if (place) return <Photo place={place} />;
  return <span className="empty-photo"><Icon name="heart" /></span>;
}

/** A date that only counts as visited (it marks itself once it's over): no photo, stars or note yet. */
const nothingYet = (e: CalEvent) => !e.addedVisit && !!e.memory && !e.memory.photo && !e.memory.rating && !e.memory.note;

/** "Photo (optional)": a wide tile to add one, then the picture with × and Change on it. Uploads as soon as it's picked.
 *  `fallback` is a picture it shows until it has its own (a date's plan picture); that one can't be removed here. */
export function PhotoPicker({ photo, onPhoto, busy, onBusy, onError, fallback = null }: {
  photo: string | null; onPhoto: (id: string | null) => void; busy: boolean; onBusy: (on: boolean) => void; onError: (msg: string) => void; fallback?: string | null;
}) {
  const input = useRef<HTMLInputElement>(null);
  const shown = photo ?? fallback, choose = () => input.current?.click();
  async function pick(file: File | undefined) {
    if (!file) return;
    onBusy(true); onError('');
    try { onPhoto((await api.uploadPhoto(await shrinkPhoto(file))).id); }
    catch { onError('This photo could not be added. Try a JPEG or PNG.'); }
    finally { onBusy(false); if (input.current) input.current.value = ''; }
  }
  return (
    <div className="od-field" role="group" aria-labelledby="photoLabel">
      <span id="photoLabel">Photo (optional)</span>
      <input hidden type="file" ref={input} accept="image/*" aria-label="Choose a photo" onChange={e => pick(e.target.files?.[0])} />
      {shown ? (
        <div className="photo-wide">
          <img alt="" src={photoUrl(shown)} />
          {photo && !busy && <button type="button" className="photo-remove" aria-label="Remove photo" onClick={() => onPhoto(null)}><Icon name="close" /></button>}
          <button type="button" className="photo-change" aria-label="Change photo" disabled={busy} onClick={choose}><span><Icon name="camera" />{busy ? 'Adding photo…' : 'Change'}</span></button>
        </div>
      ) : (
        <button type="button" className="photo-add" disabled={busy} onClick={choose}><Icon name="camera" />{busy ? 'Adding photo…' : 'Add a photo'}</button>
      )}
    </div>
  );
}

interface EditorProps {
  entry: CalEvent | null;      // a planned date to mark as visited, or a memory to edit
  place?: Place | null;        // preselected place for a new memory
  places: Place[];
  events: CalEvent[];
  onSave: (target: CalEvent | null, placeId: string, day: string, memory: Memory) => Promise<void>;
  onDelete: (entry: CalEvent) => Promise<void>;
  onClose: () => void;
}

// Mark a date as visited, add a memory, or edit one.
export function MemoryEditor({ entry, place, places, events, onSave, onDelete, onClose }: EditorProps) {
  const existing = entry?.memory ?? null;
  const today = hkDay();
  const planned = !!entry && !entry.addedVisit;
  const blank = !!entry && nothingYet(entry); // nothing to delete: "We didn't go" is on the sheet before this one
  const [placeId, setPlaceId] = useState(entry?.place || place?.id || '');
  const [day, setDay] = useState(entry?.start || today);
  const [photo, setPhoto] = useState<string | null>(existing?.photo ?? null);
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [note, setNote] = useState(existing?.note ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const chosen = places.find(p => p.id === placeId);
  const title = entry?.title || chosen?.name || '';
  // A new memory on the same day as a planned date for that place completes the plan instead.
  const match = !entry ? events.find(e => isOuting(e) && e.place === placeId && !e.memory && e.start === day) : undefined;

  async function save() {
    if (!planned && !chosen) return setError('Choose a place first.');
    if (!planned && (!day || day > today)) return setError('Choose today or an earlier date.');
    setBusy(true); setError('');
    try { await onSave(entry ?? match ?? null, placeId, planned ? entry!.start : day, { note: note.trim(), rating, photo }); }
    catch { setError('Couldn’t save that. Try again.'); setBusy(false); }
  }

  return (
    <Sheet title={existing ? 'Edit memory' : planned ? 'Mark as visited' : 'Add a memory'} onClose={onClose}>
      <div className="calendar-form" id="memoryForm">
        {planned ? (
          <div className="recap"><strong>{title}</strong><span>{dayText(entry!.start)}</span></div>
        ) : (
          <>
            <label className="od-field">Place
              <select id="memoryPlace" required value={placeId} onChange={e => setPlaceId(e.target.value)}>
                <option value="">Choose a saved place</option>
                {places.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="od-field">Visited on
              <input type="date" id="memoryDay" min="1901-01-01" max={today} value={day} required onChange={e => setDay(e.target.value)} />
            </label>
          </>
        )}
        <PhotoPicker photo={photo} onPhoto={setPhoto} busy={uploading} onBusy={setUploading} onError={setError} fallback={entry?.photo} />
        <fieldset className="group">
          <legend>How was it?</legend>
          <div className="rate-row">
            {[1, 2, 3, 4, 5].map(n => (
              <button key={n} type="button" aria-label={n + ' star' + (n > 1 ? 's' : '')} aria-pressed={n === rating}
                className={n <= rating ? 'star-on' : ''} onClick={() => setRating(rating === n ? 0 : n)}><Icon name="star" /></button>
            ))}
            <span className="hint" aria-live="polite">{rating ? rating + ' / 5' : 'Optional'}</span>
          </div>
        </fieldset>
        <label className="od-field">Our note
          <textarea maxLength={900} rows={3} placeholder="What do we want to remember?" value={note} onChange={e => setNote(e.target.value)} />
        </label>
        <p className="hint">{planned ? 'This date stays in Calendar.' : 'This visit also appears in Calendar.'} Saved for both of you.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="action primary" id="storeMemory" disabled={busy || uploading} onClick={save}>
          {match ? 'Mark planned date as visited' : existing ? 'Save changes' : 'Save memory'}
        </button>
        {existing && !blank && !askDelete && <button type="button" className="remove-date" onClick={() => setAskDelete(true)}>Delete memory</button>}
        {existing && askDelete && (
          <div id="forgetCheck">
            <p className="hint">Delete this memory and its photo? {planned ? 'The date stays in Calendar as one you didn’t go on.' : 'This also removes the visit from Calendar.'}</p>
            <div className="od-row">
              <button type="button" className="action secondary od-fill" onClick={() => setAskDelete(false)}>Cancel</button>
              <button type="button" className="action remove-confirm od-fill" disabled={busy}
                onClick={async () => { setBusy(true); try { await onDelete(entry!); } catch { setError('Couldn’t delete that. Try again.'); setBusy(false); } }}>Delete</button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}

export function ReadMemory({ entry, place, onEdit, onSkip, onViewPlace, onClose }: {
  entry: CalEvent; place?: Place; onEdit: () => void; onSkip: () => Promise<void>; onViewPlace?: () => void; onClose: () => void;
}) {
  const m = entry.memory!, blank = nothingYet(entry);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  return (
    <Sheet title="Our memory" onClose={onClose}>
      <div className="od-stack memory-reading">
        <div className="reading-photo"><MemoryImage photo={m.photo ?? entry.photo} place={place} title={entry.title} /></div>
        <div className="recap"><strong>{entry.title}</strong><span>{dayText(entry.start)}{place ? ' · ' + place.area : ''}</span></div>
        {m.rating > 0 && <Stars n={m.rating} />}
        {m.note && <p>{m.note}</p>}
        <button type="button" className="action primary" onClick={onEdit}><Icon name={blank ? 'camera' : 'pen'} />{blank ? 'Add a photo or note' : 'Edit memory'}</button>
        {place && onViewPlace && <button type="button" className="action secondary" onClick={onViewPlace}><Icon name="pin" />View place</button>}
        {error && <p className="error" role="alert">{error}</p>}
        {blank && <button type="button" className="us-text" disabled={busy} onClick={async () => {
          setBusy(true); setError('');
          try { await onSkip(); } catch { setError('Couldn’t save that. Try again.'); setBusy(false); }
        }}>We didn’t go</button>}
      </div>
    </Sheet>
  );
}

