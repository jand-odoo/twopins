import { useLayoutEffect, useRef, useState } from 'react';
import { Icon, type IconName } from './Icon';

/**
 * Tab bar with a sliding lens: tap a tab, or press and slide along the bar —
 * the lens follows the finger and the tab under it opens on release.
 */
export function Dock<T extends string>({ tabs, current, onPick }: {
  tabs: [T, IconName, string][];
  current: T;
  onPick: (tab: T) => void;
}) {
  const navRef = useRef<HTMLElement>(null);
  const lensRef = useRef<HTMLSpanElement>(null);
  const [lit, setLit] = useState<number | null>(null);
  const slid = useRef(false);
  const index = Math.max(0, tabs.findIndex(t => t[0] === current));
  // Latest props for the gesture handlers, which stay bound for the bar's lifetime.
  const live = useRef({ tabs, current, index, onPick });
  live.current = { tabs, current, index, onPick };

  // Rest the lens on the current tab (and keep it there when the bar resizes).
  useLayoutEffect(() => {
    const nav = navRef.current, lens = lensRef.current;
    if (!nav || !lens) return;
    const place = () => {
      const tab = nav.children[index + 1] as HTMLElement | undefined;
      if (!tab) return;
      lens.style.width = tab.offsetWidth + 'px';
      lens.style.height = tab.offsetHeight + 'px';
      lens.style.transform = `translateX(${tab.offsetLeft}px)`;
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(nav);
    return () => ro.disconnect();
  }, [index]);

  useLayoutEffect(() => {
    const nav = navRef.current, lens = lensRef.current;
    if (!nav || !lens) return;
    let id: number | null = null, x0 = 0, y0 = 0, sliding = false;
    const tabEls = () => [...nav.querySelectorAll<HTMLElement>('.tab')];
    const under = (x: number) => {
      const r = nav.getBoundingClientRect(), els = tabEls();
      let best = 0, dist = Infinity;
      els.forEach((el, i) => { const d = Math.abs(r.left + el.offsetLeft + el.offsetWidth / 2 - x); if (d < dist) { dist = d; best = i; } });
      return best;
    };
    const follow = (x: number) => {
      const r = nav.getBoundingClientRect(), els = tabEls(), w = els[0].offsetWidth;
      const min = els[0].offsetLeft, max = els[els.length - 1].offsetLeft;
      const left = Math.min(max + 10, Math.max(min - 10, x - r.left - w / 2));
      lens.style.transform = `translateX(${left}px)`;
      setLit(under(x));
    };
    const down = (e: PointerEvent) => {
      if (id !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      id = e.pointerId; x0 = e.clientX; y0 = e.clientY; sliding = false; slid.current = false;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      if (!sliding) {
        if (Math.abs(e.clientX - x0) < 8 || Math.abs(e.clientX - x0) < Math.abs(e.clientY - y0)) return;
        sliding = true; slid.current = true;
        nav.setPointerCapture(e.pointerId);
        nav.classList.add('sliding');
      }
      follow(e.clientX);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = null;
      if (!sliding) return;
      sliding = false;
      const pick = under(e.clientX), { tabs, current, onPick } = live.current;
      nav.classList.remove('sliding');
      setLit(null);
      const tab = tabs[pick][0];
      if (tab !== current) onPick(tab);
      else { const el = tabEls()[pick]; lens.style.transform = `translateX(${el.offsetLeft}px)`; }
    };
    const cancel = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = null; sliding = false;
      nav.classList.remove('sliding'); setLit(null);
      const el = tabEls()[live.current.index]; lens.style.transform = `translateX(${el.offsetLeft}px)`;
    };
    nav.addEventListener('pointerdown', down);
    nav.addEventListener('pointermove', move);
    nav.addEventListener('pointerup', up);
    nav.addEventListener('pointercancel', cancel);
    return () => {
      nav.removeEventListener('pointerdown', down);
      nav.removeEventListener('pointermove', move);
      nav.removeEventListener('pointerup', up);
      nav.removeEventListener('pointercancel', cancel);
    };
  }, []);

  return (
    <nav className="dock" aria-label="Main" ref={navRef}>
      <span className="dock-lens" ref={lensRef} aria-hidden="true" />
      {tabs.map(([key, icon, label], i) => (
        <button key={key} type="button" className={'tab' + (lit === i ? ' lit' : '')} id={key} aria-current={current === key ? 'page' : undefined}
          onClick={() => { if (slid.current) { slid.current = false; return; } onPick(key); }}>
          <Icon name={icon} /><span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
