import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Icon } from './Icon';
import { Photo } from './bits';
import { MemoryImage, Stars } from './MemorySheets';
import { mapStyle } from '../map/style';
import { nearHome } from '../data/location';
import { money, people, type Note, type Person, type Place, type Profile } from '../data/places';
import { moodLabel, since, today } from '../data/moods';
import {
  anniversaryInfo, compactPartner, dayText, hkDay, isOuting, memories, orderEvents, photoUrl, shortDate, smallPhoto, showDate, timeLeft,
  upcomingDates, type CalEvent,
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
  onVisitsMap: () => void;
}

type Mode = 'Both' | 'You' | 'Partner';

// "Us": our next date, favourites, memories, the places we've been, little milestones and notes.
export function UsView(props: Props) {
  const { places, events, anniversary } = props;
  const [mode, setMode] = useState<Mode>('Both');
  const byId = (id: string | null) => places.find(p => p.id === id);
  const today = hkDay();
  const plans = upcomingDates(events), next = plans[0];
  const more = events.filter(e => isOuting(e) && !e.memory && e !== next).sort((a, b) => orderEvents(b, a));
  const album = memories(events);
  const liked = places.filter(p => !p.archived && (mode === 'Both' ? p.liked && p.partnerLiked : mode === 'You' ? p.liked : p.partnerLiked));
  const visited = [...new Set(album.map(e => byId(e.place)).filter((p): p is Place => !!p && p.lat != null))];
  const recentNotes = [...props.notes].filter(n => byId(n.placeId)).sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '')).slice(0, 4);

  return (
    <section className="od-scroll" id="together" aria-label="Us">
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

      {next ? <DateHero e={next} place={byId(next.place)} {...props} /> : (
        <button className="inspire od-row" type="button" id="chooseDate" onClick={props.onPlanDate}>
          <Icon name="calendar" />
          <span className="od-field od-fill"><b>Plan our next date</b><span>Choose a place together</span></span>
          <Icon name="right" />
        </button>
      )}

      {more.length > 0 && (
        <details className="other-outings">
          <summary>More dates ({more.length})</summary>
          {more.map(e => (
            <div className="od-row" key={e.id}>
              <button type="button" className="od-fill" onClick={() => props.onJumpDate(e)}>
                <span className="od-field"><b className="od-truncate">{e.title}</b><span className="hint">{dayText(e.start)}</span></span>
              </button>
              {e.start <= today && <button type="button" onClick={() => props.onVisit(e)}>Mark as visited</button>}
            </div>
          ))}
        </details>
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
          <ol className="timeline">
            {album.map(e => {
              const m = e.memory!;
              return (
                <li key={e.id}>
                  <button type="button" className="moment" id={'memory-' + e.id} onClick={() => props.onReadMemory(e)}>
                    <span className="moment-shot"><MemoryImage photo={m.photo} place={byId(e.place)} title={e.title} /></span>
                    <span className="moment-caption">
                      <span className="moment-date">{showDate(e.start, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                      <b className="od-truncate">{e.title}</b>
                      {m.rating > 0 && <Stars n={m.rating} />}
                      {m.note && <span className="moment-note od-clamp-2">{m.note}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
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
          <h2>Our Hong Kong</h2>
          {visited.length > 0 && <span className="hint">{visited.length} {visited.length === 1 ? 'place' : 'places'}</span>}
        </div>
        {visited.length ? (
          <div className="album-map">
            <button type="button" id="showMap" aria-label={`Explore ${visited.length} visited places on the map`} onClick={props.onVisitsMap}>
              <MiniMap places={visited} theme={props.theme} />
              <span><Icon name="moreMap" />Open map</span>
            </button>
            <small>OpenFreeMap · OpenMapTiles · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></small>
          </div>
        ) : <p className="hint">Visited places with a saved pin will appear on your map.</p>}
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

function DateHero({ e, place, onOpenPlace, onJumpDate, onEditDate, onVisit }: Props & { e: CalEvent; place?: Place }) {
  const day = showDate(e.start, { weekday: 'short', day: 'numeric', month: 'short' });
  const sub = [place?.area, e.start < e.end ? 'Until ' + shortDate(e.end) : ''].filter(Boolean).join(' · ') || day;
  return (
    <article className="next-outing">
      <button className="outing-cover" type="button" onClick={() => (place ? onOpenPlace(place, e.id) : onJumpDate(e))}>
        {place?.image ? <Photo place={place} /> : <span className="date-art"><Icon name="calendar" /></span>}
        <span className="cover-top"><span className="cover-label"><Icon name="heart" />Our next date</span><span className="when-pill">{timeLeft(e)}</span></span>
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

/** A small, still map of the places we've been, with heart pins. */
function MiniMap({ places, theme }: { places: Place[]; theme: 'light' | 'dark' }) {
  const box = useRef<HTMLDivElement>(null);
  const key = places.map(p => p.id).join(',');
  // Drawn again only when the set of places or the theme changes, not on every refresh.
  const draw = useEffectEvent((maplibregl: typeof import('../map/loadMap').default, container: HTMLElement) => {
    const shown = nearHome(places, null); // our Hong Kong visits; trips abroad don't zoom it out
    const lngs = shown.map(p => p.lng!), lats = shown.map(p => p.lat!);
    const map = new maplibregl.Map({
      container, style: mapStyle(theme), interactive: false, attributionControl: false,
      bounds: [[Math.min(...lngs) - 0.004, Math.min(...lats) - 0.004], [Math.max(...lngs) + 0.004, Math.max(...lats) + 0.004]],
      fitBoundsOptions: { padding: 34, maxZoom: 15 },
    });
    for (const p of places) {
      const el = document.createElement('div');
      el.className = 'visit-heart';
      el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21S2 14.9 2 8.3C2 3 8.5 1 12 6.3 15.5 1 22 3 22 8.3 22 14.9 12 21 12 21Z"/></svg>';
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
