// Our own photos: picking them (one, or a whole grid) and looking through them.
import { useRef, useState } from 'react';
import { Icon } from './Icon';
import type { Viewing } from './PhotoViewer';
import { MAX_PHOTOS, photoUrl, shrinkPhoto, smallPhoto } from '../data/days';
import { api } from '../data/api';

const upload = async (file: File) => (await api.uploadPhoto(await shrinkPhoto(file))).id;

/** "Photo (optional)": a wide tile to add one, then the picture with × and Change on it. Uploads as soon as it's picked. */
export function PhotoPicker({ photo, onPhoto, busy, onBusy, onError }: {
  photo: string | null; onPhoto: (id: string | null) => void; busy: boolean; onBusy: (on: boolean) => void; onError: (msg: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const choose = () => input.current?.click();
  async function pick(file: File | undefined) {
    if (!file) return;
    onBusy(true); onError('');
    try { onPhoto(await upload(file)); }
    catch { onError('This photo could not be added. Try a JPEG or PNG.'); }
    finally { onBusy(false); if (input.current) input.current.value = ''; }
  }
  return (
    <div className="od-field" role="group" aria-labelledby="photoLabel">
      <span id="photoLabel">Photo (optional)</span>
      <input hidden type="file" ref={input} accept="image/*" aria-label="Choose a photo" onChange={e => pick(e.target.files?.[0])} />
      {photo ? (
        <div className="photo-wide">
          <img alt="" src={photoUrl(photo)} />
          {!busy && <button type="button" className="photo-remove" aria-label="Remove photo" onClick={() => onPhoto(null)}><Icon name="close" /></button>}
          <button type="button" className="photo-change" aria-label="Change photo" disabled={busy} onClick={choose}><span><Icon name="camera" />{busy ? 'Adding photo…' : 'Change'}</span></button>
        </div>
      ) : (
        <button type="button" className="photo-add" disabled={busy} onClick={choose}><Icon name="camera" />{busy ? 'Adding photo…' : 'Add a photo'}</button>
      )}
    </div>
  );
}

/** "Photos (optional)": every photo in a grid, the first one is the cover. Pick several at once; tap one to make it the cover.
 *  `fallback` is a picture it shows until it has its own (a date's plan picture); that one can't be removed here. */
export function PhotoGrid({ photos, onPhotos, busy, onBusy, onError, fallback = null }: {
  photos: string[]; onPhotos: (ids: string[]) => void; busy: boolean; onBusy: (on: boolean) => void; onError: (msg: string) => void; fallback?: string | null;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState<(string | null)[]>([]); // the ones being uploaded, in order: their id once they're in
  const choose = () => input.current?.click(), empty = !photos.length && !adding.length && !fallback;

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
    else if (files.length > picked.length) onError(`That’s ${MAX_PHOTOS} photos, the most one memory can hold. The rest weren’t added.`);
    if (input.current) input.current.value = '';
  }

  return (
    <div className="od-field" role="group" aria-labelledby="photoLabel">
      <div className="photo-head"><span id="photoLabel">Photos (optional)</span>{photos.length > 0 && <span className="hint">{photos.length} of {MAX_PHOTOS}</span>}</div>
      <input hidden type="file" multiple ref={input} accept="image/*" aria-label="Choose photos" onChange={e => pick([...(e.target.files ?? [])])} />
      {empty ? <button type="button" className="photo-add" onClick={choose}><Icon name="camera" />Add photos</button> : (
        <div className="photo-grid">
          {photos.map((id, i) => (
            <div key={id} className="photo-tile">
              <button type="button" className="photo-pick" aria-label={i ? `Make photo ${i + 1} the cover` : 'Photo 1, the cover'} disabled={busy}
                onClick={() => { if (i) onPhotos([id, ...photos.filter(x => x !== id)]); }}><img alt="" src={smallPhoto(photoUrl(id))} /></button>
              {i === 0 && <span className="photo-tag">Cover</span>}
              {!busy && <button type="button" className="photo-remove" aria-label={`Remove photo ${i + 1}`} onClick={() => onPhotos(photos.filter(x => x !== id))}><Icon name="close" /></button>}
            </div>
          ))}
          {!photos.length && !adding.length && fallback && <div className="photo-tile"><img alt="" src={smallPhoto(photoUrl(fallback))} /><span className="photo-tag">From the plan</span></div>}
          {adding.map((id, i) => <div key={id ?? i} className="photo-tile" data-wait={!id}>{id && <img alt="" src={smallPhoto(photoUrl(id))} />}</div>)}
          {!busy && photos.length < MAX_PHOTOS && <button type="button" className="photo-add" aria-label="Add photos" onClick={choose}><Icon name="plus" /></button>}
        </div>
      )}
      <span className="hint" role="status">{busy ? 'Adding photos…' : photos.length > 1 ? 'Tap a photo to make it the cover.' : ''}</span>
    </div>
  );
}

/** Photos to look through: one as it is, several side by side to swipe. Tap one for full screen. */
export function PhotoAlbum({ photos, title, line, onView }: { photos: string[]; title: string; line: string; onView: (v: Viewing) => void }) {
  const rail = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const many = photos.length > 1;
  const alt = (i: number) => `Our photo from ${title}${many ? `, ${i + 1} of ${photos.length}` : ''}`;
  // The photo's own picture on this page; brought into view first, as you may have swiped on in full screen.
  const thumb = (i: number) => {
    const tile = rail.current?.children[i] as HTMLElement | undefined;
    if (tile && many) rail.current!.scrollTo({ left: tile.offsetLeft, behavior: 'instant' });
    return tile?.querySelector('img') ?? null;
  };
  const open = (start: number) => onView({
    title, line, start, thumb,
    images: photos.map((id, i) => {
      const img = rail.current?.children[i]?.querySelector('img');
      return { src: photoUrl(id), alt: alt(i), width: img?.naturalWidth || undefined, height: img?.naturalHeight || undefined };
    }),
  });
  const step = () => { const [a, b] = rail.current!.children; return (b as HTMLElement).offsetLeft - (a as HTMLElement).offsetLeft; };
  return (
    <div className={many ? 'album' : 'reading-photo'}>
      <div ref={rail} className={many ? 'album-rail' : undefined} data-no-drag={many || undefined}
        onScroll={many ? () => setAt(Math.min(photos.length - 1, Math.max(0, Math.round(rail.current!.scrollLeft / step())))) : undefined}>
        {photos.map((id, i) => (
          <button key={id} type="button" className="album-photo" aria-label={`Open ${alt(i)}`} onClick={() => open(i)}>
            <img className="od-media" alt="" src={photoUrl(id)} loading={i > 1 ? 'lazy' : undefined} decoding="async" />
          </button>
        ))}
      </div>
      {many && <span className="album-count" aria-hidden="true">{at + 1} / {photos.length}</span>}
      {many && <div className="album-dots" aria-hidden="true">{photos.map((id, i) => <i key={id} data-on={i === at} />)}</div>}
    </div>
  );
}
