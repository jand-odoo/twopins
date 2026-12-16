import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from './components/Icon';
import { PlacesView } from './components/PlacesView';
import { MapView } from './components/MapView';
import { FilterSheet, type FilterAnchor } from './components/FilterSheet';
import { AddPlaceSheet } from './components/AddPlaceSheet';
import { initialFilters, selectPlaces, type Filters, type Note, type Place } from './data/places';
import { api, ApiError, load } from './data/api';

type Tab = 'home' | 'map' | 'calendar' | 'us';
const tabs: [Tab, IconName, string][] = [['home', 'grid', 'Places'], ['map', 'map', 'Map'], ['calendar', 'calendar', 'Calendar'], ['us', 'us', 'Us']];
const tabNames: Record<Tab, string> = { home: 'Places', map: 'Map', calendar: 'Calendar', us: 'Us' };

const themeKey = 'two-pins.theme';
function initialTheme(): 'light' | 'dark' {
  try { const t = localStorage.getItem(themeKey); if (t === 'light' || t === 'dark') return t; } catch { /* private mode */ }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export default function App() {
  const [places, setPlaces] = useState<Place[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | { error: string }>('loading');
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab>('home');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<{ kind: 'filters'; anchor: FilterAnchor } | { kind: 'add' } | null>(null);
  const [theme, setTheme] = useState(initialTheme);
  const [toast, setToast] = useState('');
  const toastTimer = useRef<number>(undefined);
  const browseScroll = useRef(0);

  const shown = useMemo(() => selectPlaces(places, filters, query), [places, filters, query]);
  const selected = places.find(p => p.id === selectedId) ?? null;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    // The iPhone status bar takes its colour from theme-color.
    const color = theme === 'dark' ? '#0e0e11' : '#f7f7f9';
    // Replace the tag rather than edit it: iOS is more willing to repaint the bar for a new one.
    document.querySelectorAll('meta[name=theme-color]').forEach(m => m.remove());
    const meta = Object.assign(document.createElement('meta'), { name: 'theme-color', content: color });
    document.head.appendChild(meta);
    try { localStorage.setItem(themeKey, theme); } catch { /* ignore */ }
  }, [theme]);

  const announce = useCallback((msg: string) => {
    clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = window.setTimeout(() => setToast(''), 2400);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await load();
      setPlaces(data.places); setNotes(data.notes); setStatus('ready');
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

  const browse = () => document.getElementById('browse');
  function openTab(next: Tab) {
    setSelectedId(null);
    setToast('');
    if (next === tab) browse()?.scrollTo(0, 0);
    setTab(next);
  }
  function openPlace(p: Place) {
    if (tab === 'home') browseScroll.current = browse()?.scrollTop ?? 0;
    setToast('');
    setSelectedId(p.id);
  }
  function closePlace() {
    setSelectedId(null);
    if (tab === 'home') requestAnimationFrame(() => browse()?.scrollTo(0, browseScroll.current));
  }
  useEffect(() => {
    if (!selectedId || sheet) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closePlace(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const setLiked = (id: string, liked: boolean) => setPlaces(list => list.map(x => (x.id === id ? { ...x, liked } : x)));
  const toggleLike = (p: Place) => attempt(() => setLiked(p.id, !p.liked), () => setLiked(p.id, p.liked), () => api.heart(p.id, !p.liked));
  const startOver = () => { setFilters(initialFilters()); setQuery(''); browse()?.scrollTo(0, 0); };
  const closeSheet = useCallback(() => setSheet(null), []);
  const atlasVisible = tab === 'map' || !!selected;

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
            onQuery={q => { setQuery(q); browse()?.scrollTo(0, 0); }}
            onFilters={setFilters}
            onOpenFilters={anchor => setSheet({ kind: 'filters', anchor })}
            onAdd={() => setSheet({ kind: 'add' })}
            onTheme={() => setTheme(t => (t === 'dark' ? 'light' : 'dark'))}
            onLike={toggleLike} onOpen={openPlace} onClear={startOver} />
        )}
        {(tab === 'calendar' || tab === 'us') && !selected && (
          <section className="placeholder">
            <Icon name={tab === 'calendar' ? 'calendar' : 'us'} />
            <h2>{tabNames[tab]}</h2>
            <p className="hint">Coming in a later step.</p>
          </section>
        )}
        <MapView visible={atlasVisible} overview={tab === 'map'} places={shown} selected={selected}
          backLabel={tabNames[tab]} theme={theme} notes={notes}
          onOpen={openPlace} onClosePlace={closePlace} onBack={() => openTab('home')}
          onFilters={() => setSheet({ kind: 'filters', anchor: 'refine' })}
          onClearFilters={startOver} onLike={toggleLike}
          onStatus={(p, status) => {
            const before = p.status;
            const set = (value: string | undefined) => setPlaces(list => list.map(x => (x.id === p.id ? { ...x, status: value } : x)));
            attempt(() => set(status), () => set(before), () => api.status(p.id, status));
            if (status === 'done') announce('Marked as done');
          }}
          onNote={(p, text) => {
            const note: Note = { placeId: p.id, who: 'me', text };
            attempt(() => setNotes(n => [...n, note]), () => setNotes(n => n.filter(x => x !== note)), () => api.note(p.id, text));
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
      {toast && <div role="status" aria-live="polite" id="toast">{toast}</div>}
      {sheet?.kind === 'filters' && (
        <FilterSheet anchor={sheet.anchor} places={places} filters={filters} query={query}
          onApply={f => { setFilters(f); setSheet(null); browse()?.scrollTo(0, 0); }} onClose={closeSheet} />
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
    </main>
  );
}
