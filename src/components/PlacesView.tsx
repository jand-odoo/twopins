import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Icon } from './Icon';
import { Initials, Photo, savedText } from './bits';
import { daysLeft, expiringSoon, initialFilters, money, type Filters, type Place } from '../data/places';
import { EASE_OUT, reducedMotion } from '../data/motion';

// Badge text: the deal, plus how long is left once an offer is ending within 14 days.
function endsLabel(p: Place) {
  if (!expiringSoon(p)) return p.deal;
  const d = daysLeft(p)!, left = d === 0 ? 'Ends today' : d === 1 ? '1 day left' : `${d} days left`;
  return p.deal ? `${p.deal} · ${d}d` : left; // short, so it clears the heart button
}

interface Props {
  shown: Place[];
  filters: Filters;
  query: string;
  dark: boolean;
  onQuery: (q: string) => void;
  onFilters: (f: Filters) => void;
  onOpenFilters: (anchor: 'refine' | 'area' | 'budget') => void;
  onAdd: () => void;
  onTheme: () => void;
  onLike: (p: Place) => void;
  onOpen: (p: Place) => void;
  onClear: () => void;
  museBusy: boolean;
  onAskMuse: () => void;
  onArchive: (p: Place) => void;
  onRestore: (p: Place) => void;
  onDeleteForever: (p: Place) => void;
  onHint: (msg: string) => void;
}

const HOLD_MS = 450;

export function PlacesView(p: Props) {
  const init = initialFilters();
  const areaOn = p.filters.area !== init.area, budgetOn = p.filters.budget !== init.budget;
  const visitedOn = p.filters.status === 'Done';   // has its own quick filter
  const refineOn = p.filters.liked || p.filters.kind !== 'All' || p.filters.mood !== 'Any' || p.filters.deals || (p.filters.status !== init.status && !visitedOn) || p.filters.expiring;
  const [beat, setBeat] = useState<string | null>(null);
  const themeLabel = p.dark ? 'Switch to light mode' : 'Switch to dark mode';
  const archivedView = p.filters.status === 'Archived';
  // Hold a card to tidy up, like the iPhone home screen: cards wiggle and get a − to archive.
  const [editing, setEditing] = useState(false);
  const [leaving, setLeaving] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<string | null>(null);
  const grid = useRef<HTMLElement>(null);
  const live = useRef({ editing, archivedView });
  live.current = { editing, archivedView };
  const stopEditing = () => setEditing(false);
  if (editing && (archivedView || !p.shown.length)) setEditing(false);

  const hasPlaces = p.shown.length > 0;   // the grid (and so the hold gesture) only exists with places
  useEffect(() => {
    const el = grid.current;
    if (!el) return;
    let timer = 0, x0 = 0, y0 = 0, held = false;
    const cancel = () => { clearTimeout(timer); timer = 0; };
    const down = (e: PointerEvent) => {
      if (live.current.editing || live.current.archivedView || !(e.target as HTMLElement).closest('.place')) return;
      x0 = e.clientX; y0 = e.clientY; held = false;
      timer = window.setTimeout(() => { held = true; timer = 0; setEditing(true); }, HOLD_MS);
    };
    const move = (e: PointerEvent) => { if (timer && Math.hypot(e.clientX - x0, e.clientY - y0) > 8) cancel(); };
    // The click that ends a hold must not open the place.
    const click = (e: MouseEvent) => { if (held) { held = false; e.preventDefault(); e.stopPropagation(); } };
    const menu = (e: Event) => { if ((e.target as HTMLElement).closest('.place')) e.preventDefault(); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', cancel);
    el.addEventListener('pointercancel', cancel);
    el.closest('#browse')?.addEventListener('scroll', cancel, { passive: true });
    el.addEventListener('click', click, true);
    el.addEventListener('contextmenu', menu);
    return () => {
      cancel();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', cancel);
      el.removeEventListener('pointercancel', cancel);
      el.closest('#browse')?.removeEventListener('scroll', cancel);
      el.removeEventListener('click', click, true);
      el.removeEventListener('contextmenu', menu);
    };
  }, [hasPlaces]);

  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setEditing(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [editing]);

  useEffect(() => {
    if (!confirm) return;
    const t = setTimeout(() => setConfirm(null), 3000);
    return () => clearTimeout(t);
  }, [confirm]);

  // Taking a card away (archive, restore, delete): it shrinks out, then the others glide into the gap.
  // Quick taps on several cards chain: each glide starts from where the card is on screen right now.
  const glideFrom = useRef<Map<string, [number, number]> | null>(null);
  const spots = () => {
    const at = grid.current?.getBoundingClientRect();
    return new Map([...grid.current?.querySelectorAll<HTMLElement>('.place') ?? []].map(card => {
      const r = card.getBoundingClientRect();
      return [card.dataset.id!, [r.left + r.width / 2 - at!.left, r.top + r.height / 2 - at!.top] as [number, number]];
    }));
  };
  const remove = (place: Place, done: (place: Place) => void) => {
    setLeaving(l => [...l, place.id]);
    setTimeout(() => {
      glideFrom.current = spots();
      setLeaving(l => l.filter(id => id !== place.id));
      done(place);
    }, reducedMotion() ? 0 : 220);
  };
  useLayoutEffect(() => {
    const from = glideFrom.current;
    glideFrom.current = null;
    if (!from || reducedMotion()) return;
    const cards = [...grid.current?.querySelectorAll<HTMLElement>('.place') ?? []];
    for (const card of cards) for (const a of card.getAnimations()) if (a.id === 'glide') a.cancel();
    const to = spots();
    for (const card of cards) {
      const a = from.get(card.dataset.id!), b = to.get(card.dataset.id!);
      if (a && b && (a[0] !== b[0] || a[1] !== b[1]))
        card.animate([{ transform: `translate(${a[0] - b[0]}px,${a[1] - b[1]}px)` }, { transform: 'none' }], { id: 'glide', duration: 380, easing: EASE_OUT });
    }
  }, [p.shown]);

  return (
    <div className="od-scroll" id="browse">
      <header className="top od-row">
        <h1 className="brand od-row">
          <svg viewBox="6 6 104 88" aria-hidden="true" focusable="false">
            <defs>
              <path id="pushpin" d="M-14 2a2 2 0 0 1 2-2h24a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-3l1 13c0 5 8 8 8 13v1a2 2 0 0 1-2 2H2.5l-2.1 24a.4.4 0 0 1-.8 0l-2.1-24H-16a2 2 0 0 1-2-2v-1c0-5 8-8 8-13l1-13h-3a2 2 0 0 1-2-2Z" />
            </defs>
            <use href="#pushpin" fill="#b3173c" transform="translate(34 16) rotate(-12)" />
            <use href="#pushpin" fill="#e8506a" transform="translate(90 30) rotate(8) scale(.84)" />
            <g fill="none" stroke="#d92d52" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 60c5-5 12-9 19-12" />
              <ellipse cx="38" cy="44" rx="13" ry="4" transform="rotate(-12 38 44)" />
              <path d="M50 40c5-2 9-5 14-10-8-6-10-15-5-16 3-.6 5 2 5 4 0-2 2-4.6 5-4 5 1 3 10-5 16 5 4 10 7 16 9" />
              <ellipse cx="92" cy="48" rx="11" ry="3.6" transform="rotate(8 92 48)" />
            </g>
          </svg>
          <span className="brand-name">Two Pins</span>
        </h1>
        {editing ? <button type="button" className="done-pill od-fixed" onClick={stopEditing}>Done</button> : (
        <div className="header-tools od-row od-fixed">
          <button type="button" className="round" id="askMuse" aria-busy={p.museBusy}
            aria-label={p.museBusy ? 'Checking new reels' : 'Check new reels'} title="Check new reels"
            onClick={p.onAskMuse}><Icon name="refresh" /></button>
          <button type="button" className="round" id="theme" aria-label={themeLabel} title={themeLabel} onClick={p.onTheme}><Icon name={p.dark ? 'sun' : 'moon'} /></button>
          <button type="button" id="add" className="round primary" aria-label="Add a place" onClick={p.onAdd}><Icon name="plus" /></button>
        </div>)}
      </header>
      <div className="od-row searchline">
        <label className="searchbox od-row od-fill">
          <Icon name="search" />
          <input type="search" aria-label="Search places" id="search" placeholder="Search places" autoComplete="off" value={p.query} onChange={e => p.onQuery(e.target.value)} />
        </label>
        <button type="button" className={'round od-fixed' + (refineOn ? ' active' : '')} id="refine" aria-label="All filters" onClick={() => p.onOpenFilters('refine')}><Icon name="sliders" /></button>
      </div>
      <div className="filters" aria-label="Quick filters">
        <button className="chip" type="button" id="area" aria-pressed={areaOn} onClick={() => p.onOpenFilters('area')}><Icon name="pin" /><span className="od-truncate">{p.filters.area}</span><span className="arrow" data-icon><Icon name="chevron" /></span></button>
        <button className="chip" type="button" id="budget" aria-pressed={budgetOn} onClick={() => p.onOpenFilters('budget')}><Icon name="wallet" /><span className="od-truncate">{budgetOn ? p.filters.budget : 'Budget'}</span><span className="arrow" data-icon><Icon name="chevron" /></span></button>
        <button className="chip" type="button" id="visited" aria-pressed={visitedOn} onClick={() => p.onFilters({ ...p.filters, status: visitedOn ? init.status : 'Done' })}><Icon name="tick" />Visited</button>
      </div>
      {p.shown.length > 0 ? (
        <>
        <section className={'od-grid' + (editing ? ' editing' : '')} id="places" ref={grid} aria-label={archivedView ? 'Archived places' : 'Saved places'}
          onClick={e => { if (editing && !(e.target as HTMLElement).closest('.archive-badge')) stopEditing(); }}>
          {p.shown.map((place, i) => (
            <article className={'place' + (leaving.includes(place.id) ? ' leaving' : '')} key={place.id} data-id={place.id} style={{ '--i': i % 4 } as CSSProperties}>
              {editing && (
                <button type="button" className="archive-badge" aria-label={'Archive ' + place.name} onClick={e => { e.stopPropagation(); remove(place, p.onArchive); }}>
                  <Icon name="minus" />
                </button>
              )}
              <button type="button" className="od-tile open" aria-label={`View ${place.name}. ${savedText(place)}`} tabIndex={editing ? -1 : undefined}
                onClick={() => { if (!editing) p.onOpen(place); }}>
                <span className="shot">
                  <Photo place={place} />
                  {(place.deal || expiringSoon(place)) && (
                    <span className="badge od-nowrap"><Icon name={place.deal ? 'tag' : 'clock'} />{endsLabel(place)}</span>
                  )}
                  {money(place) && <span className="cost od-nowrap">{money(place)}</span>}
                  <Initials place={place} />
                </span>
                <span className="od-field caption">
                  <span className="title od-truncate">{place.name}</span>
                  <span className="location"><Icon name="pin" /><span className="od-truncate">{place.area}</span></span>
                </span>
              </button>
              {!editing && !archivedView && (
                <button type="button" className={'heart' + (beat === place.id ? ' beat' : '')} aria-pressed={place.liked} aria-label={`Like ${place.name}`}
                  onClick={() => { setBeat(place.liked ? null : place.id); p.onLike(place); }}>
                  <Icon name="heart" />
                </button>
              )}
              {archivedView && (
                <>
                  <button type="button" className="corner-btn restore" aria-label={'Restore ' + place.name} title="Restore" onClick={() => remove(place, p.onRestore)}>
                    <Icon name="restore" />
                  </button>
                  <button type="button" className={'corner-btn forever' + (confirm === place.id ? ' sure' : '')} title="Delete for good"
                    aria-label={confirm === place.id ? 'Tap again to delete ' + place.name + ' for good' : 'Delete ' + place.name}
                    onClick={() => { if (confirm === place.id) { setConfirm(null); remove(place, p.onDeleteForever); } else { setConfirm(place.id); p.onHint('Tap the bin again to delete for good'); } }}>
                    <Icon name="trash" />
                  </button>
                </>
              )}
            </article>
          ))}
        </section>
        </>
      ) : (
        archivedView ? (
          <section className="od-stack" id="empty">
            <h2>Nothing archived</h2>
            <p className="hint">Hold a place in your feed to archive it.</p>
            <button type="button" className="action secondary" id="clear" onClick={() => p.onFilters({ ...p.filters, status: initialFilters().status })}>Back to places</button>
          </section>
        ) : (
          <section className="od-stack" id="empty">
            <h2>No matching places</h2>
            <p className="hint">Try a different search or clear your filters.</p>
            <button type="button" className="action secondary" id="clear" onClick={p.onClear}>Clear all</button>
          </section>
        )
      )}
    </div>
  );
}
