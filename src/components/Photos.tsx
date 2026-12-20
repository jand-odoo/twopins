// Our own photos: picking them in a grid, and looking through them.
import { useRef, useState } from 'react';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { dayText, hkDay, MAX_PHOTOS, photoUrl, shortDate, shrinkPhoto, smallPhoto, type CalEvent } from '../data/days';
import { api } from '../data/api';
import { useArrange } from '../data/arrange';
import { viewPhotos, type Viewing } from '../data/viewing';
import type { Place } from '../data/places';

/** Scrolls a row of photos so that number `i` can be seen. */
function showTile(rail: HTMLElement | null, i: number) {
  const tile = rail?.children[i] as HTMLElement | undefined;
  if (tile) rail!.scrollTo({ left: tile.offsetLeft, behavior: 'instant' });
}

const upload = async (file: File) => (await api.uploadPhoto(await shrinkPhoto(file))).id;

/** "Photos (optional)": every photo in a grid, the first one is the cover. Pick several at once, tap one to see it
 *  full screen, hold one to rearrange them. `cover`: false when the first one isn't what
 *  the place shows (a memory's photo is). */
export function PhotoGrid({ photos, onPhotos, busy, onBusy, onError, title, onView, cover = true }: {
  photos: string[]; onPhotos: (ids: string[]) => void; busy: boolean; onBusy: (on: boolean) => void; onError: (msg: string) => void;
  title: string; onView: (v: Viewing) => void; cover?: boolean;
}) {
  const field = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), grid = useRef<HTMLDivElement>(null);
  const [adding, setAdding] = useState<(string | null)[]>([]); // the ones being uploaded, in order: their id once they're in
  const move = (from: number, to: number) => { const ids = [...photos]; ids.splice(to, 0, ...ids.splice(from, 1)); onPhotos(ids); };
  const { arranging, stop } = useArrange(field, !busy && photos.length > 1, move);
  const choose = () => input.current?.click(), empty = !photos.length && !adding.length;
  const open = (start: number) => onView(viewPhotos(photos.map(photoUrl), start, title, '', i => grid.current?.querySelectorAll('img')[i]));

  async function pick(files: File[]) {
    if (!files.length) return;
    const picked = files.slice(0, MAX_PHOTOS - photos.length), got: (string | null)[] = picked.map(() => null);
    let next = 0, failed = 0;
    onBusy(true); onError(''); setAdding([...got]);
    // Two at a time: quick, without the phone having to hold many full-size photos at once.
    const work = async () => {
      while (next < picked.length) {
        const i = next++;
        try { got[i] = await upload(picked[i]); setAdding([...got]); } catch { failed++; }
      }
    };
    await Promise.all([work(), work()]);
    onPhotos([...photos, ...got.filter(id => id !== null)]);
    setAdding([]); onBusy(false);
    if (failed) onError(failed === 1 ? 'One photo could not be added. Try a JPEG or PNG.' : failed + ' photos could not be added. Try JPEG or PNG.');
    else if (files.length > picked.length) onError(`That’s ${MAX_PHOTOS} photos, the most that fit here. The rest weren’t added.`);
    if (input.current) input.current.value = '';
  }

  return (
    <div className="od-field" role="group" aria-labelledby="photoLabel" ref={field}>
      <div className="photo-head"><span id="photoLabel">Photos (optional)</span>
        {arranging ? <button type="button" className="photo-done" onClick={stop}>Done</button> : photos.length > 0 && <span className="hint">{photos.length} of {MAX_PHOTOS}</span>}</div>
      <input hidden type="file" multiple ref={input} accept="image/*" aria-label="Choose photos" onChange={e => pick([...(e.target.files ?? [])])} />
      {empty ? <button type="button" className="photo-add" onClick={choose}><Icon name="camera" />Add photos</button> : (
        <div className="photo-grid" ref={grid} data-arranging={arranging || undefined}>
          {photos.map((id, i) => (
            <div key={id} className="photo-tile" data-tile>
              <button type="button" className="photo-pick" aria-label={`See photo ${i + 1} of ${photos.length} full screen`} aria-keyshortcuts="ArrowLeft ArrowRight" disabled={busy}
                onClick={() => { if (arranging) stop(); else open(i); }}
                onKeyDown={e => {
                  const to = i + (e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0), me = e.currentTarget;
                  if (to !== i && to >= 0 && to < photos.length) { e.preventDefault(); move(i, to); requestAnimationFrame(() => me.focus()); }
                }}><img alt="" src={smallPhoto(photoUrl(id))} /></button>
              {!busy && <button type="button" className="photo-remove" aria-label={`Remove photo ${i + 1}`} onClick={() => onPhotos(photos.filter(x => x !== id))}><Icon name="close" /></button>}
            </div>
          ))}
          {photos.length > 0 && cover && <span className="photo-tag photo-first">Cover</span>}
          {adding.map((id, i) => <div key={id ?? i} className="photo-tile" data-wait={!id}>{id && <img alt="" src={smallPhoto(photoUrl(id))} />}</div>)}
          {!busy && photos.length < MAX_PHOTOS && <button type="button" className="photo-add" aria-label="Add photos" onClick={choose}><Icon name="plus" /></button>}
        </div>
      )}
      {busy && <span className="hint" role="status">Adding photos…</span>}
    </div>
  );
}

/** Photos to look through: one as it is, several side by side to swipe. Tap one for full screen. */
export function PhotoAlbum({ photos, title, line, onView }: { photos: string[]; title: string; line: string; onView: (v: Viewing) => void }) {
  const rail = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const many = photos.length > 1;
  const open = (start: number) => onView(viewPhotos(photos.map(photoUrl), start, title, line,
    i => rail.current?.children[i]?.querySelector('img'), many ? i => showTile(rail.current, i) : undefined));
  const step = () => { const [a, b] = rail.current!.children; return (b as HTMLElement).offsetLeft - (a as HTMLElement).offsetLeft; };
  return (
    <div className={many ? 'album' : 'reading-photo'}>
      <div ref={rail} className={many ? 'album-rail' : undefined} data-no-drag={many || undefined}
        onScroll={many ? () => setAt(Math.min(photos.length - 1, Math.max(0, Math.round(rail.current!.scrollLeft / step())))) : undefined}>
        {photos.map((id, i) => (
          <button key={id} type="button" className="album-photo" aria-label={`Open photo ${i + 1} of ${photos.length}`} onClick={() => open(i)}>
            <img className="od-media" alt="" src={photoUrl(id)} loading={i > 1 ? 'lazy' : undefined} decoding="async" />
          </button>
        ))}
      </div>
      {many && <span className="album-count" aria-hidden="true">{at + 1} / {photos.length}</span>}
      {many && <div className="album-dots" aria-hidden="true">{photos.map((id, i) => <i key={id} data-on={i === at} />)}</div>}
    </div>
  );
}

/** A place's photos in its panel: a row of small ones to tap, and "Add photos". One photo alone is already the picture at the top. */
export function PlacePhotos({ srcs, title, line, onView, onAdd }: { srcs: string[]; title: string; line: string; onView: (v: Viewing) => void; onAdd: () => void }) {
  const rail = useRef<HTMLDivElement>(null);
  return (
    <section className="place-photos" aria-label="Photos">
      <div className="od-row"><h3 className="od-fill">Photos{srcs.length > 1 && <span className="hint"> {srcs.length}</span>}</h3>
        <button type="button" className="us-text" id="addPlacePhotos" onClick={onAdd}><Icon name="plus" />Add photos</button></div>
      {srcs.length > 1 && (
        <div className="place-rail" ref={rail} data-no-drag>
          {srcs.map((src, i) => (
            <button key={src} type="button" aria-label={`Open photo ${i + 1} of ${srcs.length}`}
              onClick={() => onView(viewPhotos(srcs, i, title, line, n => rail.current?.children[n]?.querySelector('img'), n => showTile(rail.current, n)))}>
              <img alt="" src={smallPhoto(src)} loading="lazy" decoding="async" />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/** Photos to save from "Add photos": on one of our visits (its memory), or on the place itself. */
export interface PhotoChange { visit: CalEvent | null; photos: string[]; were: string[] }

const visitDay = (e: CalEvent) => (e.start === hkDay() ? 'Today' : shortDate(e.start) + (e.start.slice(0, 4) === hkDay().slice(0, 4) ? '' : ' ' + e.start.slice(0, 4)));

/** "Add photos" on a place. Once we've been there they go in that visit's memory: the latest one, unless we pick another.
 *  Before that they stay with the place, and those can still be changed here later. */
export function PlacePhotosSheet({ place, visits, onSave, onView, onClose }: {
  place: Place; visits: CalEvent[]; onSave: (changes: PhotoChange[]) => Promise<void>; onView: (v: Viewing) => void; onClose: () => void;
}) {
  // As they were when this opened: what we change is compared with that.
  const [homes] = useState(() => [...visits.map(visit => ({ visit, photos: visit.memory?.photos ?? [] })), ...(!visits.length || place.photos.length ? [{ visit: null, photos: place.photos }] : [])]);
  const [lists, setLists] = useState(() => homes.map(h => h.photos));
  const [at, setAt] = useState(0);
  const [uploading, setUploading] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const { visit } = homes[at];
  async function save() {
    const changes = homes.map((h, i): PhotoChange => ({ visit: h.visit, photos: lists[i], were: h.photos })).filter(c => c.photos.join() !== c.were.join());
    if (!changes.length) return onClose();
    setBusy(true); setError('');
    try { await onSave(changes); } catch { setError('Couldn’t save that. Try again.'); setBusy(false); }
  }
  return (
    <Sheet title="Add photos" onClose={onClose}>
      <div className="calendar-form">
        <div className="recap"><strong>{place.name}</strong><span>{homes.length === 1 && visit ? 'Our visit · ' + (visit.start === hkDay() ? 'Today' : dayText(visit.start)) : place.area}</span></div>
        {homes.length > 1 && (
          <fieldset className="group">
            <legend>Which visit?</legend>
            <div className="od-cluster">
              {homes.map((h, i) => <button key={h.visit?.id ?? ''} type="button" className="choose" aria-pressed={i === at} disabled={uploading || busy} onClick={() => { setAt(i); setError(''); }}>{h.visit ? visitDay(h.visit) : 'Before we went'}</button>)}
            </div>
          </fieldset>
        )}
        <PhotoGrid key={at} photos={lists[at]} onPhotos={ids => setLists(all => all.map((l, i) => (i === at ? ids : l)))} busy={uploading} onBusy={setUploading} onError={setError}
          cover={!!visit || !homes.some(h => h.visit && h.photos.length)} title={place.name} onView={onView} />
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="action primary" id="savePlacePhotos" disabled={busy || uploading} onClick={save}>Save photos</button>
      </div>
    </Sheet>
  );
}
