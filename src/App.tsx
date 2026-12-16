import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from './components/Icon';
import { PlacesView } from './components/PlacesView';
import { MapView, type VisitsMode } from './components/MapView';
import { FilterSheet, type FilterAnchor } from './components/FilterSheet';
import { AddPlaceSheet } from './components/AddPlaceSheet';
import { EditPlaceSheet } from './components/EditPlaceSheet';
import { PullToRefresh } from './components/PullToRefresh';
import { CalendarView } from './components/CalendarView';
import { EventEditor } from './components/EventEditor';
import { MemoryEditor, ReadMemory } from './components/MemorySheets';
import { UsView } from './components/UsView';
import { AnniversaryEditor, PrivacySheet, ProfileEditor, SettingsView, type Appearance } from './components/SettingsView';
import { initialFilters, selectPlaces, type Filters, type Note, type Person, type Place } from './data/places';
import { dayText, hkDay, memories, type CalEvent, type Memory, type Owner } from './data/days';
import { api, ApiError, load } from './data/api';
import { useLocation } from './data/location';

type Tab = 'home' | 'map' | 'calendar' | 'us';
const tabs: [Tab, IconName, string][] = [['home', 'grid', 'Places'], ['map', 'map', 'Map'], ['calendar', 'calendar', 'Calendar'], ['us', 'us', 'Us']];
const tabNames: Record<Tab, string> = { home: 'Places', map: 'Map', calendar: 'Calendar', us: 'Us' };

type SheetState =
  | { kind: 'filters'; anchor: FilterAnchor }
  | { kind: 'add' }
  | { kind: 'editPlace'; place: Place }
  | { kind: 'event'; existing: CalEvent | null; mode: Owner; place: Place | null }
  | { kind: 'memory'; entry: CalEvent | null; place: Place | null }
  | { kind: 'read'; entry: CalEvent }
  | { kind: 'profile'; who: Person }
  | { kind: 'anniversary' }
  | { kind: 'privacy' };

const themeKey = 'two-pins.theme';
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
function initialAppearance(): Appearance {
  try { const t = localStorage.getItem(themeKey); if (t === 'light' || t === 'dark' || t === 'system') return t; } catch { /* private mode */ }
  return 'system';
}

export default function App() {
  const [places, setPlaces] = useState<Place[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [anniversary, setAnniversary] = useState('');
  const [status, setStatus] = useState<'loading' | 'ready' | { error: string }>('loading');
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab>('home');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeDate, setActiveDate] = useState<string | null>(null);
  const [calDay, setCalDay] = useState(hkDay);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [visitsMap, setVisitsMap] = useState(false);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [appearance, setAppearance] = useState(initialAppearance);
  const [systemDark, setSystemDark] = useState(darkQuery.matches);
  const [toast, setToast] = useState('');
  const toastTimer = useRef<number>(undefined);
  const scrollMemo = useRef(0);
  const geo = useLocation();

  const theme: 'light' | 'dark' = appearance === 'system' ? (systemDark ? 'dark' : 'light') : appearance;
  const shown = useMemo(() => selectPlaces(places, filters, query), [places, filters, query]);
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

  const announce = useCallback((msg: string) => {
    clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = window.setTimeout(() => setToast(''), 2400);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await load();
      setPlaces(data.places); setNotes(data.notes); setEvents(data.events); setAnniversary(data.anniversary); setStatus('ready');
    } catch (e) {
      setStatus({ error: e instanceof ApiError && e.status === 403 ? 'This account isn’t on the list for Two Pins.'
        : e instanceof ApiError && e.status === 401 ? 'Please sign in again.' : 'Couldn’t load your places. Check your connection and try again.' });
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  // Pick up the other person's changes when the app comes back to the front.
  useEffect(() => {
    const onShow = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [refresh]);
  // Optimistic change: show it now, undo it if the server says no.
  async function attempt(change: () => void, undo: () => void, request: () => Promise<unknown>) {
    change();
    try { await request(); } catch { undo(); announce('Couldn’t save that. Try again.'); }
  }

  const scroller = () => document.getElementById(tab === 'us' ? 'together' : tab === 'calendar' ? 'agendaList' : 'browse');
  function openTab(next: Tab) {
    setSelectedId(null); setActiveDate(null); setToast('');
    if (next !== 'map') setVisitsMap(false);
    if (next === 'us' && settingsOpen) { setSettingsOpen(false); return; }
    setSettingsOpen(false);
    if (next === tab) {
      if (next === 'map' && visitsMap) setVisitsMap(false);
      else if (next === 'calendar') setCalDay(hkDay());
      else scroller()?.scrollTo(0, 0);
    }
    setTab(next);
  }
  function openPlace(p: Place, dateId: string | null = null) {
    scrollMemo.current = scroller()?.scrollTop ?? 0;
    setToast(''); setSheet(null);
    setActiveDate(dateId);
    setSelectedId(p.id);
  }
  function closePlace() {
    setSelectedId(null); setActiveDate(null);
    requestAnimationFrame(() => scroller()?.scrollTo(0, scrollMemo.current));
  }
  useEffect(() => {
    if (!sheet && (selectedId || settingsOpen)) {
      const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (selectedId) closePlace(); else setSettingsOpen(false); } };
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    }
  });

  const setLiked = (id: string, liked: boolean) => setPlaces(list => list.map(x => (x.id === id ? { ...x, liked } : x)));
  const toggleLike = (p: Place) => attempt(() => setLiked(p.id, !p.liked), () => setLiked(p.id, p.liked), () => api.heart(p.id, !p.liked));
  const startOver = () => { setFilters(initialFilters()); setQuery(''); document.getElementById('browse')?.scrollTo(0, 0); };
  const closeSheet = useCallback(() => setSheet(null), []);
  const byId = (id: string | null) => places.find(p => p.id === id);

  // --- dates and memories
  const planDate = (place: Place | null = null, existing: CalEvent | null = null) => setSheet({ kind: 'event', existing, mode: 'both', place });
  const editEvent = (e: CalEvent) => (e.memory ? setSheet({ kind: 'memory', entry: e, place: null }) : setSheet({ kind: 'event', existing: e, mode: e.owner, place: null }));
  const markVisited = (e: CalEvent) => {
    if (e.start > hkDay()) return announce('You can mark this visit on ' + dayText(e.start));
    setSheet({ kind: 'memory', entry: e, place: null });
  };
  async function saveEvent(d: CalEvent, existing: CalEvent | null) {
    if (existing) await api.saveEvent(d); else await api.addEvent(d);
    await refresh();
    setSheet(null);
    if (!selected && !(existing && calDay >= d.start && calDay <= d.end)) setCalDay(d.start);
    announce(d.place && d.start >= hkDay() ? 'Saved to Calendar and Us' : 'Saved to Calendar');
  }
  async function deleteEvent(e: CalEvent) {
    await api.removeEvent(e.id);
    await refresh();
    setSheet(null); setActiveDate(null);
    announce('Event removed');
  }
  async function saveMemory(target: CalEvent | null, placeId: string, day: string, memory: Memory) {
    const existed = !!target?.memory;
    if (target) await api.saveMemory(target.id, memory); else await api.addVisit(placeId, day, memory);
    await refresh();
    setSheet(null);
    announce(existed ? 'Memory updated' : 'Saved to Our memories');
  }
  async function deleteMemory(e: CalEvent) {
    await api.removeMemory(e.id);
    await refresh();
    setSheet(null);
    announce('Memory deleted');
  }

  // Visits map: places we've been to, from Us · Our Hong Kong.
  const album = memories(events);
  const visitedPlaces = [...new Set(album.map(e => byId(e.place)).filter((p): p is Place => !!p && p.lat != null))];
  const visits: VisitsMode | null = visitsMap ? {
    subtitle: p => { const n = album.filter(e => e.place === p.id); return (n.length === 1 ? dayText(n[0].start) : n.length + ' visits') + ' · ' + p.area; },
    onPick: p => { const latest = album.find(e => e.place === p.id); if (latest) setSheet({ kind: 'read', entry: latest }); },
    onExit: () => { setVisitsMap(false); setTab('us'); },
  } : null;

  const atlasVisible = tab === 'map' || !!selected;
  const backLabel = tabNames[tab];

  return (
    <main className="phone-content">
      {typeof status === 'object' && (
        <section className="placeholder">
          <Icon name="pin" />
          <h2>Two Pins</h2>
          <p className="hint">{status.error}</p>
          <button type="button" className="action secondary" onClick={() => { setStatus('loading'); status.error.includes('sign in') ? location.reload() : refresh(); }}>Try again</button>
        </section>
      )}
      {status === 'ready' && <div inert={!!sheet} style={{ display: 'contents' }}>
        {tab === 'home' && !selected && (
          <PlacesView shown={shown} filters={filters} query={query} dark={theme === 'dark'}
            onQuery={q => { setQuery(q); document.getElementById('browse')?.scrollTo(0, 0); }}
            onFilters={setFilters}
            onOpenFilters={anchor => setSheet({ kind: 'filters', anchor })}
            onAdd={() => setSheet({ kind: 'add' })}
            onTheme={() => setAppearance(theme === 'dark' ? 'light' : 'dark')}
            onLike={toggleLike} onOpen={p => openPlace(p)} onClear={startOver} />
        )}
        {tab === 'calendar' && !selected && (
          <CalendarView events={events} places={places} day={calDay} onDay={setCalDay}
            onAdd={mode => setSheet({ kind: 'event', existing: null, mode, place: null })}
            onEdit={editEvent}
            onOpenPlace={p => openPlace(p, events.find(e => e.place === p.id && calDay >= e.start && calDay <= e.end)?.id ?? null)}
            onReadMemory={e => setSheet({ kind: 'read', entry: e })} />
        )}
        {tab === 'us' && !selected && !settingsOpen && (
          <UsView places={places} events={events} notes={notes} anniversary={anniversary} theme={theme}
            onSettings={() => setSettingsOpen(true)}
            onPlanDate={() => planDate()}
            onOpenPlace={(p, dateId) => openPlace(p, dateId ?? null)}
            onJumpDate={e => { setCalDay(e.start); setTab('calendar'); }}
            onEditDate={e => setSheet({ kind: 'event', existing: e, mode: 'both', place: null })}
            onVisit={markVisited}
            onAddMemory={() => setSheet({ kind: 'memory', entry: null, place: null })}
            onReadMemory={e => setSheet({ kind: 'read', entry: e })}
            onVisitsMap={() => { setVisitsMap(true); setTab('map'); }} />
        )}
        {tab === 'us' && !selected && settingsOpen && (
          <SettingsView anniversary={anniversary} appearance={appearance} onAppearance={setAppearance}
            onBack={() => setSettingsOpen(false)}
            onEditProfile={who => setSheet({ kind: 'profile', who })}
            onAnniversary={() => setSheet({ kind: 'anniversary' })}
            onPrivacy={() => setSheet({ kind: 'privacy' })} />
        )}
        <MapView visible={atlasVisible} overview={tab === 'map'} places={visits ? visitedPlaces : shown} selected={selected}
          backLabel={backLabel} theme={theme} notes={notes} events={events} activeDate={activeDate} visits={visits}
          onOpen={p => openPlace(p)} onClosePlace={closePlace} onBack={() => { if (visitsMap) setVisitsMap(false); else openTab('home'); }}
          onFilters={() => setSheet({ kind: 'filters', anchor: 'refine' })}
          onClearFilters={startOver} onLike={toggleLike}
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
            <nav className="dock" aria-label="Main">
              {tabs.map(([key, icon, label]) => (
                <button key={key} type="button" className="tab" id={key} aria-current={tab === key ? 'page' : undefined} onClick={() => openTab(key)}>
                  <Icon name={icon} /><span>{label}</span>
                </button>
              ))}
            </nav>
          </footer>
        )}
      </div>}
      {status === 'ready' && <PullToRefresh onRefresh={refresh} disabled={!!sheet || !!selected} />}
      {toast && <div role="status" aria-live="polite" id="toast">{toast}</div>}

      {sheet?.kind === 'filters' && (
        <FilterSheet anchor={sheet.anchor} places={places} filters={filters} query={query}
          onApply={f => { setFilters(f); setSheet(null); document.getElementById('browse')?.scrollTo(0, 0); }} onClose={closeSheet} />
      )}
      {sheet?.kind === 'add' && (
        <AddPlaceSheet places={places} onClose={closeSheet}
          onSave={async ({ added, merged }) => {
            setSheet(null);
            startOver();
            try {
              if (added) {
                await api.add({ name: added.name, area: added.area, category: { Eat: 'restaurant', Do: 'activity', See: 'viewpoint' }[added.kind], price: added.price, savedBy: added.savedBy });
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
          onSave={async changes => { await api.editPlace(sheet.place.id, changes); await refresh(); setSheet(null); announce('Changes saved'); }} />
      )}
      {sheet?.kind === 'event' && (
        <EventEditor existing={sheet.existing} mode={sheet.mode} place={sheet.place} day={calDay} places={places} events={events}
          onSave={d => saveEvent(d, sheet.existing)} onDelete={deleteEvent}
          onVisit={markVisited} onClose={closeSheet} />
      )}
      {sheet?.kind === 'memory' && (
        <MemoryEditor entry={sheet.entry} place={sheet.place} places={places} events={events}
          onSave={saveMemory} onDelete={deleteMemory} onClose={closeSheet} />
      )}
      {sheet?.kind === 'read' && (
        <ReadMemory entry={sheet.entry} place={byId(sheet.entry.place)}
          onEdit={() => setSheet({ kind: 'memory', entry: sheet.entry, place: null })}
          onViewPlace={selected ? undefined : () => { const p = byId(sheet.entry.place); if (p) { setVisitsMap(false); openPlace(p); } }}
          onClose={closeSheet} />
      )}
      {sheet?.kind === 'profile' && <ProfileEditor who={sheet.who} onClose={closeSheet} onSaved={async () => { await refresh(); setSheet(null); announce('Changes saved'); }} />}
      {sheet?.kind === 'anniversary' && (
        <AnniversaryEditor since={anniversary} onClose={closeSheet}
          onSave={async v => { await api.saveAnniversary(v); await refresh(); setSheet(null); announce(v ? 'Changes saved' : 'Anniversary removed'); }} />
      )}
      {sheet?.kind === 'privacy' && <PrivacySheet onClose={closeSheet} />}
    </main>
  );
}
