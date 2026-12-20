import { Icon, type IconName } from './Icon';
import { people, type Place } from '../data/places';
import { smallPhoto } from '../data/days';

export function Photo({ place, icon = 'pin' }: { place: Place; icon?: IconName }) {
  if (!place.picture) return <span className="empty-photo"><Icon name={icon} /></span>;
  const { src, width, height, alt } = place.picture;
  return <img className="od-media od-media-cover" width={width} height={height} alt={alt} src={smallPhoto(src)} loading="lazy" decoding="async" />;
}

export const savers = (p: Place) => (p.savedBy.length ? p.savedBy : (['me'] as const));
export const savedText = (p: Place) => {
  const ids = savers(p);
  return ids.length === 2 ? 'Saved by both of you' : 'Saved by ' + people[ids[0]].name;
};

export function Initials({ place }: { place: Place }) {
  return (
    <span className="saved-people" aria-hidden="true">
      {savers(place).map(key => (
        <span key={key} className="saved-initial" data-double={Array.from(people[key].initial).length > 1} data-person={key}>{people[key].initial}</span>
      ))}
    </span>
  );
}

export function PlaceRow({ place, subtitle, icon, onOpen }: { place: Place; subtitle: string; icon?: IconName; onOpen: () => void }) {
  return (
    <button type="button" className="place-row od-row" onClick={onOpen}>
      <span className="mini"><Photo place={place} icon={icon} /></span>
      <span className="od-field od-fill"><span className="title od-truncate">{place.name}</span><span className="hint od-truncate">{subtitle}</span></span>
      <Icon name="right" />
    </button>
  );
}
