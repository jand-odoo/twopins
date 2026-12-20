import { useState } from 'react';
import { Sheet } from './Sheet';
import { Icon } from './Icon';
import { Photo } from './bits';
import { people, type Person, type Place, type Spot } from '../data/places';
import { dayText, hkDay, isOuting, photoUrl, type CalEvent, type Memory } from '../data/days';
import { useWhere, WhereField } from './Where';
import { PhotoAlbum, PhotoGrid } from './Photos';
import type { Viewing } from '../data/viewing';

const PAIR: Person[] = ['me', 'partner'];
const nameOf = (who: Person) => (who === 'me' ? 'You' : people[who].name);

/** One person's stars, in their own colour. */
function Stars({ who, n }: { who: Person; n: number }) {
  return <span className="saved-stars" data-person={who} role="img" aria-label={`${nameOf(who)}: ${n} out of 5 stars`}>{Array.from({ length: n }, (_, i) => <Icon key={i} name="star" />)}</span>;
}

/** Both our ratings, one line each; whoever hasn't rated is left out. */
export function Ratings({ ratings, names }: { ratings: Memory['ratings']; names?: boolean }) {
  const given = PAIR.filter(who => ratings[who] > 0);
  if (!given.length) return null;
  return (
    <span className="both-stars" data-names={names}>
      {given.map(who => <span key={who} className="stars-line">{names && <span aria-hidden="true">{nameOf(who)}</span>}<Stars who={who} n={ratings[who]} /></span>)}
    </span>
  );
}

/** Our own photo if there is one, else the place's photo, else a heart. */
export function MemoryImage({ photo, place, title }: { photo?: string | null; place?: Place; title: string }) {
  if (photo) return <img className="od-media od-media-cover" alt={'Our photo from ' + title} src={photoUrl(photo)} loading="lazy" decoding="async" />;
  if (place) return <Photo place={place} />;
  return <span className="empty-photo"><Icon name="heart" /></span>;
}

/** A date that only counts as visited (it marks itself once it's over): no photo, stars or note yet. */
const nothingYet = (e: CalEvent) => !e.addedVisit && !!e.memory && !e.memory.photos.length && !e.memory.ratings.me && !e.memory.ratings.partner && !e.memory.note;

interface EditorProps {
  entry: CalEvent | null;      // a planned date to mark as visited, or a memory to edit
  place?: Place | null;        // where it was, or the preselected place for a new memory
  places: Place[];             // ours, for "Where?"
  start?: Place;               // where a dropped pin starts
  events: CalEvent[];
  onSave: (target: CalEvent | null, where: Spot | null, day: string, memory: Memory) => Promise<void>;
  onDelete: (entry: CalEvent) => Promise<void>;
  onViewPhotos: (v: Viewing) => void;
  onClose: () => void;
}

// Mark a date as visited, add a memory, or edit one.
export function MemoryEditor({ entry, place, places, start, events, onSave, onDelete, onViewPhotos, onClose }: EditorProps) {
  const existing = entry?.memory ?? null;
  const today = hkDay();
  const planned = !!entry && !entry.addedVisit;
  const blank = !!entry && nothingYet(entry); // nothing to delete: "We didn't go" is on the sheet before this one
  const [spot, setSpot] = useState<Spot | null>(place ?? null);
  const [day, setDay] = useState(entry?.start || today);
  const [photos, setPhotos] = useState(existing?.photos ?? []);
  const [rating, setRating] = useState(existing?.ratings.me ?? 0);
  const theirs = existing?.ratings.partner ?? 0; // only they can change it, on their phone
  const [note, setNote] = useState(existing?.note ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const title = entry?.title || spot?.name || '';
  const search = useWhere({ places, start: spot ?? start, onPick: s => { setSpot(s); setError(''); } });
  // A new memory on the same day as a planned date for that place completes the plan instead.
  const match = !entry ? events.find(e => isOuting(e) && !!spot?.id && e.place === spot.id && !e.memory && e.start === day) : undefined;

  async function save() {
    if (!planned && !spot) return setError('Choose a place first.');
    if (!planned && (!day || day > today)) return setError('Choose today or an earlier date.');
    setBusy(true); setError('');
    try { await onSave(entry ?? match ?? null, spot, planned ? entry!.start : day, { note: note.trim(), ratings: { me: rating, partner: theirs }, photos }); }
    catch { setError('Couldn’t save that. Try again.'); setBusy(false); }
  }

  return (
    <Sheet title={search.page ? search.title : existing ? 'Edit memory' : planned ? 'Mark as visited' : 'Add a memory'} onClose={onClose} {...search.sheet}>
      {search.page ?? <div className="calendar-form" id="memoryForm">
        {planned && <div className="recap"><strong>{title}</strong><span>{dayText(entry!.start)}</span></div>}
        <WhereField label={planned ? 'Where? (optional)' : 'Where?'} spot={spot} empty="Add a place" onOpen={search.open} onClear={() => setSpot(null)} />
        {!planned && (
          <label className="od-field">Visited on
            <input type="date" id="memoryDay" min="1901-01-01" max={today} value={day} required onChange={e => setDay(e.target.value)} />
          </label>
        )}
        <PhotoGrid photos={photos} onPhotos={setPhotos} busy={uploading} onBusy={setUploading} onError={setError} title={title || 'Our memory'} onView={onViewPhotos} />
        <fieldset className="group">
          <legend>How was it?</legend>
          <div className="rate-row" data-person="me">
            <span className="rate-name">You</span>
            {[1, 2, 3, 4, 5].map(n => (
              <button key={n} type="button" aria-label={n + ' star' + (n > 1 ? 's' : '')} aria-pressed={n === rating}
                className={n <= rating ? 'star-on' : ''} onClick={() => setRating(rating === n ? 0 : n)}><Icon name="star" /></button>
            ))}
          </div>
          <div className="rate-row" data-person="partner">
            <span className="rate-name">{people.partner.name}</span>
            {theirs ? (
              <span className="rate-theirs" role="img" aria-label={theirs + ' out of 5 stars'}>
                {[1, 2, 3, 4, 5].map(n => <i key={n} className={n <= theirs ? 'star-on' : ''}><Icon name="star" /></i>)}
              </span>
            ) : <span className="hint">Not rated yet</span>}
          </div>
        </fieldset>
        <label className="od-field">Our note
          <textarea maxLength={900} rows={3} placeholder="What do we want to remember?" value={note} onChange={e => setNote(e.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="action primary" id="storeMemory" disabled={busy || uploading} onClick={save}>
          {match ? 'Mark planned date as visited' : existing ? 'Save changes' : 'Save memory'}
        </button>
        {existing && !blank && !askDelete && <button type="button" className="remove-date" onClick={() => setAskDelete(true)}>Delete memory</button>}
        {existing && askDelete && (
          <div id="forgetCheck">
            <p className="hint">Delete this memory and its photos? {planned ? 'The date stays in Calendar as one you didn’t go on.' : 'This also removes the visit from Calendar.'}</p>
            <div className="od-row">
              <button type="button" className="action secondary od-fill" onClick={() => setAskDelete(false)}>Cancel</button>
              <button type="button" className="action remove-confirm od-fill" disabled={busy}
                onClick={async () => { setBusy(true); try { await onDelete(entry!); } catch { setError('Couldn’t delete that. Try again.'); setBusy(false); } }}>Delete</button>
            </div>
          </div>
        )}
      </div>}
    </Sheet>
  );
}

export function ReadMemory({ entry, place, places, start, onWhere, onEdit, onSkip, onViewPlace, onViewPhotos, onClose }: {
  entry: CalEvent; place?: Place; places: Place[]; start?: Place; onWhere: (s: Spot) => Promise<void>; onEdit: () => void; onSkip: () => Promise<void>; onViewPlace?: () => void; onViewPhotos: (v: Viewing) => void; onClose: () => void;
}) {
  const m = entry.memory!, blank = nothingYet(entry), photos = m.photos;
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const search = useWhere({ places, start, onPick: async s => {
    setBusy(true); setError('');
    try { await onWhere(s); } catch { setError('Couldn’t save that. Try again.'); }
    setBusy(false);
  } });
  return (
    <Sheet title={search.page ? search.title : 'Our memory'} onClose={onClose} {...search.sheet}>
      {search.page ?? <div className="od-stack memory-reading">
        {photos.length > 0 && <PhotoAlbum photos={photos} title={entry.title} line={dayText(entry.start)} onView={onViewPhotos} />}
        <div className="recap"><strong>{entry.title}</strong><span>{dayText(entry.start)}{place ? ' · ' + (place.spot && place.name !== entry.title ? place.name : place.area || place.name) : ''}</span></div>
        <Ratings ratings={m.ratings} names />
        {m.note && <p>{m.note}</p>}
        {!place && <WhereField spot={null} empty={busy ? 'Saving…' : 'Add where'} hint="So it shows on our map" onOpen={() => { if (!busy) search.open(); }} />}
        <button type="button" className="action primary" onClick={onEdit}><Icon name={blank ? 'camera' : 'pen'} />{blank ? 'Add photos or a note' : 'Edit memory'}</button>
        {place && onViewPlace && <button type="button" className="action secondary" onClick={onViewPlace}><Icon name="pin" />View place</button>}
        {error && <p className="error" role="alert">{error}</p>}
        {blank && <button type="button" className="us-text" disabled={busy} onClick={async () => {
          setBusy(true); setError('');
          try { await onSkip(); } catch { setError('Couldn’t save that. Try again.'); setBusy(false); }
        }}>We didn’t go</button>}
      </div>}
    </Sheet>
  );
}

