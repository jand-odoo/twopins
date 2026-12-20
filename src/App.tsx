import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from './components/Icon';
import { PlacesView } from './components/PlacesView';
import { MapView, type VisitsMode } from './components/MapView';
import { FilterSheet, type FilterAnchor } from './components/FilterSheet';
import { AddPlaceSheet } from './components/AddPlaceSheet';
import { LinksMenu } from './components/LinksMenu';
import { EditPlaceSheet } from './components/EditPlaceSheet';
import { PullToRefresh } from './components/PullToRefresh';
import { CalendarView } from './components/CalendarView';
import { EventEditor } from './components/EventEditor';
import { MemoryEditor, ReadMemory } from './components/MemorySheets';
import { MemoriesView, UsView } from './components/UsView';
import { AnniversaryEditor, PrivacySheet, ProfileEditor, SettingsView, type Appearance } from './components/SettingsView';
import { countryName, initialFilters, people, selectPlaces, type Filters, type Note, type Person, type Place, type Spot } from './data/places';
import { dayText, hkDay, memories, ourPlaces, visitsTo, withPictures, type CalEvent, type Memory, type Owner } from './data/days';
import { api, ApiError, dropCopy, load, loadCopy, type Loaded } from './data/api';
import { useLocation } from './data/location';
import { SheetLayers } from './data/layers';
import { animate, useBackStack } from './data/motion';
import { PhotoViewer } from './components/PhotoViewer';
import { PlacePhotosSheet } from './components/Photos';
import type { Viewing } from './data/viewing';
import { MoodSheet } from './components/MoodSheet';
import { today } from './data/moods';
import { resyncPush } from './data/push';
import { signInAgain, useAppUpdates, useLive } from './data/live';
import { EdgeBack } from './components/EdgeBack';
import { Dock } from './components/Dock';

type Tab = 'home' | 'map' | 'calendar' | 'us';
const tabs: [Tab, IconName, string][] = [['home', 'grid', 'Places'], ['map', 'map', 'Map'], ['calendar', 'calendar', 'Calendar'], ['us', 'us', 'Us']];

type SheetState =
  | { kind: 'filters'; anchor: FilterAnchor }
  | { kind: 'add' }
  | { kind: 'editPlace'; place: Place }
  | { kind: 'placePhotos'; place: Place }
  | { kind: 'links'; place: Place; button: HTMLElement; closing?: boolean }
  | { kind: 'event'; existing: CalEvent | null; mode: Owner; place: Place | null }
  | { kind: 'memory'; entry: CalEvent | null; place: Place | null }
  | { kind: 'read'; entry: CalEvent }
  | { kind: 'profile'; who: Person }
  | { kind: 'anniversary' }
  | { kind: 'privacy' }
  | { kind: 'mood' };

const themeKey = 'two-pins.theme';
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
function initialAppearance(): Appearance {
  try { const t = localStorage.getItem(themeKey); if (t === 'light' || t === 'dark' || t === 'system') return t; } catch { /* private mode */ }
  return 'system';
}

/** When the data on screen was last updated: "2:41 pm" today, else "16 Dec". */
function updatedText(ms: number) {
  const d = new Date(ms);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString('en-HK', { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export default function App() {
  const [stored, setPlaces] = useState<Place[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [events, setEvents] = useState<CalEvent[]>([]);
  const places = useMemo(() => withPictures(stored, events), [stored, events]);
  const [anniversary, setAnniversary] = useState('');
  const [status, setStatus] = useState<'loading' | 'ready' | { error: string; signIn?: boolean }>('loading');
  const [offline, setOffline] = useState<{ updated: number } | null>(null);   // no connection: what's shown is from `updated`
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab>('home');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewing, setViewing] = useState<(Viewing & { closing?: boolean }) | null>(null);
  const [activeDate, setActiveDate] = useState<string | null>(null);
  const [calDay, setCalDay] = useState(hkDay);
  const [usPage, setUsPage] = useState<'settings' | 'memories' | null>(null); // a page opened from Us
  const usScroll = useRef(0);  // where Us was when its memories page opened
  const [visitsMap, setVisitsMap] = useState<'us' | 'map' | null>(null); // "Visited" on the map, and where it was opened
  const [country, setCountry] = useState<string | null>(null); // the one picked on that map; null = the latest memory's
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [sheetLayer, setSheetLayer] = useState(0);   // pages open inside the sheet (Where?, Drop a pin)
  const sheetBack = useRef<(() => void) | undefined>(undefined);
  const tellLayer = useCallback<SheetLayers>((depth, back) => { sheetBack.current = back; setSheetLayer(depth); }, []);
  const [appearance, setAppearance] = useState(initialAppearance);
  const [systemDark, setSystemDark] = useState(darkQuery.matches);
  const [toast, setToast] = useState<{ msg: string; n: number; out?: boolean } | null>(null);
  const toastTimer = useRef<number>(undefined);
  const [warm, setWarm] = useState(false);
  const geo = useLocation();

  const theme: 'light' | 'dark' = appearance === 'system' ? (systemDark ? 'dark' : 'light') : appearance;
  const saved = useMemo(() => places.filter(p => !p.spot), [places]); // the Places list, without the spots only our dates use
  const shown = useMemo(() => selectPlaces(saved, filters, query), [saved, filters, query]);
  // "Visited" picked in Places: the map's To visit side still shows what's left to visit (the visited have their own side).
  const mapFilters = useMemo(() => (filters.status === 'Done' ? { ...filters, status: initialFilters().status } : filters), [filters]);
  const toVisit = useMemo(() => selectPlaces(saved, mapFilters, query), [saved, mapFilters, query]);
  const selected = places.find(p => p.id === selectedId) ?? null;

  useEffect(() => {
    const follow = () => setSystemDark(darkQuery.matches);
    darkQuery.addEventListener('change', follow);
    return () => darkQuery.removeEventListener('change', follow);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    // The iPhone status bar takes its colour from theme-color.
    const color = theme === 'dark' ? '#0e0e11' : '#f7f7f9';
    // Replace the tag rather than edit it: iOS is more willing to repaint the bar for a new one.
    document.querySelectorAll('meta[name=theme-color]').forEach(m => m.remove());
    document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'theme-color', content: color }));
  }, [theme]);
  useEffect(() => { try { localStorage.setItem(themeKey, appearance); } catch { /* ignore */ } }, [appearance]);

  // A short message above the dock. Each new one pops in; it fades away after a moment.
  const announce = useCallback((msg: string) => {
    clearTimeout(toastTimer.current);
    setToast(t => ({ msg, n: (t?.n ?? 0) + 1 }));
    toastTimer.current = window.setTimeout(() => {
      setToast(t => t && { ...t, out: true });
      toastTimer.current = window.setTimeout(() => setToast(null), 200);
    }, 2400);
  }, []);

  // `onScreen`: there's data on screen (fresh, or the copy saved on the phone). `loadedAt`: when fresh data last came in.
  const onScreen = useRef(false);
  const loadedAt = useRef(0);
  const show = useCallback((data: Loaded) => {
    onScreen.current = true;
    setPlaces(data.places); setNotes(data.notes); setEvents(data.events); setAnniversary(data.anniversary); setStatus('ready');
  }, []);
  const markOffline = useCallback(() => { if (onScreen.current) setOffline(o => o ?? { updated: loadedAt.current }); }, []);
  /** Open with the copy saved last time, unless something is on screen already. False if there's no copy. */
  const showCopy = useCallback(async () => {
    if (onScreen.current) return true;
    const copy = await loadCopy();
    if (onScreen.current) return true;   // fresh data came in meanwhile
    if (!copy) return false;
    show(copy);
    setOffline({ updated: copy.at });
    return true;
  }, [show]);

  const refresh = useCallback(async () => {
    try {
      const data = await load();
      loadedAt.current = Date.now();
      show(data);
      setOffline(null);
      return data;
    } catch (e) {
      const denied = e instanceof ApiError && (e.status === 401 || e.status === 403);
      if (denied) {
        // Signed out, or an account that isn't ours: the sign-in message, never the saved copy.
        if (e.status === 403) dropCopy();
        setStatus(e.status === 403 ? { error: 'This account isn’t on the list for Two Pins.' } : { error: 'Please sign in again.', signIn: true });
      } else if (onScreen.current) markOffline();
      else if (!(await showCopy())) setStatus({ error: 'Couldn’t load your places. Check your connection and try again.' });
      return null;
    }
  }, [show, showCopy, markOffline]);

  // "Ask Muse": flag a sweep of the reels inbox, then check every 15 s (up to 2 min) until Muse says it's done.
  // On a timeout we just stop quietly: the 3-hourly sweep will pick things up anyway.
  const [museBusy, setMuseBusy] = useState(false);
  const museRun = useRef(0);
  async function askMuse() {
    if (museBusy) return;
    const run = ++museRun.current;
    setMuseBusy(true);
    announce('Checking new reels…');
    const before = new Set(places.map(p => p.id));
    try {
      const asked = Date.parse((await api.askMuse()).refresh_requested_at ?? '');
      const until = Date.now() + 120_000;
      while (Date.now() < until && run === museRun.current) {
        await new Promise(r => setTimeout(r, 15_000));
        const s = await api.museRefresh().catch(() => null);
        if (s?.last_swept_at && Date.parse(s.last_swept_at) >= asked) {
          const data = await refresh();
          const added = data ? data.places.filter(p => !p.spot && !before.has(p.id)).length : 0;
          announce(added ? `${added} new ${added === 1 ? 'place' : 'places'} added` : 'No new places yet');
          break;
        }
      }
    } catch { announce('Couldn’t check right now. Try again.'); }
    if (run === museRun.current) setMuseBusy(false);
  }
  useEffect(() => {
    let pending = true;
    refresh().finally(() => { pending = false; });
    // A slow connection: after a moment, open with the saved copy while the fresh data keeps loading.
    const slow = setTimeout(() => { if (pending) showCopy(); }, 2500);
    return () => clearTimeout(slow);
  }, [refresh, showCopy]);
  // Jennifer's (or Muse's) changes show up while the app is open; new versions load by themselves.
  useLive(refresh, status === 'ready');
  useAppUpdates();
  useEffect(() => { if (status === 'ready') resyncPush(); }, [status]);
  // Pick up the other person's changes when the app comes back to the front or the connection returns.
  useEffect(() => {
    const onShow = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onShow);
    addEventListener('online', onShow);
    addEventListener('offline', markOffline);
    return () => {
      document.removeEventListener('visibilitychange', onShow);
      removeEventListener('online', onShow);
      removeEventListener('offline', markOffline);
    };
  }, [refresh, markOffline]);
  // Optimistic change: show it now, undo it if the server says no.
  async function attempt(change: () => void, undo: () => void, request: () => Promise<unknown>) {
    change();
    try { await request(); } catch { undo(); announce('Couldn’t save that. Try again.'); }
  }

  const scroller = () => document.getElementById(tab === 'us' ? 'together' : tab === 'calendar' ? 'agendaList' : 'browse');
  const closeSheet = useCallback(() => animate(() => setSheet(null), 'sheet'), []);
  const closeMenu = useCallback(() => setSheet(s => (s?.kind === 'links' ? { ...s, closing: true } : s)), []); // it shrinks back into its button first
  function openTab(next: Tab) {
    // Tapping the tab you're on scrolls it back to the top (or today), without a transition.
    if (next === tab && !selectedId && !usPage && !(next === 'map' && visitsMap)) {
      if (next === 'calendar') setCalDay(hkDay());
      else scroller()?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    usScroll.current = 0;
    animate(() => {
      setSelectedId(null); setActiveDate(null); setToast(null);
      if (next !== 'map') setVisitsMap(null);
      setUsPage(null);
      if (next === 'us' && usPage) return;
      if (next === tab && next === 'map' && visitsMap) setVisitsMap(null);
      setTab(next);
    }, 'tab');
  }
  function openPlace(p: Place, dateId: string | null = null) {
    animate(() => {
      setToast(null); setSheet(null);
      setActiveDate(dateId);
      setSelectedId(p.id);
    }, 'open-place');
  }
  function closePlace() {
    animate(() => { setSelectedId(null); setActiveDate(null); }, 'close-place');
  }
  const openUsPage = (page: 'settings' | 'memories') => {
    usScroll.current = scroller()?.scrollTop ?? 0;
    animate(() => setUsPage(page), 'push');
  };
  const closeUsPage = () => animate(() => setUsPage(null), 'pop');
  const backToUs = () => animate(() => { setVisitsMap(null); setTab('us'); }, 'tab');
  // Every open layer gets a history entry, so the phone's back (and our edge swipe) closes the top one.
  const menuClosing = sheet?.kind === 'links' && sheet.closing;
  const depth = (viewing && !viewing.closing ? 1 : 0) + (sheet && !menuClosing ? 1 + sheetLayer : 0) + (selectedId ? 1 : 0) + (visitsMap === 'us' ? 1 : 0) + (usPage ? 1 : 0);
  useBackStack(depth, () => {
    if (viewing) setViewing({ ...viewing, closing: true });
    else if (sheet && sheetLayer) sheetBack.current?.();
    else if (sheet && !menuClosing) (sheet.kind === 'links' ? closeMenu : closeSheet)();
    else if (selectedId) closePlace();
    else if (visitsMap === 'us') backToUs();
    else if (usPage) closeUsPage();
  });
  // A moment after the app is ready, build the map quietly so the first place opens instantly.
  useEffect(() => {
    if (status !== 'ready' || warm) return;
    const t = window.setTimeout(() => setWarm(true), 1200);
    return () => clearTimeout(t);
  }, [status, warm]);
  useEffect(() => {
    if (sheet || viewing || !(selectedId || usPage)) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (selectedId) closePlace(); else closeUsPage(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sheet, viewing, selectedId, usPage]);

  const setArchived = (id: string, on: boolean) => attempt(
    () => setPlaces(list => list.map(x => (x.id === id ? { ...x, archived: on } : x))),
    () => setPlaces(list => list.map(x => (x.id === id ? { ...x, archived: !on } : x))),
    () => api.archive(id, on));
  const setLiked = (id: string, liked: boolean) => setPlaces(list => list.map(x => (x.id === id ? { ...x, liked } : x)));
  const toggleLike = (p: Place) => attempt(() => setLiked(p.id, !p.liked), () => setLiked(p.id, p.liked), () => api.heart(p.id, !p.liked));
  const startOver = () => { setFilters(initialFilters()); setQuery(''); document.getElementById('browse')?.scrollTo(0, 0); };
  const byId = (id: string | null) => places.find(p => p.id === id);

  // --- dates and memories
  const planDate = (place: Place | null = null, existing: CalEvent | null = null) => setSheet({ kind: 'event', existing, mode: 'both', place });
  const editEvent = (e: CalEvent) => (e.memory ? setSheet({ kind: 'memory', entry: e, place: null }) : setSheet({ kind: 'event', existing: e, mode: e.owner, place: null }));
  const markVisited = (e: CalEvent) => {
    if (e.start > hkDay()) return announce('You can mark this visit on ' + dayText(e.start));
    setSheet({ kind: 'memory', entry: e, place: null });
  };
  /** The id of what "Where?" gave back; somewhere new is kept first. */
  const placeIdOf = async (s: Spot | null) => (s ? s.id ?? (await api.addSpot(s)).id : null);
  async function saveEvent(draft: CalEvent, where: Spot | null, existing: CalEvent | null) {
    const d = { ...draft, place: await placeIdOf(where) };
    if (existing) await api.saveEvent(d, existing.photos); else await api.addEvent(d);
    await refresh();
    closeSheet();
    if (!selected && !(existing && calDay >= d.start && calDay <= d.end)) setCalDay(d.start);
    announce(d.place && d.start >= hkDay() ? 'Saved to Calendar and Us' : 'Saved to Calendar');
  }
  async function deleteEvent(e: CalEvent) {
    await api.removeEvent(e.id);
    await refresh();
    animate(() => { setSheet(null); setActiveDate(null); }, 'sheet');
    announce('Event removed');
  }
  async function saveMemory(target: CalEvent | null, where: Spot | null, day: string, memory: Memory) {
    const existed = !!target?.memory;
    const placeId = await placeIdOf(where);
    if (target) {
      if (placeId !== target.place) await api.moveEvent(target.id, placeId);
      await api.saveMemory(target.id, memory, target.memory?.photos ?? []);
    } else await api.addVisit(placeId!, day, memory);
    await refresh();
    closeSheet();
    announce(existed ? 'Memory updated' : 'Saved to Our memories');
  }
  /** "Add where" on a memory: saved right away, and the memory stays open. */
  async function addWhere(e: CalEvent, where: Spot) {
    await api.moveEvent(e.id, await placeIdOf(where));
    const now = (await refresh())?.events.find(x => x.id === e.id);
    if (now) setSheet(s => (s?.kind === 'read' && s.entry.id === e.id ? { kind: 'read', entry: now } : s));
    announce('It’s on our map');
  }
  async function deleteMemory(e: CalEvent) {
    await api.removeMemory(e.id);
    await refresh();
    closeSheet();
    announce('Memory deleted');
  }

  async function skipDate(e: CalEvent) {
    await api.removeMemory(e.id);
    await refresh();
    closeSheet();
    announce('Got it, you didn’t go');
  }

  // "Our places" (from Us): where we've been, one country at a time once there's a second one.
  const album = useMemo(() => memories(events), [events]);
  const outings = useMemo(() => ourPlaces(places, events), [places, events]);
  const latest = outings[0]?.place;
  const inCountries = [...new Set(outings.map(o => o.place.country).filter(c => !!c))] as string[];
  const here = inCountries.length < 2 ? '' : country ?? latest?.country ?? '';   // '' = all of them
  const onMap = useMemo(() => outings.map(o => o.place).filter(p => !here || p.country === here), [outings, here]);
  const visits: VisitsMode | null = visitsMap ? {
    title: here ? countryName(here) : 'Our places',
    countries: inCountries.length < 2 ? [] : [['', 'All'], ...inCountries.map((c): [string, string] => [c, countryName(c)]).sort((a, b) => a[1].localeCompare(b[1]))],
    country: here, onCountry: setCountry,
    count: p => album.filter(e => e.place === p.id).length,
    backTo: visitsMap === 'us' ? 'Us' : 'Places',
    subtitle: p => { const n = album.filter(e => e.place === p.id); return [n.length === 1 ? dayText(n[0].start) : n.length + ' visits', p.area].filter(Boolean).join(' · '); },
    onPick: p => { const last = album.find(e => e.place === p.id); if (last) setSheet({ kind: 'read', entry: last }); },
  } : null;
  // What "Where?" offers: the list, and spots still on one of our dates.
  const ours = useMemo(() => {
    const used = new Set(events.map(e => e.place));
    return places.filter(p => !p.archived && (!p.spot || used.has(p.id)));
  }, [places, events]);

  const atlasVisible = tab === 'map' || !!selected;
  // No connection: a label above the tab bar (on the Map tab, in its list's header instead).
  const offlineText = offline && `Offline · updated ${updatedText(offline.updated)}`;
  const backLabel = tabs.find(t => t[0] === tab)![2];

  return (
    <main className="phone-content">
      {status === 'loading' && <section className="boot" aria-label="Loading Two Pins"><img src="/favicon.svg" alt="" /></section>}
      {typeof status === 'object' && (
        <section className="placeholder">
          <Icon name="pin" />
          <h2>Two Pins</h2>
          <p className="hint">{status.error}</p>
          <button type="button" className="action secondary" onClick={() => { if (status.signIn) signInAgain(); else { setStatus('loading'); refresh(); } }}>
            {status.signIn ? 'Sign in' : 'Try again'}
          </button>
        </section>
      )}
      {status === 'ready' && <div inert={!!sheet} style={{ display: 'contents' }}>
        {/* The tab stays mounted (just hidden) under an open place, so going back is instant and keeps your scroll. */}
        <div className="views" inert={!!selected} style={{ display: 'contents', visibility: selected ? 'hidden' : undefined }}>
        {tab === 'home' && (
          <PlacesView shown={shown} filters={filters} query={query} dark={theme === 'dark'}
            onQuery={q => { setQuery(q); document.getElementById('browse')?.scrollTo(0, 0); }}
            onFilters={setFilters}
            onOpenFilters={anchor => setSheet({ kind: 'filters', anchor })}
            onAdd={() => setSheet({ kind: 'add' })}
            onTheme={() => setAppearance(theme === 'dark' ? 'light' : 'dark')}
            onLike={toggleLike} onOpen={p => openPlace(p)} onClear={startOver}
            museBusy={museBusy} onAskMuse={askMuse}
            onArchive={pl => { setArchived(pl.id, true); announce('Archived. Find it in Filters › Archived'); }}
            onRestore={pl => { setArchived(pl.id, false); announce('Restored to your places'); }}
            onHint={announce}
            onDeleteForever={pl => attempt(() => setPlaces(list => list.filter(x => x.id !== pl.id)), () => setPlaces(list => [...list, pl]),
              async () => { await api.removePlace(pl.id); announce('Deleted for good'); })} />
        )}
        {tab === 'calendar' && (
          <CalendarView events={events} places={places} day={calDay} onDay={setCalDay}
            onAdd={mode => setSheet({ kind: 'event', existing: null, mode, place: null })}
            onEdit={editEvent}
            onOpenPlace={p => openPlace(p, events.find(e => e.place === p.id && calDay >= e.start && calDay <= e.end)?.id ?? null)}
            onReadMemory={e => setSheet({ kind: 'read', entry: e })}
            onReorder={ids => {
              setEvents(list => list.map(e => (ids.includes(e.id) ? { ...e, pos: ids.indexOf(e.id) + 1 } : e)));
              api.orderEvents(ids).catch(() => { announce('Couldn’t save the new order. Try again.'); refresh(); });
            }} />
        )}
        {tab === 'us' && !usPage && (
          <UsView places={places} outings={outings} events={events} notes={notes} anniversary={anniversary} theme={theme}
            startAt={usScroll.current} onAllMemories={() => openUsPage('memories')}
            onSettings={() => openUsPage('settings')}
            onMood={() => setSheet({ kind: 'mood' })}
            onPlanDate={() => planDate()}
            onOpenPlace={(p, dateId) => openPlace(p, dateId ?? null)}
            onJumpDate={e => animate(() => { setCalDay(e.start); setTab('calendar'); }, 'tab')}
            onEditDate={e => setSheet({ kind: 'event', existing: e, mode: 'both', place: null })}
            onVisit={markVisited}
            onAddMemory={() => setSheet({ kind: 'memory', entry: null, place: null })}
            onReadMemory={e => setSheet({ kind: 'read', entry: e })}
            onVisitsMap={() => animate(() => { setCountry(null); setVisitsMap('us'); setTab('map'); }, 'tab')} />
        )}
        {tab === 'us' && usPage === 'memories' && (
          <MemoriesView album={album} onBack={closeUsPage}
            onAdd={() => setSheet({ kind: 'memory', entry: null, place: null })}
            onRead={e => setSheet({ kind: 'read', entry: e })} />
        )}
        {tab === 'us' && usPage === 'settings' && (
          <SettingsView anniversary={anniversary} appearance={appearance} onAppearance={setAppearance}
            onBack={closeUsPage}
            onEditProfile={who => setSheet({ kind: 'profile', who })}
            onAnniversary={() => setSheet({ kind: 'anniversary' })}
            onPrivacy={() => setSheet({ kind: 'privacy' })} onHint={announce} />
        )}
        </div>
        <MapView visible={atlasVisible} warm={warm} overview={tab === 'map'} places={visits ? onMap : toVisit} selected={selected} offline={offlineText}
          backLabel={backLabel} theme={theme} notes={notes} events={events} activeDate={activeDate} visits={visits}
          onOpen={p => openPlace(p)} onClosePlace={closePlace} onBack={() => { if (visitsMap === 'us') backToUs(); else openTab('home'); }}
          onMode={been => { if (been) setCountry(null); setVisitsMap(been ? 'map' : null); }}
          onFilters={() => setSheet({ kind: 'filters', anchor: 'map' })}
          filters={mapFilters} onSetFilters={setFilters}
          onClearFilters={startOver} onLike={toggleLike}
          onViewPhotos={setViewing} onAddPhotos={p => setSheet({ kind: 'placePhotos', place: p })} onLinks={(p, button) => setSheet({ kind: 'links', place: p, button })}
          onStatus={(p, next) => {
            const before = p.status;
            const set = (value: string | undefined) => setPlaces(list => list.map(x => (x.id === p.id ? { ...x, status: value } : x)));
            attempt(() => set(next), () => set(before), () => api.status(p.id, next));
            if (next === 'done') announce('Marked as done');
          }}
          onNote={(p, text) => {
            const note: Note = { placeId: p.id, who: 'me', text, at: new Date().toISOString() };
            setNotes(n => [...n, note]);
            api.note(p.id, text)
              .then(row => setNotes(n => n.map(x => (x === note ? { ...x, id: row.id } : x))))
              .catch(() => { setNotes(n => n.filter(x => x !== note)); announce('Couldn’t save that. Try again.'); });
          }}
          onDeleteNote={note => attempt(() => setNotes(n => n.filter(x => x !== note)), () => setNotes(n => [...n, note]), () => api.removeNote(note.placeId, note.id!))}
          onEdit={p => setSheet({ kind: 'editPlace', place: p })}
          here={geo.here} locating={geo.asking}
          onLocate={() => geo.locate().catch(e => { announce(e.message); return null; })}
          onPlan={(p, existing) => planDate(p, existing)}
          onVisit={markVisited}
          onReadMemory={e => setSheet({ kind: 'read', entry: e })}
          onDelete={async p => {
            try {
              await api.removePlace(p.id);
              closePlace();
              await refresh();
              announce('Place deleted');
            } catch { announce('Couldn’t delete that. Try again.'); }
          }}
          onToast={announce} />
        {!selected && (
          <footer className="nav-zone">
            {offlineText && !toast && tab !== 'map' && <p className="offline" role="status">{offlineText}</p>}
            <Dock tabs={tabs} current={tab} onPick={openTab} />
          </footer>
        )}
      </div>}
      {status === 'ready' && <PullToRefresh onRefresh={refresh} disabled={!!sheet || !!selected} />}
      {status === 'ready' && <EdgeBack enabled={depth > 0} />}
      {toast && <div key={toast.n} role="status" aria-live="polite" id="toast" className={toast.out ? 'out' : undefined}>{toast.msg}</div>}

      <SheetLayers value={tellLayer}>
      {sheet?.kind === 'filters' && (
        <FilterSheet anchor={sheet.anchor} places={saved} filters={filters} query={query}
          onApply={f => { setFilters(f); closeSheet(); document.getElementById('browse')?.scrollTo(0, 0); }} onChange={setFilters} onClose={closeSheet} />
      )}
      {sheet?.kind === 'add' && (
        <AddPlaceSheet places={saved} onClose={closeSheet}
          onSave={async ({ added, merged }) => {
            closeSheet();
            startOver();
            try {
              if (added) {
                await api.add({ name: added.name, area: added.area, category: { Eat: 'restaurant', Do: 'activity', See: 'viewpoint' }[added.kind], price: added.price, currency: added.currency, savedBy: added.savedBy });
                announce('Place added');
              }
              if (merged) {
                const grew = merged.savedBy.length > (places.find(p => p.id === merged.id)?.savedBy.length ?? 0);
                await api.addSavers(merged.id, merged.savedBy);
                announce(grew ? 'Saved by both of you' : 'Already saved');
              }
              await refresh();
            } catch { announce('Couldn’t save that. Try again.'); }
          }} />
      )}
      {sheet?.kind === 'editPlace' && (
        <EditPlaceSheet place={sheet.place} onClose={closeSheet}
          onSave={async changes => { await api.editPlace(sheet.place.id, changes); await refresh(); closeSheet(); announce('Changes saved'); }} />
      )}
      {sheet?.kind === 'placePhotos' && (
        <PlacePhotosSheet place={sheet.place} visits={visitsTo(sheet.place, events)} onView={setViewing} onClose={closeSheet}
          onSave={async changes => {
            await Promise.all(changes.map(c => (c.visit ? api.memoryPhotos(c.visit.id, c.photos, c.were) : api.placePhotos(sheet.place.id, c.photos, c.were))));
            await refresh(); closeSheet(); announce(changes.some(c => c.visit) ? 'Saved to Our memories' : 'Photos saved');
          }} />
      )}
      {sheet?.kind === 'links' && <LinksMenu place={sheet.place} button={sheet.button} closing={!!sheet.closing} onClose={closeMenu} onClosed={() => setSheet(null)} />}
      {sheet?.kind === 'event' && (
        <EventEditor existing={sheet.existing} mode={sheet.mode} place={byId(sheet.existing?.place ?? null) ?? sheet.place} day={calDay} places={ours} start={latest}
          onSave={(d, where) => saveEvent(d, where, sheet.existing)} onDelete={deleteEvent}
          onVisit={markVisited} onViewPhotos={setViewing} onClose={closeSheet} />
      )}
      {sheet?.kind === 'memory' && (
        <MemoryEditor entry={sheet.entry} place={byId(sheet.entry?.place ?? null) ?? sheet.place} places={ours} start={latest} events={events}
          onSave={saveMemory} onDelete={deleteMemory} onViewPhotos={setViewing} onClose={closeSheet} />
      )}
      {sheet?.kind === 'read' && (
        <ReadMemory entry={sheet.entry} place={byId(sheet.entry.place)} places={ours} start={latest} onWhere={where => addWhere(sheet.entry, where)}
          onEdit={() => setSheet({ kind: 'memory', entry: sheet.entry, place: null })} onSkip={() => skipDate(sheet.entry)}
          onViewPhotos={setViewing}
          onViewPlace={selected ? undefined : () => { const p = byId(sheet.entry.place); if (p) openPlace(p); }}
          onClose={closeSheet} />
      )}
      {sheet?.kind === 'profile' && <ProfileEditor who={sheet.who} onClose={closeSheet} onSaved={async () => { await refresh(); closeSheet(); announce('Changes saved'); }} />}
      {sheet?.kind === 'anniversary' && (
        <AnniversaryEditor since={anniversary} onClose={closeSheet}
          onSave={async v => { await api.saveAnniversary(v); await refresh(); closeSheet(); announce(v ? 'Changes saved' : 'Anniversary removed'); }} />
      )}
      {sheet?.kind === 'privacy' && <PrivacySheet onClose={closeSheet} />}
      {sheet?.kind === 'mood' && (
        <MoodSheet current={today(people.me.mood)} onClose={closeSheet}
          onSave={async (emoji, note) => {
            try { await api.setMood(emoji, note); await refresh(); announce(emoji ? 'Mood shared' : 'Mood cleared'); }
            catch { announce('Couldn’t save your mood. Try again.'); }
          }} />
      )}
      </SheetLayers>
      {viewing && <PhotoViewer {...viewing} onClose={() => setViewing(null)} />}
    </main>
  );
}
