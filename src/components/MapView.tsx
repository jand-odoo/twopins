import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState, type CSSProperties } from 'react';
import type { Map as MapLibre } from 'maplibre-gl';
import { Icon } from './Icon';
import { Initials, Photo, PlaceRow, savedText } from './bits';
import { mapStyle } from '../map/style';
import { money, people, statusNames, statusOf, type Note, type Place, type Status } from '../data/places';
import { dayText, hkDay, memories, nextLinked, shortDate, type CalEvent } from '../data/days';
import { distanceText, inHongKong, metresBetween, type Here } from '../data/location';

/** Map of places we've been to (opened from Us · Our Hong Kong). */
export interface VisitsMode { subtitle: (p: Place) => string; onPick: (p: Place) => void; onExit: () => void }

interface Props {
  visible: boolean;
  overview: boolean; // the Map tab is the current tab (not just showing a place)
  places: Place[]; // places matching the current filters
  selected: Place | null;
  backLabel: string;
  theme: 'light' | 'dark';
  notes: Note[];
  onOpen: (p: Place) => void;
  onClosePlace: () => void;
  onBack: () => void;
  onFilters: () => void;
  onClearFilters: () => void;
  onLike: (p: Place) => void;
  onStatus: (p: Place, status: Status) => void;
  onNote: (p: Place, text: string) => void;
  onToast: (msg: string) => void;
  events: CalEvent[];
  activeDate: string | null;          // the date we came from (Calendar/Us), if any
  visits: VisitsMode | null;
  onPlan: (p: Place, existing: CalEvent | null) => void;
  onVisit: (e: CalEvent) => void;
  onReadMemory: (e: CalEvent) => void;
  onDelete: (p: Place) => Promise<void>;
  onEdit: (p: Place) => void;
  onDeleteNote: (n: Note) => void;
  here: Here | null;
  locating: boolean;
  onLocate: () => Promise<Here | null>;
}

const MIN_ZOOM = 9.4, MAX_ZOOM = 17.3;
const cap = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const untilText = (iso: string) => {
  const days = Math.round((Date.parse(iso + 'T23:59:59+08:00') - Date.now()) / 86_400_000);
  const date = new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return days < 0 ? date + ' · ended' : days === 0 ? date + ' · ends today' : `${date} · ${days} day${days === 1 ? '' : 's'} left`;
};
const mapped = (list: Place[]) => list.filter(p => p.lat != null && p.lng != null);

export function MapView(props: Props) {
  const { visible, places, selected, theme } = props;
  const stageRef = useRef<HTMLDivElement>(null);
  const terrainRef = useRef<HTMLDivElement>(null);
  const atlasRef = useRef<HTMLElement>(null);
  const gripRef = useRef<HTMLDivElement>(null);
  const infoRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const savedView = useRef<{ center: [number, number]; zoom: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const [zoom, setZoom] = useState(10);
  const [tray, setTrayState] = useState(1);
  const [trayPx, setTrayPx] = useState(340);
  const [note, setNote] = useState('');
  const [askDelete, setAskDelete] = useState<string | null>(null); // id of the place awaiting confirmation
  const [deleting, setDeleting] = useState(false);
  const [noteToDelete, setNoteToDelete] = useState<number | null>(null);
  const drag = useRef<{ start: number; h: number } | null>(null);

  // Create the map the first time the atlas becomes visible.
  useEffect(() => {
    if (!visible || mapRef.current || !terrainRef.current) return;
    let cancelled = false;
    import('../map/loadMap').then(({ default: maplibregl }) => {
      if (cancelled || !terrainRef.current) return;
      const map = new maplibregl.Map({
        container: terrainRef.current,
        style: mapStyle(theme),
        center: [114.06, 22.283], zoom: 9.7,
        minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM,
        maxBounds: [[113.5, 21.9], [114.7, 22.7]],
        attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false,
      });
      map.touchZoomRotate.disableRotation();
      map.keyboard.disableRotation();
      map.on('move', () => { tick(); setZoom(map.getZoom()); });
      map.once('load', () => setReady(true));
      mapRef.current = map;
      if (import.meta.env.DEV || location.search.includes('debug')) (window as unknown as { __map: MapLibre }).__map = map;
      tick();
    });
    return () => { cancelled = true; };
  }, [visible, theme]);

  // Theme switch restyles the map.
  const styled = useRef(theme);
  useEffect(() => {
    if (!mapRef.current || styled.current === theme) return;
    styled.current = theme;
    mapRef.current.setStyle(mapStyle(theme));
  }, [theme]);

  // Keep the canvas sized to its stage (tab switches, tray drags).
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const ro = new ResizeObserver(() => { mapRef.current?.resize(); tick(); });
    ro.observe(stage);
    return () => ro.disconnect();
  }, []);

  const fitTo = useCallback((points: Place[], animate = true) => {
    const map = mapRef.current;
    if (!map) return;
    const list = mapped(points.length ? points : places);
    if (!list.length) return;
    const duration = animate ? 450 : 0;
    if (list.length === 1) {
      map.easeTo({ center: [list[0].lng!, list[0].lat!], zoom: list[0].zoom ?? 15, duration });
      return;
    }
    const lngs = list.map(p => p.lng!), lats = list.map(p => p.lat!);
    map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]],
      { padding: { top: 80, bottom: 80, left: 58, right: 58 }, maxZoom: 16.7, duration });
  }, [places]);

  // Overview: fit the matching places whenever the map opens or filters change.
  const placeKey = places.map(p => p.id).join(',');
  useEffect(() => {
    if (visible && !selected && mapRef.current) {
      if (savedView.current) {
        mapRef.current.jumpTo(savedView.current);
        savedView.current = null;
      } else fitTo(places, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, placeKey, ready, !!selected]);

  // Focus on a selected place; remember the overview camera to return to.
  useEffect(() => {
    const map = mapRef.current;
    if (!selected || !map) return;
    if (!savedView.current && props.overview) {
      const c = map.getCenter();
      savedView.current = { center: [c.lng, c.lat], zoom: map.getZoom() };
    }
    setTray(1);
    infoRef.current?.scrollTo(0, 0);
    if (selected.lat != null) requestAnimationFrame(() => fitTo([selected]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, ready]);

  // Tray stops, as in the prototype: peek, half, nearly full.
  function stops() {
    const full = atlasRef.current?.clientHeight ?? 800;
    const safe = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--phone-safe-bottom')) || 20;
    const tiny = (gripRef.current?.offsetHeight ?? 120) + Math.max(20, safe);
    const large = Math.max(tiny, full - Math.min(158, full * 0.25));
    return [tiny, Math.min(large - 20, Math.max(tiny + 92, Math.min(360, full * 0.49))), large];
  }
  function setTray(n: number) { setTrayState(n); setTrayPx(stops()[n]); if (n !== 2) infoRef.current?.scrollTo(0, 0); }
  useLayoutEffect(() => {
    if (!selected || !atlasRef.current) return;
    const ro = new ResizeObserver(() => { if (!drag.current) setTrayPx(stops()[tray]); });
    ro.observe(atlasRef.current);
    return () => ro.disconnect();
  });

  // Pins: grouped by screen distance, like the prototype.
  const map = mapRef.current;
  type Group = { x: number; y: number; members: Place[] };
  const groups: Group[] = [];
  if (map && ready) {
    const shown = selected ? mapped([selected]) : mapped(places);
    const near = map.getZoom() >= 16 ? 48 : 76;
    for (const p of shown) {
      const pt = map.project([p.lng!, p.lat!]);
      const g = groups.find(g => Math.abs(g.x - pt.x) < near && Math.abs(g.y - pt.y) < 46);
      if (g && map.getZoom() < MAX_ZOOM) {
        const n = g.members.length;
        g.x = (g.x * n + pt.x) / (n + 1); g.y = (g.y * n + pt.y) / (n + 1); g.members.push(p);
      } else groups.push({ x: pt.x, y: pt.y, members: [p] });
    }
  }
  const meDot = map && ready && props.here && inHongKong(props.here) ? map.project([props.here.lng, props.here.lat]) : null;
  const away = (p: Place) => (props.here && p.lat != null ? metresBetween(props.here, { lat: p.lat, lng: p.lng! }) : null);
  // With our position known, the list under the map runs nearest first.
  const deck = props.here ? [...mapped(places)].sort((a, b) => away(a)! - away(b)!) : mapped(places);

  /** Find me: fly to show us and the nearest few places. */
  async function findMe() {
    const h = await props.onLocate();
    if (!h || !map) return;
    if (!inHongKong(h)) return props.onToast('You’re outside Hong Kong, so there’s nothing nearby to show.');
    // Show us with the places within ~2.5 km; if none are that close, just the nearest one.
    const sorted = [...mapped(places)].map(p => ({ p, m: metresBetween(h, { lat: p.lat!, lng: p.lng! }) })).sort((a, b) => a.m - b.m);
    const close = sorted.filter(x => x.m <= 2500).slice(0, 5);
    const nearest = (close.length ? close : sorted.slice(0, 1)).map(x => x.p);
    if (!nearest.length) return map.easeTo({ center: [h.lng, h.lat], zoom: 15, duration: 450 });
    const lngs = [h.lng, ...nearest.map(p => p.lng!)], lats = [h.lat, ...nearest.map(p => p.lat!)];
    map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: { top: 90, bottom: 90, left: 60, right: 60 }, maxZoom: 16, duration: 600 });
  }

  function openGroup(g: Group) {
    if (g.members.length === 1) return props.visits ? props.visits.onPick(g.members[0]) : props.onOpen(g.members[0]);
    const before = map!.getZoom();
    fitTo(g.members, false);
    map!.easeTo({ zoom: cap(Math.max(before + 1, map!.getZoom()), MIN_ZOOM, MAX_ZOOM), duration: 350 });
  }

  const focused = !!selected;
  const unmapped = selected && selected.lat == null;
  const both = selected && selected.liked && selected.partnerLiked;
  const placeNotes = selected ? props.notes.filter(n => n.placeId === selected.id) : [];
  // The date this place is planned for (the one we came from, else the next one), and our latest memory there.
  const planned = selected ? props.events.find(e => e.id === props.activeDate && e.place === selected.id && !e.memory) ?? nextLinked(props.events, selected.id) ?? null : null;
  const lastVisit = selected ? memories(props.events).find(e => e.place === selected.id) : undefined;
  const visits = props.visits;

  function post() {
    if (!selected) return;
    const text = note.trim();
    if (!text) return;
    props.onNote(selected, text);
    setNote('');
    setTray(2);
    requestAnimationFrame(() => infoRef.current?.scrollTo(0, infoRef.current.scrollHeight));
  }

  return (
    <section id="atlas" ref={atlasRef} aria-label="Hong Kong map" hidden={!visible}
      className={[focused && 'focused', unmapped && 'no-location'].filter(Boolean).join(' ')}
      style={{ '--tray': trayPx + 'px' } as CSSProperties}>
      <div id="mapStage" ref={stageRef}>
        <div id="terrain" ref={terrainRef} aria-label="Hong Kong street map" />
        <div id="pins">
          {meDot && (
            <div className="me-dot" aria-label="You are here" role="img" style={{ transform: `translate(${meDot.x}px,${meDot.y}px) translate(-50%,-50%)` }}><span /></div>
          )}
          {groups.map(g => {
            const p = g.members[0], many = g.members.length > 1;
            const style = { transform: `translate(${g.x}px,${g.y}px) translate(-50%,${selected ? '-100%' : '-50%'})` };
            if (selected) return <div key={p.id} className="map-marker selected-pin" aria-hidden="true" style={style}><span><Icon name="pin" /></span></div>;
            return (
              <button key={g.members.map(m => m.id).join('-')} type="button" className={'map-marker ' + (many ? 'cluster' : 'single') + (visits && !many ? ' visited' : '')} style={style}
                aria-label={many ? `Zoom into ${g.members.length} places` : p.name} onClick={() => openGroup(g)}>
                <span>{many ? g.members.length : visits ? <Icon name="heart" /> : money(p) || <Icon name="pin" />}</span>
              </button>
            );
          })}
        </div>
        <div className="map-tools">
          <button className="round" id="mapBack" type="button" aria-label={selected ? 'Back to ' + props.backLabel : visits ? 'Back to Us' : 'Back to Places'}
            onClick={() => (selected ? props.onClosePlace() : visits ? visits.onExit() : props.onBack())}><Icon name="back" /></button>
          {selected ? (
            <button className="area-focus" id="centerMap" type="button" aria-label={'Recenter on ' + selected.name} onClick={() => fitTo([selected])}>
              <Icon name="focus" /><span className="od-truncate">{selected.area}</span>
            </button>
          ) : (
            <button className="area-focus" id="centerMap" type="button" aria-label={visits ? 'Recenter on all visits' : 'Fit all matching places'} onClick={() => fitTo(places)}>
              {visits ? <><Icon name="heart" /><span className="od-truncate">Our Hong Kong</span></>
                : <><Icon name="focus" /><span>{mapped(places).length} {mapped(places).length === 1 ? 'place' : 'places'}</span></>}
            </button>
          )}
          {selected ? (
            <button className="round" id="mapExtra" type="button" aria-label={tray === 0 ? 'Show details' : 'Collapse details'} onClick={() => setTray(tray === 0 ? 1 : 0)}>
              <Icon name={tray === 0 ? 'lessMap' : 'moreMap'} />
            </button>
          ) : visits ? (
            <button className="round" id="mapExtra" type="button" aria-label="Show all saved places" onClick={props.onBack}><Icon name="map" /></button>
          ) : (
            <button className="round" id="mapExtra" type="button" aria-label="Filter places" onClick={props.onFilters}><Icon name="sliders" /></button>
          )}
        </div>
        <div className="magnify">
          {!selected && (
            <button type="button" id="findMe" aria-label="Show where I am and the nearest places" aria-pressed={!!props.here} disabled={props.locating} onClick={findMe}>
              <Icon name="locate" />
            </button>
          )}
          <button type="button" aria-label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={() => map?.zoomIn()}><Icon name="plus" /></button>
          <button type="button" aria-label="Zoom out" disabled={zoom <= MIN_ZOOM} onClick={() => map?.zoomOut()}><Icon name="minus" /></button>
        </div>
        <div className="credits"><a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></div>
        {unmapped && <div id="unmapped"><Icon name="pin" /><strong>{selected.area}</strong><span>No exact pin saved</span></div>}
      </div>

      {!selected && (
        <div id="mapDeck" aria-label="Places on this map">
          {mapped(places).length ? (
            <div className="od-rail nearby" key={props.here ? 'nearest' : 'all'}>
              {deck.map(p => visits
                ? <PlaceRow key={p.id} place={p} subtitle={visits.subtitle(p)} onOpen={() => visits.onPick(p)} />
                : <PlaceRow key={p.id} place={p} subtitle={[away(p) != null && inHongKong(props.here!) ? distanceText(away(p)!) : '', p.area, money(p)].filter(Boolean).join(' · ')} onOpen={() => props.onOpen(p)} />)}
            </div>
          ) : (
            <div className="map-empty"><b>{places.length ? 'No pins for these places' : 'No matching places'}</b><button className="choose" type="button" onClick={props.onClearFilters}>Clear filters</button></div>
          )}
        </div>
      )}

      {selected && (
        <section id="detail" aria-label="Place details">
          <div id="grip" ref={gripRef}
            onPointerDown={e => {
              if ((e.target as HTMLElement).closest('#detailHeart') || e.button !== 0) return;
              drag.current = { start: e.clientY, h: trayPx };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={e => {
              if (!drag.current) return;
              const s = stops();
              setTrayPx(cap(drag.current.h + (drag.current.start - e.clientY), s[0], s[2]));
            }}
            onPointerUp={e => {
              if (!drag.current) return;
              const dy = drag.current.start - e.clientY, s = stops();
              const dist = s.map(v => Math.abs(v - drag.current!.h - dy));
              const nearest = dist.indexOf(Math.min(...dist));
              drag.current = null;
              if (Math.abs(dy) < 5) setTray(tray === 2 ? 1 : tray + 1);
              else setTray(nearest === tray && Math.abs(dy) > 30 ? cap(tray + Math.sign(dy), 0, 2) : nearest);
            }}
            onPointerCancel={() => { drag.current = null; setTray(tray); }}>
            <button id="handle" type="button" aria-label={tray === 2 ? 'Collapse details' : 'Expand place details'}
              onClick={e => { if (e.detail === 0) setTray(tray === 2 ? 1 : tray + 1); }}><span /></button>
            <div className="od-row summary">
              <div className="mini"><Photo place={selected} /></div>
              <div className="od-field od-fill"><h2 className="od-clamp-2">{selected.name}</h2><span className="od-truncate hint">{selected.area} · {selected.label || selected.kind}</span></div>
              <button className="round od-fixed" id="detailHeart" type="button" aria-label="Like this place" aria-pressed={selected.liked} onClick={() => like(selected)}><Icon name="heart" /></button>
            </div>
          </div>
          <div className="od-scroll" id="info" ref={infoRef} inert={tray === 0} style={{ visibility: tray === 0 && !drag.current ? 'hidden' : 'visible' }}>
            <div className="od-row meta-line">
              <strong>{money(selected) || 'Price varies'}</strong>
              {selected.deal && <b className="offer">{selected.deal}</b>}
              <span className="od-fill" />
              <button type="button" id="interest" className={both ? 'mutual' : ''} aria-pressed={selected.liked} aria-label="Toggle like" onClick={() => like(selected)}>
                <Icon name={both ? 'us' : 'heart'} />
                {both ? 'Both love it' : selected.liked ? 'You like this' : selected.partnerLiked ? people.partner.name + ' likes this' : 'Like this place'}
              </button>
            </div>
            <p className="description">{selected.detail}</p>
            <div className="od-row place-actions">
              <a className="action secondary od-fill" target="_blank" rel="noopener"
                href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(selected.lat != null ? `${selected.lat},${selected.lng}` : `${selected.name}, ${selected.area}, Hong Kong`)}>
                <Icon name="route" />Google Maps
              </a>
              <button type="button" id="planIt" className="action primary od-fill" onClick={() => props.onPlan(selected, planned)}><Icon name="calendar" />{planned ? 'Edit date' : 'Plan a date'}</button>
            </div>
            <div className="extras od-stack">
              {planned && <p className="date-stamp"><Icon name="calendar" />{dayText(planned.start) + (planned.from ? ' · ' + planned.from : '')}</p>}
              {planned && planned.start <= hkDay() && (
                <button type="button" className="visit-line" id="visitPlace" onClick={() => props.onVisit(planned)}><Icon name="tick" />Mark as visited</button>
              )}
              {lastVisit && (
                <button type="button" className="visit-line" id="lastMemory" onClick={() => props.onReadMemory(lastVisit)}><Icon name="heart" />View memory · {shortDate(lastVisit.start)}</button>
              )}
              <fieldset className="group">
                <legend>{statusOf(selected) === 'expired' ? 'Status · offer ended' : 'Status'}</legend>
                <div className="od-cluster">
                  {(['idea', 'shortlisted', 'planned', 'done'] as Status[]).map(s => (
                    <button key={s} type="button" className="choose" aria-pressed={statusOf(selected) === s}
                      onClick={() => { if (statusOf(selected) !== s) props.onStatus(selected, s); }}>{statusNames[s]}</button>
                  ))}
                </div>
              </fieldset>
              <div className="od-row saved-by"><Initials place={selected} /><span>{savedText(selected)}</span></div>
              <h3>Location</h3>
              <p>{selected.address || selected.area}{selected.approx ? ' · Approximate pin' : ''}{away(selected) != null && inHongKong(props.here!) ? ' · ' + distanceText(away(selected)!) + ' from you' : ''}</p>
              {(selected.priceNote || selected.validUntil) && (
                <div className={'note' + (selected.deal ? ' dealnote' : '')}>
                  {selected.validUntil && <><strong>{selected.deal ? 'Offer' : 'Available'} until {untilText(selected.validUntil)}</strong><br /></>}
                  {selected.priceNote}
                </div>
              )}
              {selected.hours && <><h3>Hours</h3><p>{selected.hours}</p></>}
              {selected.booking && <><h3>Booking</h3><p>{selected.booking}</p></>}
              {selected.notes && <><h3>Good to know</h3><p>{selected.notes}</p></>}
              <h3>Our notes</h3>
              <div className="od-stack thread">
                {placeNotes.length ? placeNotes.map((n, i) => (
                  <p key={n.id ?? 'new' + i} className={n.who === 'me' && n.id ? 'mine' : undefined}>
                    <b>{people[n.who].name}</b>{n.text}
                    {n.who === 'me' && n.id != null && (noteToDelete === n.id
                      ? <button type="button" className="note-delete confirm" onClick={() => { setNoteToDelete(null); props.onDeleteNote(n); }}>Delete</button>
                      : <button type="button" className="note-delete" aria-label="Delete this note" onClick={() => setNoteToDelete(n.id!)}><Icon name="close" /></button>)}
                  </p>
                )) : <p className="hint">No notes yet.</p>}
              </div>
              <label className="write-note od-row">
                <input className="od-fill" maxLength={350} aria-label="Add a note" placeholder="Add a note…" value={note}
                  onChange={e => setNote(e.target.value)}
                  onFocus={() => { if (tray !== 2) setTray(2); }}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); post(); } }} />
                <button type="button" id="post" className="primary round" aria-label="Save note" onClick={post}><Icon name="send" /></button>
              </label>
              {askDelete !== selected.id ? (
                <div className="od-row place-manage">
                  <button type="button" className="us-text" id="editPlace" onClick={() => props.onEdit(selected)}><Icon name="pen" />Edit details</button>
                  <span className="od-fill" />
                  <button type="button" className="remove-date" id="deletePlace" onClick={() => setAskDelete(selected.id)}>Delete place</button>
                </div>
              ) : (
                <div className="od-stack delete-check">
                  <p className="hint">Delete {selected.name} for both of you? Its hearts and notes go too. Dates and memories stay in Calendar and Us.</p>
                  <div className="od-row">
                    <button type="button" className="action secondary od-fill" onClick={() => setAskDelete(null)}>Keep</button>
                    <button type="button" className="action remove-confirm od-fill" disabled={deleting}
                      onClick={async () => { setDeleting(true); try { await props.onDelete(selected); setAskDelete(null); } finally { setDeleting(false); } }}>Delete</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}
    </section>
  );

  function like(p: Place) {
    props.onLike(p);
    if (!p.liked && p.partnerLiked) props.onToast('You both love this place');
  }
}
