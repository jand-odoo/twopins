// Our own photos: picking them in a grid, and looking through them.
import { useRef, useState } from 'react';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { MAX_PHOTOS, photoUrl, shrinkPhoto, smallPhoto } from '../data/days';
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
 *  full screen, hold one to rearrange them. `fallback`: photos it shows until it has its own (a memory's plan). `cover`: a picture that
 *  always stays first (a place's, from Muse). Neither can be changed here. */
export function PhotoGrid({ photos, onPhotos, busy, onBusy, onError, title, onView, fallback = [], cover }: {
  photos: string[]; onPhotos: (ids: string[]) => void; busy: boolean; onBusy: (on: boolean) => void; onError: (msg: string) => void;
  title: string; onView: (v: Viewing) => void; fallback?: string[]; cover?: string;
}) {
  const field = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), grid = useRef<HTMLDivElement>(null);
  const [adding, setAdding] = useState<(string | null)[]>([]); // the ones being uploaded, in order: their id once they're in
  const move = (from: number, to: number) => { const ids = [...photos]; ids.splice(to, 0, ...ids.splice(from, 1)); onPhotos(ids); };
  const { arranging, stop } = useArrange(field, !busy && photos.length > 1, move);
  const choose = () => input.current?.click(), empty = !photos.length && !adding.length && !fallback.length && !cover;
  const shown = [...(cover ? [cover] : []), ...(photos.length ? photos : fallback).map(photoUrl)];
  const open = (start: number) => onView(viewPhotos(shown, start, title, '', i => grid.current?.querySelectorAll('img')[i]));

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
          {cover && <div className="photo-tile"><button type="button" className="photo-pick" aria-label="See the cover full screen" onClick={() => open(0)}><img alt="" src={smallPhoto(cover)} /></button><span className="photo-tag">Cover</span></div>}
          {photos.map((id, i) => (
            <div key={id} className="photo-tile" data-tile>
              <button type="button" className="photo-pick" aria-label={`See photo ${i + 1} of ${photos.length} full screen`} aria-keyshortcuts="ArrowLeft ArrowRight" disabled={busy}
                onClick={() => { if (arranging) stop(); else open(cover ? i + 1 : i); }}
                onKeyDown={e => {
                  const to = i + (e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0), me = e.currentTarget;
                  if (to !== i && to >= 0 && to < photos.length) { e.preventDefault(); move(i, to); requestAnimationFrame(() => me.focus()); }
                }}><img alt="" src={smallPhoto(photoUrl(id))} /></button>
              {!busy && <button type="button" className="photo-remove" aria-label={`Remove photo ${i + 1}`} onClick={() => onPhotos(photos.filter(x => x !== id))}><Icon name="close" /></button>}
            </div>
          ))}
          {photos.length > 0 && !cover && <span className="photo-tag photo-first">Cover</span>}
          {!photos.length && !adding.length && fallback.map((id, i) => (
            <div key={id} className="photo-tile"><button type="button" className="photo-pick" aria-label={`See plan photo ${i + 1} full screen`} onClick={() => open(i)}><img alt="" src={smallPhoto(photoUrl(id))} /></button>{i === 0 && <span className="photo-tag">From the plan</span>}</div>
          ))}
          {adding.map((id, i) => <div key={id ?? i} className="photo-tile" data-wait={!id}>{id && <img alt="" src={smallPhoto(photoUrl(id))} />}</div>)}
          {!busy && photos.length < MAX_PHOTOS && <button type="button" className="photo-add" aria-label="Add photos" onClick={choose}><Icon name="plus" /></button>}
        </div>
      )}
      <span className="hint" role="status">{busy ? 'Adding photos…' : photos.length > 1 ? 'Hold a photo, then drag to reorder.' + (cover ? '' : ' The first is the cover.') : ''}</span>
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

/** Add, sort and remove the photos we put on a place. Muse's cover, if it has one, stays first. */
export function PlacePhotosSheet({ place, onSave, onView, onClose }: { place: Place; onSave: (photos: string[]) => Promise<void>; onView: (v: Viewing) => void; onClose: () => void }) {
  const [photos, setPhotos] = useState(place.photos);
  const [uploading, setUploading] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const own = !!place.photos.length && place.image?.src === photoUrl(place.photos[0]);
  async function save() {
    setBusy(true); setError('');
    try { await onSave(photos); } catch { setError('Couldn’t save that. Try again.'); setBusy(false); }
  }
  return (
    <Sheet title="Add photos" onClose={onClose}>
      <div className="calendar-form">
        <div className="recap"><strong>{place.name}</strong><span>{place.area}</span></div>
        <PhotoGrid photos={photos} onPhotos={setPhotos} busy={uploading} onBusy={setUploading} onError={setError}
          cover={own ? undefined : place.image?.src} title={place.name} onView={onView} />
        <p className="hint">Photos from your memories here show up on the place by themselves.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="action primary" id="savePlacePhotos" disabled={busy || uploading} onClick={save}>Save photos</button>
      </div>
    </Sheet>
  );
}
