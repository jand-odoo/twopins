import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { Icon, iconSvg } from './Icon';
import { Photo } from './bits';
import { MemoryImage, Ratings } from './MemorySheets';
import { reducedMotion } from '../data/motion';
import { mapStyle } from '../map/style';
import { nearHome } from '../data/location';
import { money, people, type Note, type Person, type Place, type Profile } from '../data/places';
import { moodLabel, since, today } from '../data/moods';
import {
  anniversaryInfo, compactPartner, hkDay, memories, photoUrl, shortDate, smallPhoto, showDate, timeLeft,
  upcomingDates, type CalEvent, type Outing,
} from '../data/days';

export function Face({ person }: { person: Profile }) {
  return person.photo ? <img className="od-media od-media-cover" src={smallPhoto(photoUrl(person.photo))} alt="" /> : <>{person.initial}</>;
}

/** One of us on the mood card: photo with the mood emoji, name, a few words and when. Tap your own to change it. */
function MoodFace({ who, onMood }: { who: Person; onMood?: () => void }) {
  const p = people[who], m = today(p.mood), label = m ? moodLabel(m.emoji) : '';
  const face = (
    <>
      <span className="mood-photo" data-double={Array.from(p.initial).length > 1}><Face person={p} /></span>
      {(m || onMood) && <span className="mood-emoji" data-empty={!m}>{m ? m.emoji : <Icon name="plus" />}</span>}
    </>
  );
  return (
    <div className="mood-who" data-person={who}>
      {onMood
        ? <button type="button" className="mood-face" aria-label={m ? `Your mood: ${label}. Change it` : 'Set your mood'} onClick={onMood}>{face}</button>
        : <span className="mood-face" role="img" aria-label={m ? `${p.name}’s mood: ${label}` : p.name}>{face}</span>}
      <b className="mood-name od-truncate">{onMood ? 'You' : p.name}</b>
      {(m || onMood) && <span className="mood-note od-clamp-2">{m ? m.note || label : 'How are you feeling?'}</span>}
      {m && <span className="mood-ago">{since(m.at)}</span>}
    </div>
  );
}

interface Props {
  places: Place[];
  outings: Outing[];            // where we've been
  events: CalEvent[];
  notes: Note[];
  anniversary: string;
  theme: 'light' | 'dark';
  onSettings: () => void;
  onMood: () => void;
  onPlanDate: () => void;
  onOpenPlace: (p: Place, dateId?: string) => void;
  onJumpDate: (e: CalEvent) => void;
  onEditDate: (e: CalEvent) => void;
  onVisit: (e: CalEvent) => void;
  onAddMemory: () => void;
  onReadMemory: (e: CalEvent) => void;
  onAllMemories: () => void;
  startAt: number;              // scroll position to come back to
  onVisitsMap: () => void;
}

const LATEST = 5; // memories on Us; the rest are behind "See all"
type Mode = 'Both' | 'You' | 'Partner';

// "Us": our next date, favourites, memories, the places we've been, little milestones and notes.
export function UsView(props: Props) {
  const { places, outings, events, anniversary } = props;
  const [mode, setMode] = useState<Mode>('Both');
  const page = useRef<HTMLElement>(null), { startAt } = props;
  useLayoutEffect(() => { if (startAt) page.current!.scrollTop = startAt; }, [startAt]);
  const byId = (id: string | null) => places.find(p => p.id === id);
  const plans = upcomingDates(events);
  const album = memories(events);
  const liked = places.filter(p => !p.archived && !p.spot && (mode === 'Both' ? p.liked && p.partnerLiked : mode === 'You' ? p.liked : p.partnerLiked));
  const recentNotes = [...props.notes].filter(n => byId(n.placeId)).sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '')).slice(0, 4);

  return (
    <section className="od-scroll" id="together" ref={page} aria-label="Us">
      <header className="us-head od-row">
        <div className="od-fill">
          <h1>Us</h1>
          {anniversary && <span className="us-anniversary">{anniversaryInfo(anniversary).elapsed} together</span>}
        </div>
        <button type="button" id="openSettings" className="round" aria-label="Profiles and settings" onClick={props.onSettings}><Icon name="settings" /></button>
      </header>

      <section className="mood-card" aria-label="How we’re feeling">
        <MoodFace who="me" onMood={props.onMood} />
        <b className="mood-heart" aria-hidden="true"><Icon name="heart" /></b>
        <MoodFace who="partner" />
      </section>

      {plans.length > 1 ? (
        <DateDeck>
          {plans.map((e, i) => <DateHero key={e.id} e={e} later={i > 0} place={byId(e.place)} {...props} />)}
        </DateDeck>
      ) : plans.length ? <DateHero e={plans[0]} place={byId(plans[0].place)} {...props} /> : (
        <button className="inspire od-row" type="button" id="chooseDate" onClick={props.onPlanDate}>
          <Icon name="calendar" />
          <span className="od-field od-fill"><b>Plan our next date</b><span>Choose a place together</span></span>
          <Icon name="right" />
        </button>
      )}

      <section className="us-section">
        <div className="section-line">
          <h2>Favourites</h2>
          <div className="fav-tabs" role="group" aria-label="Whose favourites">
            {(['Both', 'You', 'Partner'] as Mode[]).map(k => (
              <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)}>
                <span>{k === 'Both' ? 'Both love' : k === 'Partner' ? compactPartner() : k}</span>
              </button>
            ))}
          </div>
        </div>
        {liked.length ? (
          <div className="od-rail love-rail" key={mode}>
            {liked.map(p => (
              <button key={p.id} type="button" className="love-tile" onClick={() => props.onOpenPlace(p)}>
                <span className="love-shot"><Photo place={p} />{p.liked && p.partnerLiked && <span className="love-emblem" aria-label="Both love"><Icon name="heart" /></span>}</span>
                <span className="love-name od-truncate">{p.name}</span>
                <span className="hint od-truncate">{[p.area, money(p)].filter(Boolean).join(' · ')}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="hint">{mode === 'Both' ? 'Places you both heart will appear here.' : mode === 'You' ? 'Heart a place to keep it here.' : 'No favourites yet.'}</p>
        )}
      </section>

      <section className="us-section scrapbook">
        <div className="section-line">
          <h2>Our memories</h2>
          <button type="button" className="us-text" id="addMemory" onClick={props.onAddMemory}><Icon name="plus" />Add memory</button>
        </div>
        {album.length ? (
          <>
            <Timeline list={album.slice(0, LATEST)} onRead={props.onReadMemory} />
            {album.length > LATEST && (
              <button type="button" className="all-memories od-row" id="allMemories" onClick={props.onAllMemories}>
                <span className="od-fill">See all {album.length} memories</span><Icon name="right" />
              </button>
            )}
          </>
        ) : (
          <div className="no-memories">
            <b>Our first memory</b>
            <p>Mark a date as visited or add a place you’ve been together.</p>
            <button className="us-text" type="button" onClick={props.onAddMemory}>Add a memory</button>
          </div>
        )}
      </section>

      <section className="us-section od-stack">
        <div className="section-line">
          <h2>Our places</h2>
          {outings.length > 0 && <span className="hint">{outings.length} {outings.length === 1 ? 'place' : 'places'}</span>}
        </div>
        {outings.length ? (
          <div className="album-map">
            <button type="button" id="showMap" aria-label={`Explore ${outings.length} visited places on the map`} onClick={props.onVisitsMap}>
              <MiniMap outings={outings} theme={props.theme} />
              <span><Icon name="moreMap" />Open map</span>
            </button>
            <small>OpenFreeMap · OpenMapTiles · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></small>
          </div>
        ) : <p className="hint">The places from our memories show up here.</p>}
      </section>

      <Milestones album={album} byId={byId} />

      <section className="us-section od-stack">
        <h2>Our notes</h2>
        {recentNotes.length ? recentNotes.map((n, i) => (
          <button key={i} type="button" className="message" onClick={() => props.onOpenPlace(byId(n.placeId)!)}>
            <b>{people[n.who].name} · {byId(n.placeId)!.name}</b><span>{n.text}</span>
          </button>
        )) : <p className="hint">Notes you leave on places show up here.</p>}
      </section>
    </section>
  );
}

/** Memories down a line, newest first. */
function Timeline({ list, onRead }: { list: CalEvent[]; onRead: (e: CalEvent) => void }) {
  return (
    <ol className="timeline">
      {list.map(e => {
        const m = e.memory!, [photo, ...more] = m.photos;
        return (
          <li key={e.id}>
            <button type="button" className="moment" data-plain={!photo} id={'memory-' + e.id} onClick={() => onRead(e)}>
              {photo && <span className="moment-shot"><MemoryImage photo={photo} title={e.title} />{more.length > 0 && <span className="shot-more" aria-label={`and ${more.length} more`}>+{more.length}</span>}</span>}
              <span className="moment-caption">
                <span className="moment-date">{showDate(e.start, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                <b className="od-truncate">{e.title}</b>
                <Ratings ratings={m.ratings} />
                {m.note && <span className="moment-note od-clamp-2">{m.note}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Every memory, by month: "See all" on Us. */
export function MemoriesView({ album, onBack, onAdd, onRead }: { album: CalEvent[]; onBack: () => void; onAdd: () => void; onRead: (e: CalEvent) => void }) {
  const months = [...new Set(album.map(e => e.start.slice(0, 7)))];
  return (
    <section className="od-scroll" id="memories" aria-labelledby="memoriesHeading">
      <header className="profile-top">
        <button className="round" type="button" aria-label="Back to Us" onClick={onBack}><Icon name="left" /></button>
        <h1 id="memoriesHeading">Our memories</h1>
        <button className="round" type="button" aria-label="Add memory" onClick={onAdd}><Icon name="plus" /></button>
      </header>
      {months.map(month => (
        <section key={month} aria-labelledby={'month-' + month}>
          <h2 id={'month-' + month}>{showDate(month + '-01', { month: 'long', year: 'numeric' })}</h2>
          <Timeline list={album.filter(e => e.start.startsWith(month))} onRead={onRead} />
        </section>
      ))}
      {!album.length && <p className="hint">Dates you’ve been on show up here.</p>}
    </section>
  );
}

/**
 * Upcoming dates in one card that stays put: swiping sideways (or tapping a dot) melts the photo and words into the next date.
 * The rail scrolls and snaps natively over empty stops while the cards sit stacked in a sticky stage; `paint` tells each
 * card how far it is from the front (--d: 0 front, 1 next, -1 gone). The look is in shell.css.
 */
function DateDeck({ children }: { children: ReactElement[] }) {
  const rail = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const last = children.length - 1;
  const paint = () => {
    const r = rail.current!, far = r.scrollWidth - r.clientWidth;
    const p = far > 0 ? Math.min(1, Math.max(0, r.scrollLeft / far)) * last : 0;
    [...stage.current!.children].forEach((el, i) => {
      let d = Math.min(1, Math.max(-1, i - p));
      if (Math.abs(d) < .01) d = 0; else if (Math.abs(d) > .99) d = Math.sign(d); // a snap can rest a fraction of a pixel off
      const card = el as HTMLElement;
      card.style.setProperty('--d', String(d));
      card.style.setProperty('--away', String(Math.abs(d)));
      card.dataset.at = d === 0 ? 'front' : Math.abs(d) === 1 ? 'off' : d < 0 ? 'leaving' : 'coming';
    });
    setAt(Math.round(p));
  };
  useLayoutEffect(paint, [last]);
  const go = (i: number) => {
    const r = rail.current!;
    r.scrollTo({ left: (r.scrollWidth - r.clientWidth) / last * i, behavior: reducedMotion() ? 'auto' : 'smooth' });
  };
  return (
    <div role="group" aria-label="Our next dates">
      <div className="date-rail" ref={rail} onScroll={paint}>
        <div className="date-track" style={{ '--n': children.length } as CSSProperties}>
          {children.map((card, i) => <span className="date-stop" key={card.key} style={{ '--i': i } as CSSProperties} />)}
          <div className="date-stage" ref={stage}>
            {children.map((card, i) => <div className="date-card" key={card.key} style={{ zIndex: children.length - i }}>{card}</div>)}
          </div>
        </div>
      </div>
      <div className="date-dots">
        {children.map((card, i) => <button key={card.key} type="button" aria-label={`Date ${i + 1} of ${children.length}`} aria-current={i === at} onClick={() => go(i)}><i /></button>)}
      </div>
    </div>
  );
}

function DateHero({ e, later, place, onOpenPlace, onJumpDate, onEditDate, onVisit }: Props & { e: CalEvent; later?: boolean; place?: Place }) {
  const day = showDate(e.start, { weekday: 'short', day: 'numeric', month: 'short' });
  const sub = [place?.area, e.start < e.end ? 'Until ' + shortDate(e.end) : ''].filter(Boolean).join(' · ') || day;
  return (
    <article className="next-outing">
      <button className="outing-cover" type="button" onClick={() => (place ? onOpenPlace(place, e.id) : onJumpDate(e))}>
        {e.photos.length ? <MemoryImage photo={e.photos[0]} title={e.title} /> : place?.picture ? <Photo place={place} /> : <span className="date-art"><Icon name="calendar" /></span>}
        <span className="cover-top"><span className="cover-label"><Icon name="heart" />{later ? 'After that' : 'Our next date'}</span><span className="when-pill">{timeLeft(e)}</span></span>
        <span className="cover-bottom">
          <span className="od-field od-fill">
            <strong className="od-clamp-2">{e.title}</strong>
            <span className="cover-line"><Icon name={place ? 'pin' : 'calendar'} /><span className="od-truncate">{sub}</span></span>
          </span>
          <span className="hero-arrow"><Icon name="right" /></span>
        </span>
      </button>
      <div className="outing-controls">
        <button type="button" aria-label={'Open ' + day + ' in Calendar'} onClick={() => onJumpDate(e)}><Icon name="calendar" />{day}</button>
        {e.start <= hkDay()
          ? <button type="button" onClick={() => onVisit(e)}><Icon name="tick" />Mark as visited</button>
          : <button type="button" onClick={() => onEditDate(e)}><Icon name="pen" />Edit date</button>}
      </div>
    </article>
  );
}

function Milestones({ album, byId }: { album: CalEvent[]; byId: (id: string | null) => Place | undefined }) {
  const history = [...album].reverse();
  const rows: [string, CalEvent][] = [];
  if (history.length) {
    rows.push(['Our first recorded date', history[0]]);
    const seen = new Set<string>();
    const again = history.find(e => { if (!e.place) return false; if (seen.has(e.place)) return true; seen.add(e.place); return false; });
    if (again) rows.push(['First place we went back to', again]);
    const areas = new Set<string>();
    for (const e of history) {
      const area = byId(e.place)?.area;
      if (!area || areas.has(area)) continue;
      areas.add(area);
      if (areas.size === 3) { rows.push(['Three neighbourhoods together', e]); break; }
    }
    const count = [100, 50, 25, 10, 5].find(n => history.length >= n);
    if (count) rows.push([count + ' memories together', history[count - 1]]);
  }
  return (
    <section className="us-section od-stack">
      <div className="section-line"><h2>Little milestones</h2></div>
      {rows.length ? (
        <div className="us-rows">
          {rows.map(([label, e]) => <div key={label} className="milestone"><b>{label}</b>{e.title} · {shortDate(e.start)} {e.start.slice(0, 4)}</div>)}
        </div>
      ) : <p className="hint">Your first recorded date will start this list.</p>}
    </section>
  );
}

/** A small, still map of our places: a heart on each. */
function MiniMap({ outings, theme }: { outings: Outing[]; theme: 'light' | 'dark' }) {
  const box = useRef<HTMLDivElement>(null);
  const key = outings.map(({ place: p }) => [p.id, p.lat, p.lng]).join();
  // Drawn again only when the set of places or the theme changes, not on every refresh.
  const draw = useEffectEvent((maplibregl: typeof import('../map/loadMap').default, container: HTMLElement) => {
    // The country we were in last; the others don't zoom it out.
    const all = outings.map(o => o.place), country = outings[0].place.country, shown = country ? all.filter(p => p.country === country) : nearHome(all, null);
    const lngs = shown.map(p => p.lng!), lats = shown.map(p => p.lat!);
    const map = new maplibregl.Map({
      container, style: mapStyle(theme), interactive: false, attributionControl: false,
      bounds: [[Math.min(...lngs) - 0.004, Math.min(...lats) - 0.004], [Math.max(...lngs) + 0.004, Math.max(...lats) + 0.004]],
      fitBoundsOptions: { padding: { top: 22, bottom: 46, left: 30, right: 30 }, maxZoom: 15 },
    });
    for (const { place: p } of outings) {
      const el = document.createElement('div');
      el.className = 'visit-heart';
      el.innerHTML = iconSvg('heart');
      new maplibregl.Marker({ element: el }).setLngLat([p.lng!, p.lat!]).addTo(map);
    }
    return map;
  });
  useEffect(() => {
    let map: import('maplibre-gl').Map | null = null, cancelled = false;
    import('../map/loadMap').then(({ default: maplibregl }) => {
      if (!cancelled && box.current) map = draw(maplibregl, box.current);
    });
    return () => { cancelled = true; map?.remove(); };
  }, [key, theme]);
  return <div id="albumCanvas" ref={box} aria-hidden="true" />;
}
