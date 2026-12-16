import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { dragSheet, nearest, project } from '../data/motion';
import type { Map as MapLibre } from 'maplibre-gl';
import { Icon } from './Icon';
import { Initials, Photo, PlaceRow, savedText } from './bits';
import { mapStyle } from '../map/style';
import { activeFilters, money, people, statusNames, statusOf, type Filters, type Note, type Place, type Status } from '../data/places';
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
  filters: Filters;
  onSetFilters: (f: Filters) => void;
  onClearFilters: () => void;
  onViewPhoto: (p: Place) => void;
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
  warm: boolean;                      // create the map early, before it's first shown
}

const MIN_ZOOM = 9.4, MAX_ZOOM = 17.3;
const cap = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const untilText = (iso: string) => {
  const days = Math.round((Date.parse(iso + 'T23:59:59+08:00') - Date.now()) / 86_400_000);
  const date = new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return days < 0 ? date + ' · ended' : days === 0 ? date + ' · ends today' : `${date} · ${days} day${days === 1 ? '' : 's'} left`;
};
const mapped = (list: Place[]) => list.filter(p => p.lat != null && p.lng != null);
type Group = { x: number; y: number; members: Place[]; key: string };
const pinTransform = (g: Group, selected: boolean) => `translate3d(${g.x}px,${g.y}px,0) translate(-50%,${selected ? '-100%' : '-50%'})`;
const TRAY_MS = 420, TRAY_EASE = 'cubic-bezier(.2,.9,.22,1)';

const steps: Status[] = ['idea', 'shortlisted', 'planned', 'done'];

export function MapView(props: Props) {
  const { visible, places, selected, theme } = props;
  const stageRef = useRef<HTMLDivElement>(null);
  const terrainRef = useRef<HTMLDivElement>(null);
  const atlasRef = useRef<HTMLElement>(null);
  const gripRef = useRef<HTMLDivElement>(null);
  const infoRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLElement>(null);
  const deckRef = useRef<HTMLDivElement>(null);
  const meRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const savedView = useRef<{ center: [number, number]; zoom: number } | null>(null);
  const [ready, setReady] = useState(false);
  const readyRef = useRef(false);
  const [atMin, setAtMin] = useState(false);
  const [atMax, setAtMax] = useState(false);
  const [tray, setTrayState] = useState(1);
  const [trayMax, setTrayMax] = useState(600);
  const [deckH, setDeckH] = useState(0);       // camera's bottom padding in the overview (deck height, capped)
  const [deckMax, setDeckMax] = useState(600);
  const [deckStop, setDeckStop] = useState(0);
  const deckStopRef = useRef(0);
  const deckPx = useRef(0);
  const deckGripRef = useRef<HTMLDivElement>(null);
  const deckListRef = useRef<HTMLDivElement>(null);
  const [note, setNote] = useState('');
  const [askDelete, setAskDelete] = useState<string | null>(null); // id of the place awaiting confirmation
  const [deleting, setDeleting] = useState(false);
  const [noteToDelete, setNoteToDelete] = useState<number | null>(null);
  const [credits, setCredits] = useState(false);
  const [groups, setGroups] = useState<Group[]>([]);
  const trayRef = useRef(1);          // current stop, for the gesture handlers
  const pxRef = useRef(0);            // tray height on screen right now
  const pinEls = useRef(new Map<string, HTMLElement>());
  const groupKey = useRef('');
  const chips = !selected && !props.visits; // quick filter chips under the top bar
  const live = useRef({ places, selected, here: props.here, visible, chips });
  live.current = { places, selected, here: props.here, visible, chips };

  // Create the map when the atlas first shows, or a moment after the app loads so the
  // first place opens instantly. The atlas is only made invisible when away, so it keeps its size.
  useEffect(() => {
    if (!(visible || props.warm) || mapRef.current || !terrainRef.current) return;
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
        fadeDuration: 150,
      });
      map.touchZoomRotate.disableRotation();
      map.keyboard.disableRotation();
      map.on('move', () => layout());
      map.on('zoom', () => { const z = map.getZoom(); setAtMin(z <= MIN_ZOOM + 0.01); setAtMax(z >= MAX_ZOOM - 0.01); });
      map.once('load', () => { readyRef.current = true; setReady(true); });
      mapRef.current = map;
      if (import.meta.env.DEV || location.search.includes('debug')) (window as unknown as { __map: MapLibre }).__map = map;
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, props.warm, theme]);

  // Theme switch restyles the map.
  const styled = useRef(theme);
  useEffect(() => {
    if (!mapRef.current || styled.current === theme) return;
    styled.current = theme;
    mapRef.current.setStyle(mapStyle(theme));
  }, [theme]);

  // The map fills the whole atlas and never changes size when panels move (that made it flicker);
  // it only resizes with the window.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const ro = new ResizeObserver(() => { mapRef.current?.resize(); layout(); });
    ro.observe(stage);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Pins follow the map in the same frame as the map itself: positions are written straight to the
   *  elements; React only re-renders when the grouping changes. */
  function layout() {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const { places, selected, here } = live.current;
    const next: Group[] = [];
    const list = selected ? mapped([selected]) : mapped(places);
    const near = map.getZoom() >= 16 ? 48 : 76;
    for (const p of list) {
      const pt = map.project([p.lng!, p.lat!]);
      const g = next.find(g => Math.abs(g.x - pt.x) < near && Math.abs(g.y - pt.y) < 46);
      if (g && !selected && map.getZoom() < MAX_ZOOM) {
        const n = g.members.length;
        g.x = (g.x * n + pt.x) / (n + 1); g.y = (g.y * n + pt.y) / (n + 1); g.members.push(p);
      } else next.push({ x: pt.x, y: pt.y, members: [p], key: '' });
    }
    for (const g of next) g.key = (selected ? 'sel:' : '') + g.members.map(m => m.id).join('-');
    const key = next.map(g => g.key).join('|');
    if (key !== groupKey.current) { groupKey.current = key; setGroups(next); }
    else for (const g of next) { const el = pinEls.current.get(g.key); if (el) el.style.transform = pinTransform(g, !!selected); }
    const me = meRef.current;
    if (me && here) { const pt = map.project([here.lng, here.lat]); me.style.transform = `translate(${pt.x}px,${pt.y}px) translate(-50%,-50%)`; }
  }
  useLayoutEffect(() => { layout(); });

  // --- the bottom panels sit over the map; the camera's padding keeps things centred in the visible part.
  const pad = (bottom: number) => ({ top: live.current.chips ? 104 : 60, bottom, left: 0, right: 0 });
  const fitTo = useCallback((points: Place[], animate = true) => {
    const map = mapRef.current;
    if (!map) return;
    const list = mapped(points.length ? points : places);
    if (!list.length) return;
    const duration = animate ? 450 : 0;
    if (list.length === 1) {
      map.easeTo({ center: [list[0].lng!, list[0].lat!], zoom: list[0].zoom ?? 15, duration, padding: pad(live.current.selected ? pxRef.current : deckH) });
      return;
    }
    const lngs = list.map(p => p.lng!), lats = list.map(p => p.lat!);
    map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]],
      { padding: { top: 30, bottom: 30, left: 58, right: 58 }, maxZoom: 16.7, duration });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places, deckH]);

  // Overview: fit the matching places whenever the map opens or filters change.
  const placeKey = places.map(p => p.id).join(',');
  useEffect(() => {
    const map = mapRef.current;
    if (!visible || selected || !map) return;
    map.setPadding(pad(deckH));
    if (savedView.current) {
      map.jumpTo(savedView.current);
      savedView.current = null;
    } else fitTo(places, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, placeKey, ready, !!selected]);
  useEffect(() => { if (!selected && mapRef.current) mapRef.current.setPadding(pad(deckH)); }, [deckH]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- The list under the overview map is a card you slide up (peek, half, full), like the calendar's day panel.
  function deckStops(): [number, number, number] {
    const full = atlasRef.current?.clientHeight ?? 800;
    const nav = document.querySelector<HTMLElement>('.nav-zone');
    const dock = nav ? nav.offsetHeight - 20 : 84;   // the tab bar floats over the card's bottom
    const grip = deckGripRef.current?.offsetHeight ?? 56;
    const first = deckListRef.current?.firstElementChild as HTMLElement | null;
    const peek = Math.round(grip + (first ? first.offsetHeight + 12 : 0) + dock);
    const top = Math.max(peek, full - 116);
    const list = deckListRef.current, last = list?.lastElementChild as HTMLElement | null;
    const content = list && last ? Math.round(last.offsetTop + last.offsetHeight + parseFloat(getComputedStyle(list).paddingBottom)) : peek;
    const half = Math.max(peek, Math.min(top, Math.round(full * 0.52), content));
    return [peek, half, Math.max(half, Math.min(top, content))];
  }
  function placeDeck(px: number, animate: boolean) {
    deckPx.current = px;
    const deck = deckRef.current, stage = stageRef.current;
    const max = deckStops()[2];
    if (deck) {
      deck.style.transition = animate ? `transform ${TRAY_MS}ms ${TRAY_EASE}` : 'none';
      deck.style.transform = `translate3d(0,${Math.max(0, max - px)}px,0)`;
    }
    if (stage) {
      stage.style.setProperty('--map-bottom', Math.min(px, max) + 'px');
      stage.style.setProperty('--map-motion', animate ? TRAY_MS + 'ms' : '0ms');
      stage.classList.toggle('cramped', (atlasRef.current?.clientHeight ?? 800) - px < 230);
    }
  }
  function goDeck(n: number) {
    const s = deckStops();
    deckStopRef.current = n;
    setDeckStop(n); setDeckMax(s[2]);
    placeDeck(s[n], true);
    if (n !== 2) deckListRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    const padBottom = Math.min(s[n], s[1]);
    setDeckH(padBottom);
    if (live.current.visible && mapRef.current) mapRef.current.easeTo({ padding: pad(padBottom), duration: TRAY_MS });
  }
  // Back from a place, a new filter, or a resize: put the card back on its stop.
  useLayoutEffect(() => {
    if (selected || !deckRef.current) return;
    const fit = () => {
      const s = deckStops();
      setDeckMax(s[2]);
      placeDeck(s[deckStopRef.current], false);
      setDeckH(Math.min(s[deckStopRef.current], s[1]));
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (atlasRef.current) ro.observe(atlasRef.current);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, placeKey, !!props.visits, !!props.here]);
  useEffect(() => {
    const el = deckRef.current;
    if (!el || selected) return;
    return dragSheet(el, {
      grip: '#deckGrip', list: () => deckListRef.current, open: () => deckStopRef.current === 2,
      current: () => deckPx.current, stops: deckStops,
      move: px => placeDeck(px, false),
      release: (px, v) => { const s = deckStops(); goDeck(nearest(s, project(Math.min(px, s[2]), v))); },
      cancel: () => goDeck(deckStopRef.current),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  // Tray stops, as in the prototype: peek, half, nearly full.
  function stops(): [number, number, number] {
    const full = atlasRef.current?.clientHeight ?? 800;
    const safe = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--phone-safe-bottom')) || 20;
    const tiny = (gripRef.current?.offsetHeight ?? 120) + Math.max(20, safe);
    const large = Math.max(tiny, full - Math.min(158, full * 0.25));
    return [tiny, Math.min(large - 20, Math.max(tiny + 92, Math.min(360, full * 0.49))), large];
  }
  /** Put the tray at a height: straight to the elements, so dragging never re-renders React. */
  function placeTray(px: number, animate: boolean) {
    pxRef.current = px;
    const detail = detailRef.current, stage = stageRef.current;
    const max = stops()[2];
    const motion = animate ? `transform ${TRAY_MS}ms ${TRAY_EASE}` : 'none';
    if (detail) {
      detail.style.transition = motion;
      detail.style.transform = `translate3d(0,${Math.max(0, max - px)}px,0)`;
    }
    if (stage) {
      stage.style.setProperty('--map-bottom', Math.min(px, max) + 'px');
      stage.style.setProperty('--map-motion', animate ? TRAY_MS + 'ms' : '0ms');
      stage.classList.toggle('cramped', (atlasRef.current?.clientHeight ?? 800) - px < 230);
    }
  }
  /** Snap to a stop, gliding the camera so the place stays centred above the tray. */
  function goTray(n: number, moveCamera = true) {
    const s = stops();
    trayRef.current = n;
    setTrayState(n);
    setTrayMax(s[2]);
    placeTray(s[n], true);
    if (n !== 2) infoRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    if (moveCamera && mapRef.current && selected?.lat != null) mapRef.current.easeTo({ padding: pad(s[n]), duration: TRAY_MS });
  }

  // Opening a place: tray slides up from the bottom while the camera flies to the place.
  useLayoutEffect(() => {
    if (!selected) { trayRef.current = 1; return; }
    const map = mapRef.current;
    if (map && !savedView.current && props.overview) {
      const c = map.getCenter();
      savedView.current = { center: [c.lng, c.lat], zoom: map.getZoom() };
    }
    const s = stops();
    setTrayMax(s[2]);
    infoRef.current?.scrollTo(0, 0);
    trayRef.current = 1;
    setTrayState(1);
    placeTray(0, false);
    detailRef.current?.getBoundingClientRect(); // commit the start position before animating
    placeTray(s[1], true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);
  // …and the camera flies there (again once the map has loaded, if it wasn't yet).
  useEffect(() => {
    if (selected?.lat != null) fitTo([selected]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, ready]);

  // Window or safe-area changes: keep the tray on its stop.
  useEffect(() => {
    if (!selected || !atlasRef.current) return;
    const ro = new ResizeObserver(() => { const s = stops(); setTrayMax(s[2]); placeTray(s[trayRef.current], false); });
    ro.observe(atlasRef.current);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  const liveClose = useRef(props.onClosePlace);
  liveClose.current = props.onClosePlace;
  // Dragging the tray: from the grip, from anywhere while it isn't fully open, or down from the top
  // of the details when they're scrolled to the top. Flicks carry it to the next stop; far enough down closes it.
  useEffect(() => {
    const el = detailRef.current;
    if (!el) return;
    return dragSheet(el, {
      grip: '#grip', list: () => infoRef.current, open: () => trayRef.current === 2, ignore: '#detailHeart',
      current: () => pxRef.current, stops,
      move: px => placeTray(px, false),
      release: (px, v) => {
        const s = stops();
        if (px < s[0] - 48 || (trayRef.current === 0 && v < -0.7 && px < s[0])) liveClose.current();
        else goTray(nearest(s, project(Math.min(px, s[2]), v)));
      },
      cancel: () => goTray(trayRef.current, false),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  const map = mapRef.current;
  const showMe = !!(map && ready && props.here && inHongKong(props.here));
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
    map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: { top: 40, bottom: 40, left: 60, right: 60 }, maxZoom: 16, duration: 600 });
  }

  function openGroup(g: Group) {
    if (g.members.length === 1) return props.visits ? props.visits.onPick(g.members[0]) : props.onOpen(g.members[0]);
    const before = map!.getZoom();
    const lngs = g.members.map(p => p.lng!), lats = g.members.map(p => p.lat!);
    const cam = map!.cameraForBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: { top: 30, bottom: 30, left: 58, right: 58 }, maxZoom: 16.7 });
    map!.easeTo({ ...cam, zoom: cap(Math.max(before + 1, cam?.zoom ?? before + 1), MIN_ZOOM, MAX_ZOOM), duration: 380 });
  }

  const focused = !!selected;
  const unmapped = selected && selected.lat == null;
  const both = selected && selected.liked && selected.partnerLiked;
  const f = props.filters, activeCount = activeFilters(f);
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
    goTray(2);
    requestAnimationFrame(() => infoRef.current?.scrollTo({ top: infoRef.current.scrollHeight, behavior: 'smooth' }));
  }

  return (
    <section id="atlas" ref={atlasRef} aria-label="Hong Kong map" aria-hidden={!visible} inert={!visible}
      className={[focused && 'focused', unmapped && 'no-location', !visible && 'away'].filter(Boolean).join(' ')}>
      <div id="mapStage" ref={stageRef}>
        <div id="terrain" ref={terrainRef} aria-label="Hong Kong street map" />
        <div id="pins">
          {showMe && (
            <div className="me-dot" ref={meRef} aria-label="You are here" role="img"><span /></div>
          )}
          {groups.map(g => {
            const p = g.members[0], many = g.members.length > 1;
            const ref = (el: HTMLElement | null) => { if (el) pinEls.current.set(g.key, el); else pinEls.current.delete(g.key); };
            const style = { transform: pinTransform(g, !!selected) };
            if (selected) return <div key={g.key} ref={ref} className="map-marker selected-pin" aria-hidden="true" style={style}><span><Icon name="pin" /></span></div>;
            return (
              <button key={g.key} ref={ref} type="button" className={'map-marker ' + (many ? 'cluster' : 'single') + (visits && !many ? ' visited' : '')} style={style}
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
            <button className="round" id="mapExtra" type="button" aria-label={tray === 0 ? 'Show details' : 'Collapse details'} onClick={() => goTray(tray === 0 ? 1 : 0)}>
              <Icon name={tray === 0 ? 'lessMap' : 'moreMap'} />
            </button>
          ) : visits ? (
            <button className="round" id="mapExtra" type="button" aria-label="Show all saved places" onClick={props.onBack}><Icon name="map" /></button>
          ) : <span className="map-tools-spacer" aria-hidden="true" />}
        </div>
        {chips && (
          <div className="map-chips" role="toolbar" aria-label="Filter places">
            <button type="button" className="map-chip" id="mapFilters" aria-label={'All filters' + (activeCount ? ', ' + activeCount + ' on' : '')} onClick={props.onFilters}>
              <Icon name="sliders" />{activeCount > 0 && <span className="map-chip-count">{activeCount}</span>}
            </button>
            {(['Eat', 'Do', 'See'] as const).map(k => (
              <button key={k} type="button" className="map-chip" aria-pressed={f.kind === k} onClick={() => props.onSetFilters({ ...f, kind: f.kind === k ? 'All' : k })}>{k}</button>
            ))}
            <button type="button" className="map-chip" aria-pressed={f.liked} onClick={() => props.onSetFilters({ ...f, liked: !f.liked })}><Icon name="heart" />Liked</button>
          </div>
        )}
        <div className="magnify">
          {!selected && (
            <button type="button" id="findMe" aria-label="Show where I am and the nearest places" aria-pressed={!!props.here} disabled={props.locating} onClick={findMe}>
              <Icon name="locate" />
            </button>
          )}
          <button type="button" aria-label="Zoom in" disabled={atMax} onClick={() => map?.zoomIn({ duration: 260 })}><Icon name="plus" /></button>
          <button type="button" aria-label="Zoom out" disabled={atMin} onClick={() => map?.zoomOut({ duration: 260 })}><Icon name="minus" /></button>
        </div>
        {/* Map data credits are required by the licence; folded into a small ⓘ until tapped. */}
        <div className={'credits' + (credits ? ' open' : '')}>
          <button type="button" aria-label={credits ? 'Hide map credits' : 'Map credits'} aria-expanded={credits} onClick={() => setCredits(!credits)}><Icon name="info" /></button>
          {credits && <span><a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></span>}
        </div>
        {unmapped && <div id="unmapped"><Icon name="pin" /><strong>{selected.area}</strong><span>No exact pin saved</span></div>}
      </div>

      {!selected && (
        <div id="mapDeck" ref={deckRef} aria-label="Places on this map" data-stop={deckStop} style={{ height: deckMax }}>
          <div id="deckGrip" ref={deckGripRef}>
            <button type="button" className="deck-handle" aria-label={deckStop === 2 ? 'Lower the list' : 'Show more places'}
              onClick={() => goDeck(deckStop === 2 ? 0 : deckStop + 1)}><span className="grip-line" /></button>
            <div className="deck-title od-row">
              <b>{visits ? 'Places we’ve been' : mapped(places).length === 1 ? '1 place' : mapped(places).length + ' places'}</b>
              <span className="hint od-fill">{props.here && !visits && mapped(places).length > 1 ? 'Nearest first' : ''}</span>
            </div>
          </div>
          <div className="od-scroll" id="deckList" ref={deckListRef}>
            {mapped(places).length ? deck.map(p => visits
              ? <PlaceRow key={p.id} place={p} subtitle={visits.subtitle(p)} onOpen={() => visits.onPick(p)} />
              : <PlaceRow key={p.id} place={p} subtitle={[away(p) != null && inHongKong(props.here!) ? distanceText(away(p)!) : '', p.area, money(p)].filter(Boolean).join(' · ')} onOpen={() => props.onOpen(p)} />)
              : <div className="map-empty"><b>{places.length ? 'No pins for these places' : 'No matching places'}</b><button className="choose" type="button" onClick={props.onClearFilters}>Clear filters</button></div>}
          </div>
        </div>
      )}

      {selected && (
        <section id="detail" ref={detailRef} aria-label="Place details" style={{ height: trayMax }}>
          <div id="grip" ref={gripRef}>
            <button id="handle" type="button" aria-label={tray === 2 ? 'Collapse details' : 'Expand place details'}
              onClick={() => goTray(tray === 2 ? 1 : tray + 1)}><span /></button>
            <div className="od-row summary">
              {selected.image
                ? <button type="button" className="mini mini-open" aria-label={'View photo of ' + selected.name} onClick={() => props.onViewPhoto(selected)}><Photo place={selected} /></button>
                : <div className="mini"><Photo place={selected} /></div>}
              <div className="od-field od-fill"><h2 className="od-clamp-2">{selected.name}</h2><span className="od-truncate hint">{selected.area} · {selected.label || selected.kind}</span></div>
              <button className="round od-fixed" id="detailHeart" type="button" aria-label="Like this place" aria-pressed={selected.liked} onClick={() => like(selected)}><Icon name="heart" /></button>
            </div>
          </div>
          <div className="od-scroll" id="info" ref={infoRef} inert={tray === 0} data-tray={tray}>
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
              {planned && <p className="date-stamp"><Icon name="calendar" />{dayText(planned.start)}</p>}
              {planned && planned.start <= hkDay() && (
                <button type="button" className="visit-line" id="visitPlace" onClick={() => props.onVisit(planned)}><Icon name="tick" />Mark as visited</button>
              )}
              {lastVisit && (
                <button type="button" className="visit-line" id="lastMemory" onClick={() => props.onReadMemory(lastVisit)}><Icon name="heart" />View memory · {shortDate(lastVisit.start)}</button>
              )}
              <fieldset className="group">
                <legend>{statusOf(selected) === 'expired' ? 'Status · offer ended' : 'Status'}</legend>
                <div className="status-steps">
                  {steps.map((s, i) => {
                    const now = steps.indexOf(statusOf(selected));
                    return (
                      <button key={s} type="button" className={i < now ? 'past' : i === now ? 'now' : ''} aria-pressed={i === now}
                        onClick={() => { if (i !== now) props.onStatus(selected, s); }}>
                        {i < now && <Icon name="tick" />}{s === 'shortlisted' ? 'Shortlist' : statusNames[s]}
                      </button>
                    );
                  })}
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
                  onFocus={() => { if (trayRef.current !== 2) goTray(2); }}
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
