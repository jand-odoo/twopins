import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { dragSheet, EASE_OUT, easeOut, nearest, project, SLIDE_MS } from '../data/motion';
import type { Map as MapLibre } from 'maplibre-gl';
import { Icon } from './Icon';
import { Initials, Photo, PlaceRow, savedText } from './bits';
import { mapStyle } from '../map/style';
import { activeFilters, googleMapsUrl, money, people, placeLinks, linksLabel, statusNames, statusOf, type Filters, type Note, type Place, type Status } from '../data/places';
import { dayText, hkDay, memories, nextLinked, placePhotos, shortDate, type CalEvent } from '../data/days';
import { viewPhotos, type Viewing } from '../data/viewing';
import { PlacePhotos } from './Photos';
import { PlaceVisits } from './Visits';
import { distanceText, metresBetween, nearHome, type Here } from '../data/location';

/** Map of where we've been (“Visited” on the map, or Us · Our places). */
export interface VisitsMode {
  title: string;                                 // "Our places", or the country
  countries: [string, string][]; country: string; onCountry: (code: string) => void;  // chips, once there are two ('' = all)
  subtitle: (p: Place) => string;
  count: (p: Place) => number;                   // our visits there
  backTo: string;
  onPick: (p: Place) => void;
}

interface Props {
  visible: boolean;
  overview: boolean; // the Map tab is the current tab (not just showing a place)
  places: Place[]; // places matching the current filters
  selected: Place | null;
  offline: string | null; // "Offline · updated 3:40 pm" while there's no connection, shown on the list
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
  onViewPhotos: (v: Viewing) => void;
  onAddPhotos: (p: Place) => void;
  onLinks: (p: Place, button: HTMLElement) => void;        // more than one link: pick which to open
  onLike: (p: Place) => void;
  onStatus: (p: Place, status: Status) => void;
  onNote: (p: Place, text: string) => void;
  onToast: (msg: string) => void;
  events: CalEvent[];
  activeDate: string | null;          // the date we came from (Calendar/Us), if any
  visits: VisitsMode | null;
  onMode: (been: boolean) => void;    // the switch on top: to visit, or visited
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

const MIN_ZOOM = 3, MAX_ZOOM = 17.3, PLACE_ZOOM = 15.5;
const cap = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const untilText = (iso: string) => {
  const days = Math.round((Date.parse(iso + 'T23:59:59+08:00') - Date.now()) / 86_400_000);
  const date = new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return days < 0 ? date + ' · ended' : days === 0 ? date + ' · ends today' : `${date} · ${days} day${days === 1 ? '' : 's'} left`;
};
const mapped = (list: Place[]) => list.filter(p => p.lat != null && p.lng != null);
type Group = { x: number; y: number; members: Place[]; key: string };
const pinTransform = (g: Group) => `translate3d(${g.x}px,${g.y}px,0) translate(-50%,-100%)`; // the tip is on the place
const PIN_ROOM = { top: 76, bottom: 24, left: 72, right: 72 }; // kept free around the places: pins stand above their point

const kindIcon = { Eat: 'eat', Do: 'ticket', See: 'camera' } as const;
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
  const deckPad = useRef(0);                   // overview camera's bottom padding: the list card's height, up to its middle stop
  const [deckMax, setDeckMax] = useState(600);
  const [deckStop, setDeckStop] = useState(0);
  const deckStopRef = useRef(0);
  const deckPx = useRef(0);
  const deckGripRef = useRef<HTMLDivElement>(null);
  const deckListRef = useRef<HTMLDivElement>(null);
  const [note, setNote] = useState('');
  const [askDelete, setAskDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [noteToDelete, setNoteToDelete] = useState<number | null>(null);
  const [credits, setCredits] = useState(false);
  const [groups, setGroups] = useState<Group[]>([]);
  const trayRef = useRef(1);          // current stop, for the gesture handlers
  const pxRef = useRef(0);            // tray height on screen right now
  const pinEls = useRef(new Map<string, HTMLElement>());
  const groupKey = useRef('');
  const chips = !selected && (!props.visits || props.visits.countries.length > 0); // quick filter (or country) chips under the top bar
  const live = useRef({ places, selected, here: props.here, visible, chips, visits: !!props.visits });
  live.current = { places, selected, here: props.here, visible, chips, visits: !!props.visits };
  const selectedId = selected?.id, hasSelection = !!selected, hasVisits = !!props.visits, hasHere = !!props.here;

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
  }, []);

  /** Pins follow the map in the same frame as the map itself: positions are written straight to the
   *  elements; React only re-renders when the grouping changes. */
  function layout() {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const { places, selected, here, visits } = live.current;
    const next: Group[] = [];
    const list = selected ? mapped([selected]) : mapped(places);
    const [near, tall] = visits ? [54, 60] : [map.getZoom() >= 16 ? 90 : 120, 48]; // photo pins, or name tags
    for (const p of list) {
      const pt = map.project([p.lng!, p.lat!]);
      const g = next.find(g => Math.abs(g.x - pt.x) < near && Math.abs(g.y - pt.y) < tall);
      if (g && !selected && map.getZoom() < MAX_ZOOM) {
        const n = g.members.length;
        g.x = (g.x * n + pt.x) / (n + 1); g.y = (g.y * n + pt.y) / (n + 1); g.members.push(p);
      } else next.push({ x: pt.x, y: pt.y, members: [p], key: '' });
    }
    for (const g of next) g.key = (selected ? 'sel:' : '') + g.members.map(m => m.id).join('-');
    const key = next.map(g => g.key).join('|');
    if (key !== groupKey.current) { groupKey.current = key; setGroups(next); }
    else for (const g of next) { const el = pinEls.current.get(g.key); if (el) el.style.transform = pinTransform(g); }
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
      const to = { center: [list[0].lng!, list[0].lat!] as [number, number], zoom: PLACE_ZOOM, padding: pad(live.current.selected ? pxRef.current : deckPad.current) };
      // A place in another city: fly there (out, across and back in) rather than slide.
      const far = metresBetween(map.getCenter(), { lat: list[0].lat!, lng: list[0].lng! }) > 100_000;
      if (far && animate) map.flyTo({ ...to, duration: 1800 });
      else map.easeTo({ ...to, duration });
      return;
    }
    const lngs = list.map(p => p.lng!), lats = list.map(p => p.lat!);
    map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]],
      { padding: PIN_ROOM, maxZoom: 16.7, duration });
  }, [places]);
  /** Overview: keep the places centred above the list card, gliding along with it or at once.
   *  Unchanged padding is left alone, so a camera move already under way isn't cut short. */
  function padForDeck(bottom: number, glide = false) {
    deckPad.current = bottom;
    const map = mapRef.current, want = pad(bottom), now = map?.getPadding();
    if (!map || (now?.top === want.top && now.bottom === want.bottom)) return;
    if (glide) map.easeTo({ padding: want, duration: SLIDE_MS, easing: easeOut });
    else map.setPadding(want);
  }

  // Overview: fit the matching places whenever the map opens or filters change.
  const placeKey = places.map(p => p.id).join(',');
  const fitOverview = useEffectEvent(() => {
    const map = mapRef.current;
    if (!visible || selected || !map) return;
    map.setPadding(pad(deckPad.current));
    if (savedView.current) {
      map.jumpTo(savedView.current);
      savedView.current = null;
    } else fitTo(props.visits ? places : nearHome(places, live.current.here ?? null), false);
  });
  useEffect(() => { fitOverview(); }, [visible, placeKey, ready, hasSelection]);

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
  /** Show a bottom panel `px` tall (of `max`), written straight to the elements so dragging never
   *  re-renders React. The map's buttons ride up with it. */
  function slidePanel(el: HTMLElement | null, px: number, max: number, animate: boolean) {
    const stage = stageRef.current;
    if (el) {
      el.style.transition = animate ? `transform ${SLIDE_MS}ms ${EASE_OUT}` : 'none';
      el.style.transform = `translate3d(0,${Math.max(0, max - px)}px,0)`;
    }
    if (stage) {
      stage.style.setProperty('--map-bottom', Math.min(px, max) + 'px');
      stage.style.setProperty('--map-motion', animate ? SLIDE_MS + 'ms' : '0ms');
      stage.classList.toggle('cramped', (atlasRef.current?.clientHeight ?? 800) - px < 230);
    }
  }
  function placeDeck(px: number, animate: boolean) {
    deckPx.current = px;
    slidePanel(deckRef.current, px, deckStops()[2], animate);
  }
  function goDeck(n: number) {
    const s = deckStops();
    deckStopRef.current = n;
    setDeckStop(n); setDeckMax(s[2]);
    placeDeck(s[n], true);
    if (n !== 2) deckListRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    padForDeck(Math.min(s[n], s[1]), live.current.visible);
  }
  // Back from a place, a new filter, or a resize: put the card back on its stop.
  useLayoutEffect(() => {
    if (hasSelection || !deckRef.current) return;
    const fit = () => {
      const s = deckStops();
      setDeckMax(s[2]);
      placeDeck(s[deckStopRef.current], false);
      padForDeck(Math.min(s[deckStopRef.current], s[1]));
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (atlasRef.current) ro.observe(atlasRef.current);
    return () => ro.disconnect();
  }, [hasSelection, placeKey, hasVisits, hasHere]);
  useEffect(() => {
    const el = deckRef.current;
    if (!el || hasSelection) return;
    return dragSheet(el, {
      grip: '#deckGrip', list: () => deckListRef.current, open: () => deckStopRef.current === 2,
      current: () => deckPx.current, stops: deckStops,
      move: px => placeDeck(px, false),
      release: (px, v) => { const s = deckStops(); goDeck(nearest(s, project(Math.min(px, s[2]), v))); },
      cancel: () => goDeck(deckStopRef.current),
    });
  }, [hasSelection]);

  // Tray stops: peek, half, nearly full.
  function stops(): [number, number, number] {
    const full = atlasRef.current?.clientHeight ?? 800;
    const safe = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--phone-safe-bottom')) || 20;
    const tiny = (gripRef.current?.offsetHeight ?? 120) + Math.max(20, safe);
    const large = Math.max(tiny, full - Math.min(158, full * 0.25));
    return [tiny, Math.min(large - 20, Math.max(tiny + 92, Math.min(360, full * 0.49))), large];
  }
  function placeTray(px: number, animate: boolean) {
    pxRef.current = px;
    slidePanel(detailRef.current, px, stops()[2], animate);
  }
  /** Snap to a stop, gliding the camera so the place stays centred above the tray. */
  function goTray(n: number, moveCamera = true) {
    const s = stops();
    trayRef.current = n;
    setTrayState(n);
    setTrayMax(s[2]);
    placeTray(s[n], true);
    if (n !== 2) infoRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    if (moveCamera && mapRef.current && live.current.selected?.lat != null) mapRef.current.easeTo({ padding: pad(s[n]), duration: SLIDE_MS, easing: easeOut });
  }

  // Opening a place: tray slides up from the bottom while the camera flies to the place.
  // A new place starts clean: no half-typed note or delete question left from the last one.
  const opened = useEffectEvent(() => {
    setNote(''); setAskDelete(false); setNoteToDelete(null);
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
  });
  useLayoutEffect(() => { opened(); }, [selectedId]);
  // …and the camera flies there (again once the map has loaded, if it wasn't yet).
  const flyToSelected = useEffectEvent(() => { if (selected?.lat != null) fitTo([selected]); });
  useEffect(() => { flyToSelected(); }, [selectedId, ready]);

  // Window or safe-area changes: keep the tray on its stop.
  useEffect(() => {
    if (!hasSelection || !atlasRef.current) return;
    const ro = new ResizeObserver(() => { const s = stops(); setTrayMax(s[2]); placeTray(s[trayRef.current], false); });
    ro.observe(atlasRef.current);
    return () => ro.disconnect();
  }, [hasSelection]);

  // "Delete" on a note goes back to ✕ if it isn't tapped soon.
  useEffect(() => {
    if (noteToDelete == null) return;
    const t = setTimeout(() => setNoteToDelete(null), 3000);
    return () => clearTimeout(t);
  }, [noteToDelete]);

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
  }, [selectedId]);

  const map = mapRef.current;
  const pinned = mapped(places);
  const here = props.here ?? null;
  const showMe = !!(map && ready && here);
  const away = (p: Place) => (here && p.lat != null ? metresBetween(here, { lat: p.lat, lng: p.lng! }) : null);
  // With our position known, the list under the map runs nearest first.
  const deck = pinned.map(p => ({ p, m: away(p) }));
  if (here && !props.visits) deck.sort((a, b) => a.m! - b.m!);

  /** Find me: fly to show us and the nearest few places. */
  async function findMe() {
    const h = await props.onLocate();
    if (!h || !map) return;
    // Show us with the places within ~2.5 km; if none are that close, just the nearest one.
    const sorted = pinned.map(p => ({ p, m: metresBetween(h, { lat: p.lat!, lng: p.lng! }) })).sort((a, b) => a.m - b.m);
    const close = sorted.filter(x => x.m <= 2500).slice(0, 5);
    const nearest = (close.length ? close : sorted.slice(0, 1)).map(x => x.p);
    if (!nearest.length || sorted[0].m > 50_000) {
      if (nearest.length) props.onToast('No saved places near you yet.');
      return map.flyTo({ center: [h.lng, h.lat], zoom: 14.5, duration: metresBetween(map.getCenter(), h) > 100_000 ? 1800 : 600 });
    }
    const lngs = [h.lng, ...nearest.map(p => p.lng!)], lats = [h.lat, ...nearest.map(p => p.lat!)];
    map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: PIN_ROOM, maxZoom: 16, duration: 600 });
  }

  function openGroup(g: Group) {
    if (g.members.length === 1) return props.visits ? props.visits.onPick(g.members[0]) : props.onOpen(g.members[0]);
    const before = map!.getZoom();
    const lngs = g.members.map(p => p.lng!), lats = g.members.map(p => p.lat!);
    const cam = map!.cameraForBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: PIN_ROOM, maxZoom: 16.7 });
    map!.easeTo({ ...cam, zoom: cap(Math.max(before + 1, cam?.zoom ?? before + 1), MIN_ZOOM, MAX_ZOOM), duration: 380 });
  }

  const unmapped = selected && selected.lat == null;
  const both = selected && selected.liked && selected.partnerLiked;
  const f = props.filters, activeCount = activeFilters(f);
  const photos = selected ? placePhotos(selected, props.events) : [];
  const photoLine = selected ? [selected.area, selected.spot ? '' : selected.label || selected.kind].filter(Boolean).join(' · ') : '';
  const placeNotes = selected ? props.notes.filter(n => n.placeId === selected.id) : [];
  // The date this place is planned for (the one we came from, else the next one), and our memories there.
  const planned = selected ? props.events.find(e => e.id === props.activeDate && e.place === selected.id && !e.memory) ?? nextLinked(props.events, selected.id) ?? null : null;
  const been = selected ? memories(props.events).filter(e => e.place === selected.id) : [];
  const links = selected ? placeLinks(selected) : [];
  const stage = selected ? steps.indexOf(statusOf(selected)) : -1;
  const visits = props.visits;

  function like(p: Place) {
    props.onLike(p);
    if (!p.liked && p.partnerLiked) props.onToast('You both love this place');
  }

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
    <section id="atlas" ref={atlasRef} aria-label="Map" aria-hidden={!visible} inert={!visible}
      className={[unmapped && 'no-location', !visible && 'away'].filter(Boolean).join(' ')}>
      <div id="mapStage" ref={stageRef}>
        <div id="terrain" ref={terrainRef} aria-label="Street map" />
        <div id="pins">
          {showMe && (
            <div className="me-dot" ref={meRef} aria-label="You are here" role="img"><span /></div>
          )}
          {groups.map(g => {
            const p = g.members[0], many = g.members.length > 1;
            const ref = (el: HTMLElement | null) => { if (el) pinEls.current.set(g.key, el); else pinEls.current.delete(g.key); };
            const style = { transform: pinTransform(g) };
            const shown = g.members.find(m => m.picture) ?? p;
            const photo = <span className="pin-photo"><Photo place={shown} icon={visits ? 'heart' : 'pin'} /></span>;
            if (selected) return <div key={g.key} ref={ref} className="map-marker selected-pin" aria-hidden="true" style={style}>{photo}</div>;
            const next = visits || many ? undefined : nextLinked(props.events, p.id), date = next && next.end >= hkDay() ? next : null;
            const n = visits ? g.members.reduce((sum, m) => sum + visits.count(m), 0) : 0;
            return (
              <button key={g.key} ref={ref} type="button" className={'map-marker' + (many ? ' cluster' : '')} style={style}
                aria-label={many ? `Zoom into ${g.members.length} places` : p.name + (n > 1 ? `, ${n} visits` : '')} onClick={() => openGroup(g)}>
                {/* Where we've been shows our photo; where to go next says what it is, and when if it's planned. */}
                {visits ? photo : many ? <span className="pin-tag">{g.members.length} places</span> : (
                  <span className="pin-tag" data-planned={!!date}>
                    <i><Icon name={kindIcon[p.kind]} /></i>
                    <span className="pin-name"><span className="od-truncate">{p.name}</span>{date && <small>{shortDate(date.start)}</small>}</span>
                  </span>
                )}
                {n > 1 && <b className="pin-count" aria-hidden="true">{n}</b>}
              </button>
            );
          })}
        </div>
        <div className="map-tools">
          <button className="round" id="mapBack" type="button" aria-label={selected ? 'Back to ' + props.backLabel : 'Back to ' + (visits ? visits.backTo : 'Places')}
            onClick={() => (selected ? props.onClosePlace() : props.onBack())}><Icon name="back" /></button>
          {selected ? (
            <button className="area-focus" id="centerMap" type="button" aria-label={'Recenter on ' + selected.name} onClick={() => fitTo([selected])}>
              <Icon name="focus" /><span className="od-truncate">{selected.area || selected.name}</span>
            </button>
          ) : (
            <div className="map-switch" role="group" aria-label="Which places">
              {/* Tapping the one you're on shows all of its places again. */}
              {[false, true].map(been => (
                <button key={String(been)} type="button" aria-pressed={been === hasVisits}
                  onClick={() => (been !== hasVisits ? props.onMode(been) : fitTo(visits ? places : nearHome(places, here)))}>{been ? 'Visited' : 'To visit'}</button>
              ))}
            </div>
          )}
          {selected ? (
            <button className="round" id="mapExtra" type="button" aria-label={tray === 0 ? 'Show details' : 'Collapse details'} onClick={() => goTray(tray === 0 ? 1 : 0)}>
              <Icon name={tray === 0 ? 'lessMap' : 'moreMap'} />
            </button>
          ) : <span className="map-tools-spacer" aria-hidden="true" />}
        </div>
        {chips && visits && (
          <div className="map-chips countries" role="toolbar" aria-label="Choose a country">
            {visits.countries.map(([code, name]) => <button key={code} type="button" className="map-chip" aria-pressed={visits.country === code} onClick={() => visits.onCountry(code)}>{name}</button>)}
          </div>
        )}
        {chips && !visits && (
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
        {unmapped && <div id="unmapped"><Icon name="pin" /><strong>{selected.area || selected.name}</strong><span>No exact pin saved</span></div>}
      </div>

      {!selected && (
        <div id="mapDeck" ref={deckRef} aria-label="Places on this map" data-stop={deckStop} style={{ height: deckMax }}>
          <div id="deckGrip" ref={deckGripRef}>
            <button type="button" className="deck-handle" aria-label={deckStop === 2 ? 'Lower the list' : 'Show more places'}
              onClick={() => goDeck(deckStop === 2 ? 0 : deckStop + 1)}><span className="grip-line" /></button>
            <div className="deck-title od-row">
              <b>{visits ? visits.title : pinned.length === 1 ? '1 place' : pinned.length + ' places'}</b>
              <span className={'hint od-fill' + (props.offline ? ' deck-offline' : '')}>{props.offline ?? (visits ? pinned.length + (pinned.length === 1 ? ' place' : ' places') : here && pinned.length > 1 ? 'Nearest first' : '')}</span>
            </div>
          </div>
          <div className="od-scroll" id="deckList" ref={deckListRef}>
            {deck.length ? deck.map(({ p, m }) => visits
              ? <PlaceRow key={p.id} place={p} icon="heart" subtitle={visits.subtitle(p)} onOpen={() => visits.onPick(p)} />
              : <PlaceRow key={p.id} place={p} subtitle={[m != null ? distanceText(m) : '', p.area, money(p)].filter(Boolean).join(' · ')} onOpen={() => props.onOpen(p)} />)
              : visits ? <div className="map-empty"><b>The places from our memories show up here.</b></div>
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
              {selected.picture
                ? <button type="button" className="mini mini-open" aria-label={'View photo of ' + selected.name} onClick={() => props.onViewPhotos(viewPhotos(photos, 0, selected.name, photoLine, i => document.querySelector<HTMLImageElement>(i ? `.place-rail > :nth-child(${i + 1}) img` : '.mini-open img')))}><Photo place={selected} /></button>
                : <div className="mini"><Photo place={selected} /></div>}
              <div className="od-field od-fill"><h2 className="od-clamp-2">{selected.name}</h2><span className="od-truncate hint">{selected.spot ? selected.area : `${selected.area} · ${selected.label || selected.kind}`}</span></div>
              {!selected.spot && <button className="round od-fixed" id="detailHeart" type="button" aria-label="Like this place" aria-pressed={selected.liked} onClick={() => like(selected)}><Icon name="heart" /></button>}
            </div>
          </div>
          <div className="od-scroll" id="info" ref={infoRef} inert={tray === 0} data-tray={tray}>
            {/* A spot from "Where?" is only the where of our dates: no price, hearts or status. */}
            {!selected.spot && <><div className="od-row meta-line">
              <strong>{money(selected) || 'Price varies'}</strong>
              {selected.deal && <b className="offer">{selected.deal}</b>}
              <span className="od-fill" />
              <button type="button" id="interest" className={both ? 'mutual' : ''} aria-pressed={selected.liked} aria-label="Toggle like" onClick={() => like(selected)}>
                <Icon name={both ? 'us' : 'heart'} />
                {both ? 'Both love it' : selected.liked ? 'You like this' : selected.partnerLiked ? people.partner.name + ' likes this' : 'Like this place'}
              </button>
            </div>
            <p className="description">{selected.detail}</p></>}
            <div className="od-row place-actions">
              <a className="action secondary od-fill" target="_blank" rel="noopener"
                href={googleMapsUrl(selected)}>
                <Icon name="route" />Google Maps
              </a>
              {links.length === 1 && <a className="action secondary" id="openSource" target="_blank" rel="noopener" href={links[0].href}
                aria-label={links[0].instagram && links[0].name !== 'Instagram' ? links[0].name + ' on Instagram' : undefined}>
                <Icon name={links[0].instagram ? 'instagram' : 'link'} />{linksLabel(links)}
              </a>}
              {links.length > 1 && <button type="button" className="action secondary" id="openSource" aria-haspopup="dialog" onClick={e => props.onLinks(selected, e.currentTarget)}>
                <Icon name={links.every(l => l.instagram) ? 'instagram' : 'link'} />{linksLabel(links)}
              </button>}
              <button type="button" id="planIt" className="action primary od-fill" onClick={() => props.onPlan(selected, planned)}><Icon name="calendar" />{planned ? 'Edit date' : 'Plan a date'}</button>
            </div>
            <div className="extras od-stack">
              {planned && <p className="date-stamp"><Icon name="calendar" />{dayText(planned.start)}</p>}
              {planned && planned.start <= hkDay() && (
                <button type="button" className="visit-line" id="visitPlace" onClick={() => props.onVisit(planned)}><Icon name="tick" />Mark as visited</button>
              )}
              {been.length > 0 ? <PlaceVisits key={selected.id} place={selected} visits={been} onRead={props.onReadMemory} onAdd={() => props.onAddPhotos(selected)} />
                : <PlacePhotos key={selected.id} srcs={photos} title={selected.name} line={photoLine} onView={props.onViewPhotos} onAdd={() => props.onAddPhotos(selected)} />}
              {!selected.spot && <><fieldset className="group">
                <legend>{statusOf(selected) === 'expired' ? 'Status · offer ended' : 'Status'}</legend>
                <div className="status-steps">
                  {steps.map((s, i) => (
                    <button key={s} type="button" className={i < stage ? 'past' : i === stage ? 'now' : ''} aria-pressed={i === stage}
                      onClick={() => { if (i !== stage) props.onStatus(selected, s); }}>
                      {i < stage && <Icon name="tick" />}{s === 'shortlisted' ? 'Shortlist' : statusNames[s]}
                    </button>
                  ))}
                </div>
              </fieldset>
              <div className="od-row saved-by"><Initials place={selected} /><span>{savedText(selected)}</span></div></>}
              <h3>Location</h3>
              <p>{selected.address || selected.area || 'Pin on the map'}{selected.approx ? ' · Approximate pin' : ''}{away(selected) != null ? ' · ' + distanceText(away(selected)!) + ' from you' : ''}</p>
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
              {!askDelete ? (
                <div className="od-row place-manage">
                  <button type="button" className="us-text" id="editPlace" onClick={() => props.onEdit(selected)}><Icon name="pen" />Edit details</button>
                  <span className="od-fill" />
                  {!selected.spot && <button type="button" className="remove-date" id="deletePlace" onClick={() => setAskDelete(true)}>Delete place</button>}
                </div>
              ) : (
                <div className="od-stack delete-check">
                  <p className="hint">Delete {selected.name} for both of you? Its hearts and notes go too. Dates and memories stay in Calendar and Us.</p>
                  <div className="od-row">
                    <button type="button" className="action secondary od-fill" onClick={() => setAskDelete(false)}>Keep</button>
                    <button type="button" className="action remove-confirm od-fill" disabled={deleting}
                      onClick={async () => { setDeleting(true); try { await props.onDelete(selected); setAskDelete(false); } finally { setDeleting(false); } }}>Delete</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}
    </section>
  );
}
