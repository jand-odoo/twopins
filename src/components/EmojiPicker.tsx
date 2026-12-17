import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { reducedMotion } from '../data/motion';
import { preloadEmoji, recent, remember } from '../data/emojiPicks';
import { Icon } from './Icon';

/**
 * The custom-mood picker: it grows out of the dashed tile over the mood grid, and the
 * emoji you tap flies back into the tile while the picker shrinks into it. No keyboard.
 * Recent picks are kept on this phone.
 */
const TABS = [
  ['recent', '🕘', 'Recent'], ['smileys', '😀', 'Smileys & people'], ['animals', '🐶', 'Animals & nature'], ['food', '🍔', 'Food & drink'],
  ['activity', '⚽', 'Activities'], ['travel', '✈️', 'Travel & places'], ['objects', '💡', 'Objects'], ['symbols', '❤️', 'Symbols'], ['flags', '🏳️', 'Flags'],
] as const;
const OPEN_MS = 550, CLOSE_MS = 450, FLY_MS = 620, POP_ITEMS = 70;

/** A light tap you can feel: iPhones (iOS 18+) tick when a switch toggles; Android can vibrate. */
function tick() {
  if (navigator.vibrate?.(8)) return;
  const label = document.createElement('label'), input = document.createElement('input');
  input.type = 'checkbox'; input.setAttribute('switch', ''); label.ariaHidden = 'true'; label.style.display = 'none';
  label.append(input); document.head.append(label); label.click(); label.remove();
}

interface Props {
  /** The dashed tile it grows from and returns to. */
  tile: HTMLElement;
  /** Called as the picker starts shrinking back (bring the moods back). */
  onClosing: () => void;
  /** Called once it's gone, with the emoji picked (or '' if closed without one). */
  onDone: (emoji: string) => void;
}

export function EmojiPicker({ tile, onClosing, onDone }: Props) {
  const sheet = tile.closest<HTMLElement>('.sheet')!;
  const panelRef = useRef<HTMLDivElement>(null), scrollRef = useRef<HTMLDivElement>(null), tabsRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const [groups, setGroups] = useState<Record<string, string[]>>({ recent: recent() });
  const [tab, setTab] = useState(() => (groups.recent.length ? 0 : 1));
  const [ind, setInd] = useState<{ left: number; width: number } | null>(null);
  const closing = useRef(false);

  // Cover the mood grid down to just above the Done button.
  useLayoutEffect(() => {
    const s = sheet.getBoundingClientRect(), g = tile.parentElement!.getBoundingClientRect();
    const foot = sheet.querySelector('.sheet-foot')?.getBoundingClientRect().top ?? s.bottom - 16;
    setBox({ top: g.top - s.top + sheet.scrollTop, left: g.left - s.left, width: g.width, height: Math.max(320, foot - 12 - g.top) });
    sheet.style.overflowY = 'hidden';
    return () => { sheet.style.overflowY = ''; };
  }, [sheet, tile]);

  useEffect(() => {
    let live = true;
    preloadEmoji().then(d => { if (live) setGroups(g => ({ ...g, ...Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.split(' ')])) })); });
    return () => { live = false; };
  }, []);

  /** The tile's outline, as a clip-path on the panel. */
  const tileClip = () => {
    const t = tile.getBoundingClientRect(), p = panelRef.current!.getBoundingClientRect();
    return `inset(${t.top - p.top}px ${p.right - t.right}px ${p.bottom - t.bottom}px ${t.left - p.left}px round 16px)`;
  };

  // Grow out of the tile.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!box || !panel) return;
    panel.focus({ preventScroll: true });
    if (reducedMotion()) return;
    panel.animate([{ clipPath: tileClip(), opacity: 0.4 }, { clipPath: 'inset(0 0 0 0 round 22px)', opacity: 1 }],
      { duration: OPEN_MS, easing: 'cubic-bezier(.32,.72,0,1)' });
  }, [box]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = (emoji = '', from?: HTMLElement) => {
    if (closing.current) return;
    closing.current = true;
    onClosing();
    const panel = panelRef.current!;
    if (reducedMotion()) { onDone(emoji); return; }
    if (emoji && from) fly(emoji, from);
    panel.animate([{ clipPath: 'inset(0 0 0 0 round 22px)', opacity: 1 }, { clipPath: tileClip(), opacity: 0 }],
      { duration: CLOSE_MS, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'forwards' });
    setTimeout(() => onDone(emoji), emoji ? FLY_MS - 40 : CLOSE_MS);
  };

  /** A copy of the emoji arcs from where you tapped it into the tile. */
  const fly = (emoji: string, from: HTMLElement) => {
    const s = sheet.getBoundingClientRect(), a = from.getBoundingClientRect(), t = tile.getBoundingClientRect();
    const el = document.createElement('span');
    el.className = 'emoji-fly'; el.textContent = emoji; el.ariaHidden = 'true';
    el.style.left = a.left - s.left + a.width / 2 + 'px'; el.style.top = a.top - s.top + sheet.scrollTop + a.height / 2 + 'px';
    sheet.append(el);
    const dx = t.left + t.width / 2 - (a.left + a.width / 2), dy = t.top + t.height / 2 - (a.top + a.height / 2);
    el.animate([
      { transform: 'translate(-50%,-50%) scale(1)' },
      { transform: `translate(calc(-50% + ${dx / 2}px), calc(-50% + ${dy / 2 - 60}px)) scale(1.6)`, offset: 0.45 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1.05)` },
    ], { duration: FLY_MS, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove());
  };

  const pick = (e: string, from: HTMLElement) => { tick(); remember(e); close(e, from); };

  // The tab bar follows the section you've scrolled to.
  const onScroll = () => {
    const sc = scrollRef.current!, heads = sc.querySelectorAll<HTMLElement>('.emoji-head');
    let i = 0;
    heads.forEach((h, j) => { if (h.offsetTop - 24 <= sc.scrollTop) i = Number(h.dataset.tab ?? j); });
    setTab(i);
  };
  const jump = (i: number) => {
    const sc = scrollRef.current!, h = sc.querySelector<HTMLElement>(`.emoji-head[data-tab="${i}"]`);
    if (h) sc.scrollTo({ top: h.offsetTop - 4, behavior: reducedMotion() ? 'auto' : 'smooth' });
    setTab(i);
  };
  // Slide the highlight under the current tab.
  useLayoutEffect(() => {
    const b = tabsRef.current?.querySelector<HTMLElement>(`button[data-tab="${tab}"]`);
    if (b) setInd({ left: b.offsetLeft, width: b.offsetWidth });
  }, [tab, groups]);

  // ~1,900 buttons: build them once per list, not on every scroll.
  const pickRef = useRef(pick);
  pickRef.current = pick;
  const sections = useMemo(() => {
    let n = 0; // the first emojis pop in one after another
    return TABS.map(([key, , name], i) => groups[key]?.length ? (
      <section key={key}>
        <h3 className="emoji-head" data-tab={i}>{name}</h3>
        <div className="emoji-grid">
          {groups[key].map(e => (
            <button key={e} type="button" aria-label={e} style={n < POP_ITEMS ? { animationDelay: 120 + n++ * 9 + 'ms' } : { animation: 'none' }}
              onClick={ev => pickRef.current(e, ev.currentTarget)}>{e}</button>
          ))}
        </div>
      </section>
    ) : null);
  }, [groups]);

  return createPortal(
    <div ref={panelRef} className="emoji-panel" role="dialog" aria-label="Pick your own emoji" tabIndex={-1} data-no-drag
      style={box ? { top: box.top, left: box.left, width: box.width, height: box.height } : { visibility: 'hidden' }}
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}>
      <div className="emoji-top">
        <b>Pick your own</b>
        <button type="button" className="round" aria-label="Close emoji picker" onClick={() => close()}>
          <Icon name="close" />
        </button>
      </div>
      <div className="emoji-tabs" ref={tabsRef}>
        {ind && <span className="emoji-ind" style={ind} />}
        {TABS.map(([key, icon, name], i) => groups[key]?.length ? (
          <button key={key} type="button" data-tab={i} aria-label={name} aria-current={tab === i} onClick={() => jump(i)}>{icon}</button>
        ) : null)}
      </div>
      <div className="emoji-scroll" ref={scrollRef} onScroll={onScroll}>{sections}</div>
    </div>,
    sheet,
  );
}
