import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { smallPhoto } from '../data/days';
import { reducedMotion } from '../data/motion';
import type { Place } from '../data/places';

const EASE = 'cubic-bezier(.2,.8,.2,1)';

/**
 * Full-screen photo from the place panel. It grows out of the thumbnail (`thumb`),
 * the photo's own colours glow behind it, and the full-size file fades in over the
 * small copy that is already on the phone. Pinch or double-tap to zoom. Tap, ✕, Escape,
 * back or a swipe down shrinks it back into the thumbnail. Set `closing` to close it from outside (back).
 */
export function PhotoViewer({ place, thumb, closing, onClose }: {
  place: Place; thumb: () => HTMLElement | null; closing?: boolean; onClose: () => void;
}) {
  const image = place.image!;
  const [full, setFull] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const photo = useRef<HTMLDivElement>(null);
  const zoom = useRef<HTMLDivElement>(null);
  const shut = useRef<() => void>(() => {});
  const tap = useRef<(e: { clientX: number; clientY: number }) => void>(() => {});
  const unzoom = useRef<() => void>(() => {});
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
      unzoom.current();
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

    // Zoom: pinch with two fingers, or double-tap. While zoomed, one finger moves the photo around.
    const zoomEl = zoom.current!;
    let s = 1, tx = 0, ty = 0;
    const MAX = 4;
    const apply = (animate: boolean) => {
      zoomEl.style.transition = animate ? `transform .3s ${EASE}` : 'none';
      zoomEl.style.transform = s === 1 && !tx && !ty ? '' : `translate(${tx}px, ${ty}px) scale(${s})`;
      el.classList.toggle('zoomed', s > 1.01);
    };
    // Keep the photo covering its frame: no empty edges when you let go.
    const settle = () => {
      const { w, h } = boxRef.current;
      if (s < 1.05) { s = 1; tx = 0; ty = 0; }
      else { s = Math.min(s, MAX); tx = Math.min(0, Math.max(w - w * s, tx)); ty = Math.min(0, Math.max(h - h * s, ty)); }
      apply(true);
    };
    const zoomAt = (cx: number, cy: number, to: number) => { // cx, cy: point inside the frame that stays put
      const c = { x: (cx - tx) / s, y: (cy - ty) / s };
      s = to; tx = cx - c.x * s; ty = cy - c.y * s;
    };
    const local = (x: number, y: number) => ({ x: x - boxRef.current.x, y: y - boxRef.current.y });

    // Fingers on the screen. One finger: swipe down to close (or pan when zoomed). Two: pinch.
    const fingers = new Map<number, { x: number; y: number }>();
    let y0 = 0, t0 = 0, dy = 0, dragged = false;
    let pinch: { d: number; s: number; c: { x: number; y: number } } | null = null;
    let pan: { x: number; y: number; tx: number; ty: number } | null = null;
    let zooming = false; // a pinch or pan is going on, until every finger is up
    const gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
    const mid = () => { const [a, b] = [...fingers.values()]; return local((a.x + b.x) / 2, (a.y + b.y) / 2); };
    const resetPull = () => { el.classList.remove('dragging'); el.style.setProperty('--pull', '0px'); el.style.setProperty('--fade', '0'); };

    const down = (e: PointerEvent) => {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 2) {
        resetPull(); pan = null; dragged = true; zooming = true;
        const m = mid();
        pinch = { d: gap(), s, c: { x: (m.x - tx) / s, y: (m.y - ty) / s } };
      } else if (fingers.size === 1) {
        y0 = e.clientY; t0 = e.timeStamp; dy = 0; dragged = false;
        if (s > 1) { pan = { x: e.clientX, y: e.clientY, tx, ty }; zooming = true; }
      }
    };
    const move = (e: PointerEvent) => {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      f.x = e.clientX; f.y = e.clientY;
      if (pinch && fingers.size >= 2) {
        const raw = pinch.s * gap() / pinch.d;
        s = raw < 1 ? 1 - (1 - raw) * .4 : raw > MAX ? MAX + (raw - MAX) * .2 : raw; // a little give past the limits
        const m = mid();
        tx = m.x - pinch.c.x * s; ty = m.y - pinch.c.y * s;
        apply(false);
      } else if (pan) {
        if (Math.hypot(e.clientX - pan.x, e.clientY - pan.y) > 6) dragged = true;
        tx = pan.tx + e.clientX - pan.x; ty = pan.ty + e.clientY - pan.y;
        apply(false);
      } else if (!zooming) {
        dy = Math.max(0, e.clientY - y0);
        if (dy > 6 || dragged) {
          dragged = true;
          el.classList.add('dragging');
          el.style.setProperty('--pull', dy + 'px');
          el.style.setProperty('--fade', String(Math.min(dy / 500, .7)));
        }
      }
    };
    const up = (e: PointerEvent) => {
      if (!fingers.delete(e.pointerId)) return;
      if (zooming) {
        if (fingers.size < 2) pinch = null;
        if (!fingers.size) { pan = null; zooming = false; settle(); }
        else if (fingers.size === 1 && s > 1) { const [f] = [...fingers.values()]; pan = { x: f.x, y: f.y, tx, ty }; } // keep panning with the finger left
      } else if (!fingers.size) {
        el.classList.remove('dragging');
        const fast = dy / Math.max(1, e.timeStamp - t0) > 0.5;
        if (dy > 110 || (dy > 40 && fast)) shut.current();
        else resetPull();
      }
      if (dragged && !fingers.size) { // a drag, not a tap: swallow the click that follows
        const stop = (c: Event) => c.stopPropagation();
        el.addEventListener('click', stop, { capture: true, once: true });
        setTimeout(() => el.removeEventListener('click', stop, { capture: true }), 0);
      }
    };

    // Taps: double-tap zooms in where you tapped (or back out); a single tap closes, unless zoomed.
    let lastTap = 0, tapTimer = 0;
    tap.current = (e: { clientX: number; clientY: number }) => {
      const now = Date.now();
      if (now - lastTap < 300) {
        clearTimeout(tapTimer); lastTap = 0;
        if (s > 1) { s = 1; tx = 0; ty = 0; }
        else { const p = local(e.clientX, e.clientY); zoomAt(p.x, p.y, 2.5); }
        settle();
        return;
      }
      lastTap = now;
      if (s === 1) tapTimer = window.setTimeout(() => shut.current(), 260);
    };
    unzoom.current = () => { s = 1; tx = 0; ty = 0; apply(true); };

    // Stop iOS from zooming the whole page instead.
    const noPageZoom = (e: Event) => e.preventDefault();
    el.addEventListener('gesturestart', noPageZoom);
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
      el.removeEventListener('gesturestart', noPageZoom);
      clearTimeout(tapTimer);
    };
  }, []);

  useEffect(() => { if (closing) shut.current(); }, [closing]);

  const small = smallPhoto(image.src);
  return (
    <div id="photoViewer" ref={root} role="dialog" aria-modal="true" aria-label={'Photo of ' + place.name} tabIndex={-1} onClick={e => tap.current(e)}>
      <div className="pv-glow" style={{ backgroundImage: `url("${small}")` }} aria-hidden="true" />
      <div className="pv-stage">
        <div className="pv-photo" ref={photo} style={{ left: box.x, top: box.y, width: box.w, height: box.h }}>
          <div className="pv-zoom" ref={zoom}>
            <img className="pv-small" src={small} alt="" aria-hidden="true" />
            <img className="pv-full" src={image.src} alt={image.alt} data-ready={full} onLoad={() => setFull(true)} decoding="async" />
          </div>
        </div>
      </div>
      <div className="pv-caption">
        <h2 className="od-clamp-2">{place.name}</h2>
        <p className="od-truncate">{[place.area, place.label || place.kind].filter(Boolean).join(' · ')}</p>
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
