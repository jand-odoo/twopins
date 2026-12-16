import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { smallPhoto } from '../data/days';
import { reducedMotion } from '../data/motion';
import type { Place } from '../data/places';

const EASE = 'cubic-bezier(.2,.8,.2,1)';

/**
 * Full-screen photo from the place panel. It grows out of the thumbnail (`thumb`),
 * the photo's own colours glow behind it, and the full-size file fades in over the
 * small copy that is already on the phone. Tap, ✕, Escape, back or a swipe down
 * shrinks it back into the thumbnail. Set `closing` to close it from outside (back).
 */
export function PhotoViewer({ place, thumb, closing, onClose }: {
  place: Place; thumb: () => HTMLElement | null; closing?: boolean; onClose: () => void;
}) {
  const image = place.image!;
  const [full, setFull] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const photo = useRef<HTMLDivElement>(null);
  const shut = useRef<() => void>(() => {});
  const live = useRef({ onClose, thumb });
  live.current = { onClose, thumb };

  // Where the photo sits when open: as big as fits between the top bar and the caption.
  const [box, setBox] = useState(() => fit(image.width, image.height));
  const boxRef = useRef(box);
  boxRef.current = box;
  useEffect(() => {
    const onResize = () => setBox(fit(image.width, image.height));
    addEventListener('resize', onResize);
    return () => removeEventListener('resize', onResize);
  }, [image.width, image.height]);

  useLayoutEffect(() => {
    const el = root.current!, pic = photo.current!;
    const calm = reducedMotion();
    const open = { transform: 'none', clipPath: 'inset(0px 0px round 2px)' };
    const from = calm ? null : toThumb(live.current.thumb(), boxRef.current);
    if (from) pic.animate([from, open], { duration: 380, easing: EASE });
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: calm ? 0 : 260, easing: 'ease-out' });

    let done = false;
    shut.current = () => {
      if (done) return;
      done = true;
      el.classList.add('leaving');
      el.style.setProperty('--pull', '0px');
      const to = calm ? null : toThumb(live.current.thumb(), boxRef.current);
      const ms = calm ? 0 : 300;
      if (to) pic.animate([open, to], { duration: ms, easing: EASE, fill: 'forwards' });
      else el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, fill: 'forwards' });
      setTimeout(() => live.current.onClose(), ms);
    };

    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') shut.current(); };
    document.addEventListener('keydown', onKey);
    // Swipe down to close: the photo follows the finger and the glow fades.
    let y0 = 0, t0 = 0, dy = 0, dragged = false, id: number | null = null;
    const down = (e: PointerEvent) => { if (id === null) { id = e.pointerId; y0 = e.clientY; t0 = e.timeStamp; dy = 0; dragged = false; } };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      dy = Math.max(0, e.clientY - y0);
      if (dy > 6 || dragged) {
        dragged = true;
        el.classList.add('dragging');
        el.style.setProperty('--pull', dy + 'px');
        el.style.setProperty('--fade', String(Math.min(dy / 500, .7)));
      }
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = null;
      el.classList.remove('dragging');
      const fast = dy / Math.max(1, e.timeStamp - t0) > 0.5;
      if (dy > 110 || (dy > 40 && fast)) shut.current();
      else { el.style.setProperty('--pull', '0px'); el.style.setProperty('--fade', '0'); }
      if (dragged) { // a drag, not a tap: swallow the click that follows
        const stop = (c: Event) => c.stopPropagation();
        el.addEventListener('click', stop, { capture: true, once: true });
        setTimeout(() => el.removeEventListener('click', stop, { capture: true }), 0);
      }
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }, []);

  useEffect(() => { if (closing) shut.current(); }, [closing]);

  const small = smallPhoto(image.src);
  return (
    <div id="photoViewer" ref={root} role="dialog" aria-modal="true" aria-label={'Photo of ' + place.name} tabIndex={-1} onClick={() => shut.current()}>
      <div className="pv-glow" style={{ backgroundImage: `url("${small}")` }} aria-hidden="true" />
      <div className="pv-stage">
        <div className="pv-photo" ref={photo} style={{ left: box.x, top: box.y, width: box.w, height: box.h }}>
          <img className="pv-small" src={small} alt="" aria-hidden="true" />
          <img className="pv-full" src={image.src} alt={image.alt} data-ready={full} onLoad={() => setFull(true)} decoding="async" />
        </div>
      </div>
      <div className="pv-caption">
        <h2 className="od-clamp-2">{place.name}</h2>
        <p className="od-truncate">{[place.area, place.label || place.kind].filter(Boolean).join(' · ')}</p>
        <span className="pv-hint">Swipe down to close</span>
      </div>
      <button type="button" className="pv-close round" aria-label="Close photo" onClick={e => { e.stopPropagation(); shut.current(); }}><Icon name="close" /></button>
    </div>
  );
}

/** Transform and clip that shrink the open photo onto the (square, rounded) thumbnail. */
function toThumb(el: HTMLElement | null, box: { x: number; y: number; w: number; h: number }) {
  const r = el?.getBoundingClientRect();
  if (!el || !r || !r.width || r.bottom < 0 || r.top > innerHeight) return null;
  const s = Math.min(r.width, r.height), k = s / Math.min(box.w, box.h);
  const dx = r.left + r.width / 2 - (box.x + box.w / 2), dy = r.top + r.height / 2 - (box.y + box.h / 2);
  const ix = (box.w - s / k) / 2, iy = (box.h - s / k) / 2, radius = parseFloat(getComputedStyle(el).borderRadius) || 16;
  return { transform: `translate(${dx}px, ${dy}px) scale(${k})`, clipPath: `inset(${iy}px ${ix}px round ${radius / k}px)` };
}

/** Safe-area insets in px (env() can't be read from script directly). */
function insets() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)';
  document.body.append(probe);
  const c = getComputedStyle(probe), out = { top: parseFloat(c.paddingTop) || 0, bottom: parseFloat(c.paddingBottom) || 0 };
  probe.remove();
  return out;
}

/** The largest box with the photo's shape that fits between the top bar and the caption. */
function fit(w: number, h: number) {
  const safe = insets();
  const top = safe.top + 64, bottom = safe.bottom + 128;
  const aw = innerWidth, ah = Math.max(120, innerHeight - top - bottom);
  const k = Math.min(aw / w, ah / h);
  const bw = Math.round(w * k), bh = Math.round(h * k);
  return { x: Math.round((aw - bw) / 2), y: Math.round(top + (ah - bh) / 2), w: bw, h: bh };
}
