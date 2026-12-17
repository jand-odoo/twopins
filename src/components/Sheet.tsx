import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';
import { EASE_OUT, rubber } from '../data/motion';

// Bottom sheet from the prototype (.shade / .sheet). Swipe it down to close, like iOS.
// The title bar stays put while it scrolls; an optional footer (main actions) stays pinned to the bottom.
export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const shadeRef = useRef<HTMLDivElement>(null);
  const closing = useRef(onClose);
  closing.current = onClose;

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Sit on top of the on-screen keyboard: iOS lays it over the page, so lift the sheet by the part it covers.
  useEffect(() => {
    const vv = window.visualViewport, shade = shadeRef.current;
    if (!vv || !shade) return;
    const fit = () => {
      const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      shade.style.paddingBottom = kb > 80 ? kb + 'px' : '';
    };
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); };
  }, []);

  useEffect(() => {
    const el = sheetRef.current, shade = shadeRef.current;
    if (!el || !shade) return;
    let d: { y: number; x: number; mode: 0 | 1 | -1; trail: { y: number; t: number }[]; dy: number } | null = null;
    const put = (dy: number, animate: boolean) => {
      el.style.transition = animate ? `transform .34s ${EASE_OUT}` : 'none';
      el.style.transform = dy ? `translate3d(0,${dy}px,0)` : '';
      shade.style.transition = animate ? 'background-color .34s ease' : 'none';
      shade.style.backgroundColor = dy > 0 ? `rgba(9,9,19,${0.28 * Math.max(0, 1 - dy / el.offsetHeight)})` : '';
    };
    const start = (e: TouchEvent) => {
      const t = e.touches[0];
      d = e.touches.length === 1 && !(e.target as HTMLElement).closest('input, textarea, select, .od-rail')
        ? { y: t.clientY, x: t.clientX, mode: 0, trail: [{ y: t.clientY, t: e.timeStamp }], dy: 0 } : null;
    };
    const move = (e: TouchEvent) => {
      if (!d || d.mode === -1) return;
      const t = e.touches[0], dy = t.clientY - d.y, dx = t.clientX - d.x;
      const atTop = el.scrollTop <= 0;
      if (d.mode === 0) {
        if (atTop && dy > 0 && e.cancelable) e.preventDefault(); // keep the first moves ours, not a bounce
        if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
        if (!atTop || dy < 0 || Math.abs(dx) > Math.abs(dy)) { d.mode = -1; return; }
        d.mode = 1;
        el.classList.add('dragging');
      }
      if (e.cancelable) e.preventDefault();
      d.trail.push({ y: t.clientY, t: e.timeStamp });
      if (d.trail.length > 6) d.trail.shift();
      d.dy = dy > 0 ? dy : rubber(dy) * 0.5;
      put(d.dy, false);
    };
    const end = (e: TouchEvent) => {
      const was = d;
      d = null;
      if (!was || was.mode !== 1) return;
      el.classList.remove('dragging');
      const a = was.trail[0], b = was.trail[was.trail.length - 1];
      const v = b.t > a.t ? (b.y - a.y) / (b.t - a.t) : 0; // px/ms, + = down
      if (e.type === 'touchend' && (was.dy > Math.min(160, el.offsetHeight * 0.3) || (v > 0.6 && was.dy > 24))) closing.current();
      else put(0, true);
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, []);

  return (
    <div className="shade" ref={shadeRef} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="sheet" ref={sheetRef} role="dialog" aria-modal="true" aria-labelledby="sheetTitle">
        <div className="od-row sheet-top">
          <span className="sheet-grab" aria-hidden="true" />
          <h2 id="sheetTitle">{title}</h2>
          <button ref={closeRef} type="button" className="round od-fixed" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="od-stack sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </section>
    </div>
  );
}
