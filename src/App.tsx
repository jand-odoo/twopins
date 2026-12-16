import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from './components/Icon';
import { PlacesView } from './components/PlacesView';
import { MapView } from './components/MapView';
import { FilterSheet, type FilterAnchor } from './components/FilterSheet';
import { AddPlaceSheet } from './components/AddPlaceSheet';
import { initialFilters, sampleNotes, samplePlaces, selectPlaces, type Filters, type Note, type Place } from './data/places';

type Tab = 'home' | 'map' | 'calendar' | 'us';
const tabs: [Tab, IconName, string][] = [['home', 'grid', 'Places'], ['map', 'map', 'Map'], ['calendar', 'calendar', 'Calendar'], ['us', 'us', 'Us']];
const tabNames: Record<Tab, string> = { home: 'Places', map: 'Map', calendar: 'Calendar', us: 'Us' };

const themeKey = 'two-pins.theme';
function initialTheme(): 'light' | 'dark' {
  try { const t = localStorage.getItem(themeKey); if (t === 'light' || t === 'dark') return t; } catch { /* private mode */ }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export default function App() {
  const [places, setPlaces] = useState<Place[]>(samplePlaces);
  const [notes, setNotes] = useState<Note[]>(sampleNotes);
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
    // The iPhone status bar takes this colour; set both so a manual toggle wins over the system theme.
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

  const toggleLike = (p: Place) => setPlaces(list => list.map(x => (x.id === p.id ? { ...x, liked: !x.liked } : x)));
  const startOver = () => { setFilters(initialFilters()); setQuery(''); browse()?.scrollTo(0, 0); };
  const closeSheet = useCallback(() => setSheet(null), []);
  const atlasVisible = tab === 'map' || !!selected;

  return (
    <main className="phone-content">
      <div inert={!!sheet} style={{ display: 'contents' }}>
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
          onNote={(p, text) => setNotes(n => [...n, { placeId: p.id, who: 'me', text }])}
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
      </div>
      {toast && <div role="status" aria-live="polite" id="toast">{toast}</div>}
      {sheet?.kind === 'filters' && (
        <FilterSheet anchor={sheet.anchor} places={places} filters={filters} query={query}
          onApply={f => { setFilters(f); setSheet(null); browse()?.scrollTo(0, 0); }} onClose={closeSheet} />
      )}
      {sheet?.kind === 'add' && (
        <AddPlaceSheet places={places} onClose={closeSheet}
          onSave={({ added, merged }) => {
            setSheet(null);
            startOver();
            if (added) { setPlaces(list => [added, ...list]); announce('Place added'); }
            if (merged) {
              const grew = merged.savedBy.length > (places.find(p => p.id === merged.id)?.savedBy.length ?? 0);
              setPlaces(list => list.map(p => (p.id === merged.id ? merged : p)));
              announce(grew ? 'Saved by both of you' : 'Already saved');
            }
          }} />
      )}
    </main>
  );
}
