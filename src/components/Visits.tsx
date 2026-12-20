import { useState } from 'react';
import { Icon } from './Icon';
import { Ratings } from './MemorySheets';
import { dayText, photoUrl, smallPhoto, type CalEvent } from '../data/days';
import type { Place } from '../data/places';

const SHOWN = 3; // the rest are behind "See all"

/** "Our visits" on a place's page, latest first: each one opens its memory. Adding photos puts them in one of these. */
export function PlaceVisits({ place, visits, onRead, onAdd }: { place: Place; visits: CalEvent[]; onRead: (e: CalEvent) => void; onAdd: () => void }) {
  const [all, setAll] = useState(false);
  return (
    <section className="place-visits" aria-label="Our visits">
      <div className="od-row"><h3 className="od-fill">{visits.length > 1 ? 'Our visits' : 'Our visit'}</h3>
        <button type="button" className="us-text" id="addPlacePhotos" onClick={onAdd}><Icon name="plus" />Add photos</button></div>
      {(all ? visits : visits.slice(0, SHOWN)).map(e => {
        const { note, ratings, photos: [photo, ...more] } = e.memory!;
        const line = [e.title === place.name ? '' : e.title, note].filter(Boolean).join(' · ');
        return (
          <button key={e.id} type="button" className="visit-row od-row" onClick={() => onRead(e)}>
            {photo && <span className="mini"><img className="od-media od-media-cover" alt="" src={smallPhoto(photoUrl(photo))} loading="lazy" decoding="async" />{more.length > 0 && <span className="shot-more" aria-label={`and ${more.length} more`}>+{more.length}</span>}</span>}
            <span className="od-field od-fill">
              <span className="title od-truncate">{dayText(e.start)}</span>
              {line ? <span className="hint od-truncate">{line}</span> : ratings.me || ratings.partner ? <Ratings ratings={ratings} /> : <span className="hint">Add photos or a note</span>}
            </span>
            <Icon name="right" />
          </button>
        );
      })}
      {!all && visits.length > SHOWN && <button type="button" className="us-text" onClick={() => setAll(true)}>See all {visits.length} visits</button>}
    </section>
  );
}
