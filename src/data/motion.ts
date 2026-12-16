// Motion helpers: animated screen changes, and the back stack that makes the
// phone's back gesture (and our edge swipe) close whatever is open on top.
import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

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
