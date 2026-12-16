import { useState } from 'react';
import { Icon } from './Icon';
import { Initials, Photo, savedText } from './bits';
import { daysLeft, expiringSoon, initialFilters, money, type Filters, type Place } from '../data/places';

// Badge text: the deal, plus how long is left once an offer is ending within 14 days.
function endsLabel(p: Place) {
  if (!expiringSoon(p)) return p.deal;
  const d = daysLeft(p)!, left = d === 0 ? 'Ends today' : d === 1 ? '1 day left' : `${d} days left`;
  return p.deal ? `${p.deal} · ${d}d` : left; // short, so it clears the heart button
}

interface Props {
  shown: Place[];
  filters: Filters;
  query: string;
  dark: boolean;
  onQuery: (q: string) => void;
  onFilters: (f: Filters) => void;
  onOpenFilters: (anchor: 'refine' | 'area' | 'budget') => void;
  onAdd: () => void;
  onTheme: () => void;
  onLike: (p: Place) => void;
  onOpen: (p: Place) => void;
  onClear: () => void;
}

export function PlacesView(p: Props) {
  const init = initialFilters();
  const areaOn = p.filters.area !== init.area, budgetOn = p.filters.budget !== init.budget;
  const refineOn = p.filters.liked || p.filters.kind !== 'All' || p.filters.mood !== 'Any' || p.filters.status !== init.status || p.filters.expiring;
  const [beat, setBeat] = useState<string | null>(null);
  const themeLabel = p.dark ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <div className="od-scroll" id="browse">
      <header className="top od-row">
        <h1 className="brand od-row">
          <svg width="36" height="36" viewBox="0 0 48 32" fill="currentColor" aria-hidden="true" focusable="false">
            <defs>
              <path id="pushpin" d="M-5.4-2.6H5.4a2.6 2.6 0 0 1 0 5.2h-.9v4.5L8 11.6a1.5 1.5 0 0 1-1.2 2.4H2.2L1.3 25 0 26.825-1.3 25-2.2 14h-4.6A1.5 1.5 0 0 1-8 11.6l3.5-4.5V2.6h-.9a2.6 2.6 0 0 1 0-5.2Z" />
            </defs>
            <use href="#pushpin" transform="translate(9 8) rotate(-34)" />
            <use href="#pushpin" transform="translate(39 8) rotate(34)" />
          </svg>
          <span className="brand-name">Two Pins</span>
        </h1>
        <div className="header-tools od-row od-fixed">
          <button type="button" className="round" id="theme" aria-label={themeLabel} title={themeLabel} onClick={p.onTheme}><Icon name={p.dark ? 'sun' : 'moon'} /></button>
          <button type="button" id="add" className="round primary" aria-label="Add a place" onClick={p.onAdd}><Icon name="plus" /></button>
        </div>
      </header>
      <div className="od-row searchline">
        <label className="searchbox od-row od-fill">
          <Icon name="search" />
          <input type="search" aria-label="Search places" id="search" placeholder="Search places" autoComplete="off" value={p.query} onChange={e => p.onQuery(e.target.value)} />
        </label>
        <button type="button" className={'round od-fixed' + (refineOn ? ' active' : '')} id="refine" aria-label="All filters" onClick={() => p.onOpenFilters('refine')}><Icon name="sliders" /></button>
      </div>
      <div className="filters" aria-label="Quick filters">
        <button className="chip" type="button" id="area" aria-pressed={areaOn} onClick={() => p.onOpenFilters('area')}><Icon name="pin" /><span className="od-truncate">{p.filters.area}</span><span className="arrow" data-icon><Icon name="chevron" /></span></button>
        <button className="chip" type="button" id="budget" aria-pressed={budgetOn} onClick={() => p.onOpenFilters('budget')}><Icon name="wallet" /><span className="od-truncate">{budgetOn ? p.filters.budget : 'Budget'}</span><span className="arrow" data-icon><Icon name="chevron" /></span></button>
        <button className="chip" type="button" id="promo" aria-pressed={p.filters.deals} onClick={() => p.onFilters({ ...p.filters, deals: !p.filters.deals })}><Icon name="tag" />Deals</button>
      </div>
      {p.shown.length > 0 ? (
        <section className="od-grid" id="places" aria-label="Saved places">
          {p.shown.map(place => (
            <article className="place" key={place.id}>
              <button type="button" className="od-tile open" aria-label={`View ${place.name}. ${savedText(place)}`} onClick={() => p.onOpen(place)}>
                <span className="shot">
                  <Photo place={place} />
                  {(place.deal || expiringSoon(place)) && (
                    <span className="badge od-nowrap"><Icon name={place.deal ? 'tag' : 'clock'} />{endsLabel(place)}</span>
                  )}
                  {money(place) && <span className="cost od-nowrap">{money(place)}</span>}
                  <Initials place={place} />
                </span>
                <span className="od-field caption">
                  <span className="title od-truncate">{place.name}</span>
                  <span className="location"><Icon name="pin" /><span className="od-truncate">{place.area}</span></span>
                </span>
              </button>
              <button type="button" className={'heart' + (beat === place.id ? ' beat' : '')} aria-pressed={place.liked} aria-label={`Like ${place.name}`}
                onClick={() => { setBeat(place.liked ? null : place.id); p.onLike(place); }}>
                <Icon name="heart" />
              </button>
            </article>
          ))}
        </section>
      ) : (
        <section className="od-stack" id="empty">
          <h2>No matching places</h2>
          <p className="hint">Try a different search or clear your filters.</p>
          <button type="button" className="action secondary" id="clear" onClick={p.onClear}>Clear all</button>
        </section>
      )}
    </div>
  );
}
