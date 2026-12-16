// Motion helpers: animated screen changes, and the back stack that makes the
// phone's back gesture (and our edge swipe) close whatever is open on top.
import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A CSS cubic-bezier() as a function of time (0 to 1), for motion run from script. */
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const at = (p1: number, p2: number, t: number) => ((1 + 3 * p1 - 3 * p2) * t + 3 * p2 - 6 * p1) * t * t + 3 * p1 * t;
  return (x: number) => {
    if (x <= 0 || x >= 1) return x <= 0 ? 0 : 1;
    let lo = 0, hi = 1;
    for (let i = 0; i < 20; i++) { const t = (lo + hi) / 2; if (at(x1, x2, t) < x) lo = t; else hi = t; }
    return at(y1, y2, (lo + hi) / 2);
  };
}

const OUT = [.2, .9, .22, 1] as const, IN = [.4, 0, 1, 1] as const;
/** The app's two motion curves (also --ease-out / --ease-in in shell.css) and how long a panel takes to slide. */
export const EASE_OUT = `cubic-bezier(${OUT})`, EASE_IN = `cubic-bezier(${IN})`, SLIDE_MS = 420;
/** EASE_OUT for the map camera, so it glides in step with a panel. */
export const easeOut = bezier(...OUT);

/**
 * Apply a state change with a short animated transition (View Transitions),
 * e.g. a crossfade between tabs or a place panel sliding away.
 * `kind` lets the CSS pick the animation (html[data-motion=…]).
 */
export function animate(update: () => void, kind = 'fade') {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };
  if (!doc.startViewTransition || reducedMotion() || document.visibilityState !== 'visible') return update();
  const root = document.documentElement;
  root.dataset.motion = kind;
  try {
    doc.startViewTransition(() => flushSync(update)).finished.finally(() => {
      if (root.dataset.motion === kind) delete root.dataset.motion;
    });
  } catch {
    delete root.dataset.motion;
    update();
  }
}

/**
 * Keep one browser-history entry per open layer (sheet, place, settings…), so the
 * system back gesture / back button closes the top layer instead of leaving the app.
 * `depth` is how many layers are open; `closeTop` closes the topmost one.
 */
export function useBackStack(depth: number, closeTop: () => void) {
  const pushed = useRef(0);   // our entries still on the history stack
  const skip = useRef(0);     // pops we started ourselves (layer closed in the app)
  const close = useRef(closeTop);
  close.current = closeTop;

  useEffect(() => {
    if (depth > pushed.current) {
      for (let i = pushed.current; i < depth; i++) history.pushState({ twoPins: i + 1 }, '');
      pushed.current = depth;
    } else if (depth < pushed.current) {
      const n = pushed.current - depth;
      pushed.current = depth;
      skip.current++;
      history.go(-n);
    }
  }, [depth]);

  useEffect(() => {
    const onPop = () => {
      if (skip.current > 0) { skip.current--; return; }
      if (pushed.current > 0) { pushed.current--; close.current(); }
    };
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);
}

/** Where a flick would carry a sheet: current position plus a bit of momentum. */
export const project = (px: number, velocity: number) => px + velocity * 180;

/** Nearest stop to a (projected) position. */
export const nearest = (stops: number[], px: number) =>
  stops.reduce((best, s, i) => (Math.abs(s - px) < Math.abs(stops[best] - px) ? i : best), 0);

/** Rubber-band resistance past an edge, like iOS. */
export const rubber = (over: number) => Math.sign(over) * Math.pow(Math.abs(over), 0.7);

export interface SheetDrag {
  grip: string;                         // selector: dragging here always moves the sheet
  list: () => HTMLElement | null;       // the sheet's scrolling content
  open: () => boolean;                  // fully open: the list scrolls; pull down from its top to lower
  current: () => number;                // sheet height now
  stops: () => number[];                // snap heights, low to high
  move: (px: number) => void;           // follow the finger
  release: (px: number, velocity: number) => void; // velocity in px/ms, + = up
  cancel: () => void;
  ignore?: string;                      // selector: never start a drag here
}

/** Drag a bottom sheet by touch (anywhere unless it's fully open) or by mouse (grip only). Returns a cleanup.
 *  The tap a drag ends with never counts as a tap on whatever is under the finger. */
export function dragSheet(el: HTMLElement, cfg: SheetDrag): () => void {
  type D = { x: number; y: number; px: number; grip: boolean; mode: 0 | 1 | -1; trail: { y: number; t: number }[]; last: number };
  let d: D | null = null;
  const begin = (x: number, y: number, t: number, target: HTMLElement) => {
    d = target.closest('input, textarea, select' + (cfg.ignore ? ', ' + cfg.ignore : '')) ? null
      : { x, y, px: cfg.current(), grip: !!target.closest(cfg.grip), mode: 0, trail: [{ y, t }], last: cfg.current() };
  };
  const follow = (x: number, y: number, t: number, e: Event) => {
    if (!d || d.mode === -1) return;
    const dy = y - d.y, dx = x - d.x;
    if (d.mode === 0) {
      const atTop = (cfg.list()?.scrollTop ?? 0) <= 0;
      if (cfg.open() && atTop && dy > 0 && e.cancelable) e.preventDefault(); // keep a pull-down ours from the first move
      if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
      if (Math.abs(dx) > Math.abs(dy) || !(d.grip || !cfg.open() || (atTop && dy > 0))) { d.mode = -1; return; }
      d.mode = 1;
      el.classList.add('dragging');
    }
    if (e.cancelable) e.preventDefault();
    d.trail.push({ y, t });
    if (d.trail.length > 6) d.trail.shift();
    const s = cfg.stops(), top = s[s.length - 1];
    let px = d.px - dy;
    if (px > top) px = top + rubber(px - top);
    d.last = Math.max(0, px);
    cfg.move(d.last);
  };
  const swallow = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
  const finish = (cancelled: boolean) => {
    const was = d;
    d = null;
    if (!was || was.mode !== 1) return;
    el.classList.remove('dragging');
    el.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => el.removeEventListener('click', swallow, { capture: true }), 80);
    if (cancelled) return cfg.cancel();
    const a = was.trail[0], b = was.trail[was.trail.length - 1];
    cfg.release(was.last, b.t > a.t ? -(b.y - a.y) / (b.t - a.t) : 0);
  };
  const ts = (e: TouchEvent) => { if (e.touches.length === 1) begin(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp, e.target as HTMLElement); else d = null; };
  const tm = (e: TouchEvent) => follow(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp, e);
  const te = (e: TouchEvent) => finish(e.type === 'touchcancel');
  const pd = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !(e.target as HTMLElement).closest(cfg.grip)) return;
    begin(e.clientX, e.clientY, e.timeStamp, e.target as HTMLElement);
    const mm = (m: PointerEvent) => follow(m.clientX, m.clientY, m.timeStamp, m);
    const mu = () => { removeEventListener('pointermove', mm); removeEventListener('pointerup', mu); finish(false); };
    addEventListener('pointermove', mm);
    addEventListener('pointerup', mu);
  };
  el.addEventListener('touchstart', ts, { passive: true });
  el.addEventListener('touchmove', tm, { passive: false });
  el.addEventListener('touchend', te);
  el.addEventListener('touchcancel', te);
  el.addEventListener('pointerdown', pd);
  return () => {
    el.removeEventListener('touchstart', ts);
    el.removeEventListener('touchmove', tm);
    el.removeEventListener('touchend', te);
    el.removeEventListener('touchcancel', te);
    el.removeEventListener('pointerdown', pd);
  };
}
