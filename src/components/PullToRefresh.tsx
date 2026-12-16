import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

const TRIGGER = 70;   // finger travel (after resistance) that starts a refresh
const HOLD = 56;      // where the content rests while refreshing
const MAX = 110;

/**
 * Pull-to-refresh for the home-screen app (iOS gives standalone web apps none).
 * Works on any scrolling page (.od-scroll) that is at the top, but not on the map or inside sheets.
 */
export function PullToRefresh({ onRefresh, disabled }: { onRefresh: () => Promise<unknown>; disabled: boolean }) {
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const state = useRef<{ y: number; x: number; el: HTMLElement; active: boolean } | null>(null);
  const live = useRef({ pull: 0, busy: false, disabled });
  live.current = { pull, busy, disabled };

  useEffect(() => {
    const move = (el: HTMLElement | null, px: number, animate: boolean) => {
      if (!el) return;
      el.style.transition = animate ? 'transform .25s ease' : 'none';
      el.style.transform = px ? `translateY(${px}px)` : '';
    };
    const start = (e: TouchEvent) => {
      if (live.current.busy || live.current.disabled || e.touches.length !== 1) return;
      const target = e.target as HTMLElement;
      if (target.closest('#atlas, .shade, input, textarea, select, #agenda, #monthDays, .od-rail')) return;
      const el = target.closest<HTMLElement>('.od-scroll');
      if (!el || el.scrollTop > 0) return;
      state.current = { y: e.touches[0].clientY, x: e.touches[0].clientX, el, active: false };
    };
    const drag = (e: TouchEvent) => {
      const s = state.current;
      if (!s) return;
      const dy = e.touches[0].clientY - s.y, dx = e.touches[0].clientX - s.x;
      if (!s.active) {
        // Only take over a clear downward pull from the very top.
        if (dy < 8 || Math.abs(dx) > dy || s.el.scrollTop > 0) { if (dy < -4 || Math.abs(dx) > 12) state.current = null; return; }
        s.active = true;
      }
      e.preventDefault();
      const px = Math.min(MAX, (dy - 8) * 0.5);
      setPull(px);
      move(s.el, px, false);
    };
    const end = async () => {
      const s = state.current;
      state.current = null;
      if (!s?.active) return;
      if (live.current.pull < TRIGGER) { setPull(0); move(s.el, 0, true); return; }
      setBusy(true); setPull(HOLD); move(s.el, HOLD, true);
      navigator.vibrate?.(8);
      try {
        // New app version? The service worker reloads the page by itself when one is found.
        const reg = await navigator.serviceWorker?.getRegistration();
        await Promise.all([onRefresh(), reg?.update().catch(() => {}), new Promise(r => setTimeout(r, 600))]); // spinner shows at least briefly
      } finally {
        setBusy(false); setPull(0); move(s.el, 0, true);
      }
    };
    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchmove', drag, { passive: false });
    document.addEventListener('touchend', end);
    document.addEventListener('touchcancel', end);
    return () => {
      document.removeEventListener('touchstart', start);
      document.removeEventListener('touchmove', drag);
      document.removeEventListener('touchend', end);
      document.removeEventListener('touchcancel', end);
    };
  }, [onRefresh]);

  if (!pull && !busy) return null;
  const ready = pull >= TRIGGER;
  return (
    <div className={'pull-refresh' + (busy ? ' busy' : '')} role="status" aria-live="polite"
      style={{ transform: `translate(-50%, ${Math.min(pull, HOLD) - 44}px)`, opacity: Math.min(1, pull / 40) }}>
      {busy ? <i className="pull-spin" aria-hidden="true" /> : (
        // Arrow points down while pulling and flips up once letting go will refresh.
        <span style={{ transform: `rotate(${ready ? 0 : 180}deg)` }}><Icon name="send" /></span>
      )}
      <span className="sr-only">{busy ? 'Refreshing' : ready ? 'Release to refresh' : 'Pull to refresh'}</span>
    </div>
  );
}
