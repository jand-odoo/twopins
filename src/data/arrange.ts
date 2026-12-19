// Hold a tile in a grid and they all start to wiggle, like the iPhone home screen: then drag them into a new order.
import { useEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { reducedMotion } from './motion';

const HOLD = 350;  // ms before it counts as a hold
const SLOP = 5;    // px a finger may drift while holding (less than it takes to pull a sheet down)
const DROP = 200;  // ms for a tile to settle into its place (same as in shell.css)
type Drag = { tile: HTMLElement; tiles: HTMLElement[]; from: number; to: number; x: number; y: number };

/**
 * Tiles marked data-tile inside `box` can be rearranged while `can` is true; `onMove(from, to)` gets the result.
 * They keep wiggling until `stop`, a tap on a tile or a tap anywhere else, so several can be moved in a row.
 */
export function useArrange(box: RefObject<HTMLElement | null>, can: boolean, onMove: (from: number, to: number) => void) {
  const [on, setOn] = useState(false);
  const arranging = on && can;
  const live = useRef({ arranging, can, onMove });
  useEffect(() => { live.current = { arranging, can, onMove }; });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let timer = 0, swallow = false, dropping = false;
    let press: { x: number; y: number; tile: HTMLElement } | null = null, drag: Drag | null = null;

    const lift = () => {
      if (!press || !live.current.can) return;
      clearTimeout(timer);
      const tiles = [...el.querySelectorAll<HTMLElement>('[data-tile]')], from = tiles.indexOf(press.tile);
      if (from < 0) return;
      drag = { tile: press.tile, tiles, from, to: from, x: press.x, y: press.y };
      swallow = true;
      press.tile.classList.add('lifted');
      el.classList.add('moving');
      if (!live.current.arranging) navigator.vibrate?.(8);
      setOn(true);
    };
    const begin = (x: number, y: number, target: EventTarget | null) => {
      swallow = false;
      const at = target as HTMLElement | null, tile = at?.closest<HTMLElement>('[data-tile]');
      if (!tile || dropping || !live.current.can || at!.closest('.photo-remove')) return;
      press = { x, y, tile };
      timer = window.setTimeout(lift, HOLD);
    };
    /** Where tile `i` has to slide so it sits in place `n`. */
    const slide = (t: HTMLElement[], i: number, n: number) => { t[i].style.translate = `${t[n].offsetLeft - t[i].offsetLeft}px ${t[n].offsetTop - t[i].offsetTop}px`; };
    const follow = (x: number, y: number, e: Event) => {
      if (press && !drag) {
        const far = Math.hypot(x - press.x, y - press.y);
        if (live.current.arranging) { if (far > 2) lift(); } // already wiggling: no need to hold again
        else if (far > SLOP) { clearTimeout(timer); press = null; } // a scroll
      }
      if (!drag) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      const { tile, tiles, from } = drag, dx = x - drag.x, dy = y - drag.y;
      tile.style.translate = `${dx}px ${dy}px`;
      const away = (t: HTMLElement) => Math.hypot(t.offsetLeft - tile.offsetLeft - dx, t.offsetTop - tile.offsetTop - dy);
      const to = tiles.reduce((best, t, i) => (away(t) < away(tiles[best]) ? i : best), 0);
      if (to === drag.to) return;
      drag.to = to;
      tiles.forEach((_, i) => {
        if (i !== from) slide(tiles, i, i > from && i <= to ? i - 1 : i < from && i >= to ? i + 1 : i);
      });
    };
    const finish = () => {
      clearTimeout(timer);
      press = null;
      if (!drag) return;
      const { tile, tiles, from, to } = drag;
      drag = null; dropping = true;
      tile.classList.add('dropping');
      slide(tiles, from, to);
      window.setTimeout(() => {
        dropping = false;
        el.classList.remove('moving');
        if (to !== from) flushSync(() => live.current.onMove(from, to));
        tiles.forEach(t => { t.style.translate = ''; });
        tile.classList.remove('lifted', 'dropping');
      }, reducedMotion() ? 0 : DROP);
    };

    const ts = (e: TouchEvent) => { if (e.touches.length === 1) begin(e.touches[0].clientX, e.touches[0].clientY, e.target); else finish(); };
    const tm = (e: TouchEvent) => follow(e.touches[0].clientX, e.touches[0].clientY, e);
    const pd = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      begin(e.clientX, e.clientY, e.target);
      const mm = (m: PointerEvent) => follow(m.clientX, m.clientY, m);
      const mu = () => { removeEventListener('pointermove', mm); removeEventListener('pointerup', mu); finish(); };
      addEventListener('pointermove', mm);
      addEventListener('pointerup', mu);
    };
    // The click that follows a hold or a drag opens nothing.
    const click = (e: MouseEvent) => { if (swallow) { e.preventDefault(); e.stopPropagation(); swallow = false; } };
    const menu = (e: Event) => { if (press || drag) e.preventDefault(); };
    el.addEventListener('touchstart', ts, { passive: true });
    el.addEventListener('touchmove', tm, { passive: false });
    el.addEventListener('touchend', finish);
    el.addEventListener('touchcancel', finish);
    el.addEventListener('pointerdown', pd);
    el.addEventListener('click', click, true);
    el.addEventListener('contextmenu', menu);
    return () => {
      clearTimeout(timer);
      el.removeEventListener('touchstart', ts);
      el.removeEventListener('touchmove', tm);
      el.removeEventListener('touchend', finish);
      el.removeEventListener('touchcancel', finish);
      el.removeEventListener('pointerdown', pd);
      el.removeEventListener('click', click, true);
      el.removeEventListener('contextmenu', menu);
    };
  }, [box]);

  useEffect(() => {
    if (!arranging) return;
    const outside = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOn(false); };
    document.addEventListener('click', outside, true);
    return () => document.removeEventListener('click', outside, true);
  }, [arranging, box]);

  return { arranging, stop: () => setOn(false) };
}
