import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Map as MapLibre } from 'maplibre-gl';
import { Icon, type IconName } from './Icon';
import { mapStyle } from '../map/style';
import { api, ApiError, type Found } from '../data/api';
import type { Place, Spot } from '../data/places';

/** "Where?" on a date, memory or place: what's picked (tap to change, × to clear), or a tap to pick. */
export function WhereField({ label, spot, empty, hint, line, onOpen, onClear }: {
  label?: string; spot: Spot | null; empty: string; hint?: string; line?: string; onOpen: () => void; onClear?: () => void;
}) {
  const below = spot ? line ?? [spot.area, 'Tap to change'].filter(Boolean).join(' · ') : hint;
  return (
    <div className="od-field">
      {label && <span className="where-label">{label}</span>}
      <div className="where-field">
        <button type="button" className="when-field" aria-label={spot ? `${label ?? 'Where'}: ${spot.name}. Change it` : undefined} onClick={onOpen}>
          <Icon name="pin" /><span className="od-fill where-text"><b>{spot?.name ?? empty}</b>{below && <small>{below}</small>}</span>
          {!(spot && onClear) && <Icon name="right" />}
        </button>
        {spot && onClear && <button type="button" className="where-clear" aria-label="Clear the place" onClick={onClear}><Icon name="close" /></button>}
      </div>
    </div>
  );
}

export type Step = 'form' | 'search' | 'pin';

/** The pages "Where?" opens inside a sheet. Spread `sheet` on the Sheet and show `page` in place of the form while there is one. */
export function useWhere({ places, start, askName = true, onPick }: {
  places: Place[];            // ours, to search first (none when setting a place's own location)
  start?: { lat?: number; lng?: number } | null; // where the pin map opens
  askName?: boolean; onPick: (s: Spot) => void;
}) {
  const [step, setStep] = useState<Step>('form');
  const [query, setQuery] = useState('');
  const pick = (s: Spot) => { setStep('form'); setQuery(''); onPick(s); };
  const page: ReactNode = step === 'search' ? <Search places={places} query={query} onQuery={setQuery} onPick={pick} onDrop={() => setStep('pin')} />
    : step === 'pin' ? <DropPin start={start} name={query} askName={askName} onPick={pick} /> : null;
  return {
    open: () => setStep('search'), page,
    sheet: { layer: step === 'form' ? 0 : step === 'search' ? 1 : 2, onBack: () => setStep(step === 'pin' ? 'search' : 'form') },
    title: step === 'search' ? 'Where?' : 'Drop a pin',
  };
}

function Row({ icon, name, line, busy, disabled, onClick }: { icon: IconName; name: string; line: string; busy?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="where-row" aria-busy={busy} disabled={disabled} onClick={onClick}>
      <span className="where-icon"><Icon name={icon} /></span>
      <span className="where-text od-fill"><b className="od-truncate">{name}</b>{line && <small className="od-truncate">{line}</small>}</span>
    </button>
  );
}

function Search({ places, query, onQuery, onPick, onDrop }: { places: Place[]; query: string; onQuery: (q: string) => void; onPick: (s: Spot) => void; onDrop: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [session, setSession] = useState(() => crypto.randomUUID() as string); // one search, from the first letter to the pick
  const [found, setFound] = useState<{ q: string; list: Found[]; error?: string }>({ q: '', list: [] });
  const [opening, setOpening] = useState('');
  const [error, setError] = useState('');
  const q = query.trim(), asking = q.length > 1;
  useLayoutEffect(() => { input.current?.focus({ preventScroll: true }); }, []);

  useEffect(() => {
    if (!asking) return;
    let stale = false;
    const t = setTimeout(() => {
      api.where(q, session)
        .then(r => { if (!stale) setFound({ q, list: r.found }); })
        .catch(e => { if (!stale) setFound({ q, list: [], error: e instanceof ApiError && e.status === 429 ? 'That’s enough searching for today. You can still drop a pin.' : 'Couldn’t search Google Maps. You can still drop a pin.' }); });
    }, 300);
    return () => { stale = true; clearTimeout(t); };
  }, [q, asking, session]);

  const words = q.toLowerCase();
  const ours = places.filter(p => [p.name, p.area, p.address].join(' ').toLowerCase().includes(words)).slice(0, q ? 5 : undefined);
  const shown = asking ? found.list.filter(f => !ours.some(p => p.googleId === f.google_id)) : [];
  const waiting = asking && found.q !== q;

  async function open(f: Found) {
    const known = places.find(p => p.googleId === f.google_id);
    if (known) return onPick(known);
    setOpening(f.google_id); setError('');
    try {
      const d = await api.whereDetails(f.google_id, session);
      onPick({ name: d.name || f.name, area: d.area, address: d.address, country: d.country, lat: d.lat, lng: d.lng, googleId: d.google_id });
    } catch { setError('Couldn’t get that place. Try again.'); setOpening(''); setSession(crypto.randomUUID()); }
  }

  return (
    <div className="calendar-form where-page">
      <label className="where-search">
        <Icon name="search" />
        <input ref={input} type="text" enterKeyHint="search" autoComplete="off" autoCorrect="off" maxLength={100} aria-label="Search for a place" placeholder="Search for a place" value={query}
          onChange={e => { onQuery(e.target.value); setError(''); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        {query && <button type="button" aria-label="Clear the search" onClick={() => { onQuery(''); input.current?.focus(); }}><Icon name="close" /></button>}
      </label>
      {/* Scrolling the results puts the keyboard away. */}
      <div className="where-results" onTouchMove={() => input.current?.blur()}>
        {ours.length > 0 && <section aria-label="Our places"><h3>Our places</h3>{ours.map(p => <Row key={p.id} icon="heart" name={p.name} line={p.area} disabled={!!opening} onClick={() => onPick(p)} />)}</section>}
        {asking && (
          <section aria-label="Google Maps" aria-busy={waiting}>
            <h3>Google Maps</h3>
            {shown.map(f => <Row key={f.google_id} icon="pin" name={f.name} line={f.line} busy={opening === f.google_id} disabled={!!opening} onClick={() => open(f)} />)}
            {!shown.length && <p className="hint">{waiting ? 'Searching…' : found.error ?? (found.list.length ? 'Nothing else found' : 'Nothing found')}</p>}
          </section>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="action secondary" onClick={onDrop}><Icon name="map" />Drop a pin on the map</button>
      </div>
    </div>
  );
}

const HONG_KONG = { lat: 22.2955, lng: 114.17 };

function DropPin({ start, name: typed, askName, onPick }: { start?: { lat?: number; lng?: number } | null; name: string; askName: boolean; onPick: (s: Spot) => void }) {
  const box = useRef<HTMLDivElement>(null), map = useRef<MapLibre>(null);
  const [name, setName] = useState(typed.trim().slice(0, 80));
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const build = useEffectEvent((maplibregl: typeof import('../map/loadMap').default, container: HTMLElement) => {
    const at = start?.lat != null && start.lng != null ? { lat: start.lat, lng: start.lng } : null, c = at ?? HONG_KONG;
    const m = new maplibregl.Map({
      container, style: mapStyle(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'), center: [c.lng, c.lat], zoom: at ? 15 : 11,
      attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false,
    });
    m.touchZoomRotate.disableRotation();
    return m;
  });
  useEffect(() => {
    let gone = false;
    import('../map/loadMap').then(({ default: maplibregl }) => {
      if (gone || !box.current) return;
      map.current = build(maplibregl, box.current);
      setReady(true);
    }).catch(() => setError('Couldn’t load the map. Check your connection.'));
    return () => { gone = true; map.current?.remove(); map.current = null; };
  }, []);
  function use() {
    if (askName && !name.trim()) return setError('Give this spot a name.');
    const { lat, lng } = map.current!.getCenter().wrap();
    onPick({ name: askName ? name.trim() : 'Pin on the map', area: '', lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });
  }
  return (
    <div className="calendar-form where-page">
      <div className="pin-map" data-no-drag>
        <div ref={box} role="application" aria-label="Map. Move it to put the pin on the spot" />
        <span className="pin-map-pin" aria-hidden="true"><Icon name="pin" /></span>
        <small>© <a href="https://openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></small>
      </div>
      <p className="hint pin-hint">Move the map to put the pin on the spot</p>
      {askName && (
        <label className="od-field">Name this spot
          <input type="text" id="spotName" maxLength={80} placeholder="Our bench" value={name} onChange={e => { setName(e.target.value); setError(''); }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }} />
        </label>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="action primary" disabled={!ready} onClick={use}>Use this spot</button>
    </div>
  );
}
