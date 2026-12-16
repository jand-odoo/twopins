import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

const EDGE = 22;      // px from the left edge where a back swipe can start
const TRIGGER = 72;   // finger travel that counts as "go back"

/**
 * Swipe from the left edge to go back, like a native iPhone app (home-screen web
 * apps don't get the system gesture). Calls history.back(), so it closes the top
 * layer through the same path as the phone's own back.
 */
export function EdgeBack({ enabled }: { enabled: boolean }) {
  const [dx, setDx] = useState(0);
  const live = useRef(enabled);
  live.current = enabled;

  useEffect(() => {
    let s: { x: number; y: number; active: boolean } | null = null;
    const start = (e: TouchEvent) => {
      const t = e.touches[0];
      s = live.current && e.touches.length === 1 && t.clientX <= EDGE ? { x: t.clientX, y: t.clientY, active: false } : null;
    };
    const move = (e: TouchEvent) => {
      if (!s) return;
      const t = e.touches[0], mx = t.clientX - s.x, my = t.clientY - s.y;
      if (!s.active) {
        if (Math.abs(my) > 12 && Math.abs(my) > mx) { s = null; return; }   // that's a scroll
        if (mx < 10) return;
        s.active = true;
      }
      // Ours now: keep the map / list underneath from moving too.
      e.preventDefault();
      e.stopPropagation();
      setDx(Math.max(0, mx));
    };
    const end = (e: TouchEvent) => {
      if (!s) return;
      const was = s;
      s = null;
      if (!was.active) return;
      e.stopPropagation();
      const travelled = (e.changedTouches[0]?.clientX ?? 0) - was.x;
      setDx(0);
      if (e.type === 'touchend' && travelled >= TRIGGER) {
        navigator.vibrate?.(6);
        history.back();
      }
    };
    document.addEventListener('touchstart', start, { capture: true, passive: true });
    document.addEventListener('touchmove', move, { capture: true, passive: false });
    document.addEventListener('touchend', end, { capture: true });
    document.addEventListener('touchcancel', end, { capture: true });
    return () => {
      document.removeEventListener('touchstart', start, { capture: true });
      document.removeEventListener('touchmove', move, { capture: true });
      document.removeEventListener('touchend', end, { capture: true });
      document.removeEventListener('touchcancel', end, { capture: true });
    };
  }, []);

  if (!dx) return null;
  const ready = dx >= TRIGGER;
  const shown = Math.min(dx, TRIGGER + 24);
  return (
    <div className={'edge-back' + (ready ? ' ready' : '')} aria-hidden="true"
      style={{ transform: `translate(${shown * 0.62 - 44}px, -50%) scale(${0.7 + Math.min(1, dx / TRIGGER) * 0.3})`, opacity: Math.min(1, dx / 30) }}>
      <Icon name="back" />
    </div>
  );
}
