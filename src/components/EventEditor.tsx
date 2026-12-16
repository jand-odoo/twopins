import { useMemo, useRef, useState } from 'react';
import { Sheet } from './Sheet';
import { Icon } from './Icon';
import type { Place } from '../data/places';
import {
  compactPartner, endAt, eventWhen, hkDay, isOuting, overlaps, ownerName, shortDate, startAt, type CalEvent, type Owner,
} from '../data/days';

export function OwnerMark({ who }: { who: Owner }) {
  return <i className="mark" aria-hidden="true" data-person={who}>{who === 'both' && <Icon name="heart" />}</i>;
}

interface Props {
  existing: CalEvent | null;
  mode: Owner;                  // 'both' opens it as "Plan a date"
  place?: Place | null;         // pre-linked place (from a place's detail)
  day: string;                  // default start day
  places: Place[];
  events: CalEvent[];
  onSave: (e: CalEvent) => Promise<void>;
  onDelete: (e: CalEvent) => Promise<void>;
  onVisit: (e: CalEvent) => void;
  onClose: () => void;
}

// Add or edit a calendar entry: someone's busy time, or a date together (from the prototype's eventEditor).
export function EventEditor({ existing, mode, place, day, places, events, onSave, onDelete, onVisit, onClose }: Props) {
  const linked = existing?.place || place?.id || '';
  const dateMode = mode === 'both' || !!linked || existing?.datePlan === true;
  const startDefault = existing?.start || (place && day < hkDay() ? hkDay() : day);
  const [who, setWho] = useState<Owner>(dateMode ? 'both' : existing?.owner || mode);
  const [placeId, setPlaceId] = useState(linked);
  const [title, setTitle] = useState(existing?.title || place?.name || '');
  const [start, setStart] = useState(startDefault);
  const [end, setEnd] = useState(existing?.end || startDefault);
  const [allDay, setAllDay] = useState(!(existing?.from || (!existing && dateMode)));
  const [from, setFrom] = useState(existing?.from || '18:30');
  const [to, setTo] = useState(existing?.to || '20:30');
  const [note, setNote] = useState(existing?.note || '');
  const [error, setError] = useState<[string, string] | null>(null);
  const [confirmed, setConfirmed] = useState('');
  const [askDelete, setAskDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLDivElement>(null);

  const draft: CalEvent = {
    id: existing?.id || '', owner: who, datePlan: who === 'both', title: title.trim(), start, end,
    from: allDay ? '' : from, to: allDay ? '' : to, place: who === 'both' ? placeId || null : null, note: note.trim(),
    addedVisit: existing?.addedVisit ?? false, memory: null,
  };
  const problem = (d: CalEvent): [string, string] | null => {
    if (!d.start) return ['evStart', 'Choose a valid start date.'];
    if (!d.end || d.end < d.start) return ['evEnd', 'Choose an end date on or after the start.'];
    if (!allDay && !d.from) return ['evFrom', 'Set a start time or choose All day.'];
    if (!allDay && !d.to) return ['evTo', 'Set an end time or choose All day.'];
    if (!allDay && endAt(d) <= startAt(d)) return ['evTo', 'Choose a later end time or move the end date to the next day.'];
    return null;
  };
  const clashes = problem(draft) ? [] : overlaps(events, draft);
  const fingerprint = JSON.stringify(draft);
  const initial = useMemo(() => fingerprint, []); // eslint-disable-line react-hooks/exhaustive-deps
  const unchanged = fingerprint === initial;

  const changed = () => { setError(null); setConfirmed(''); setAskDelete(false); };
  const show = (e: [string, string]) => { setError(e); requestAnimationFrame(() => document.getElementById(e[0])?.focus()); };

  async function save() {
    const d = { ...draft, title: draft.title || places.find(p => p.id === draft.place)?.name || '' };
    const err = !d.title ? (['evTitle', 'Enter a title for this event.'] as [string, string]) : problem(d);
    if (err) return show(err);
    if (clashes.length && confirmed !== fingerprint) { setConfirmed(fingerprint); return; }
    setBusy(true);
    try { await onSave(d); } catch { setError(['saveEvent', 'Couldn’t save that. Try again.']); setBusy(false); }
  }

  const heading = dateMode ? (existing ? 'Edit date' : 'Plan a date') : existing ? 'Edit event' : 'New event';
  return (
    <Sheet title={heading} onClose={onClose}>
      <div className="calendar-form" ref={form} onInput={changed}>
        {!dateMode && (
          <fieldset className="group">
            <legend>Who’s busy?</legend>
            <div className="owners">
              {(['me', 'partner', 'both'] as Owner[]).map(o => (
                <button key={o} type="button" className="owner" data-person={o} aria-pressed={o === who} onClick={() => { setWho(o); changed(); }}>
                  <OwnerMark who={o} />{o === 'partner' ? compactPartner() : ownerName(o)}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        {who === 'both' && (
          <label className="od-field">Saved place (optional)
            <select id="evPlace" value={placeId} onChange={e => {
              const before = places.find(p => p.id === placeId)?.name;
              if (!title.trim() || title === before) setTitle(places.find(p => p.id === e.target.value)?.name || '');
              setPlaceId(e.target.value); changed();
            }}>
              <option value="">No linked place</option>
              {places.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
        <label className="od-field">Event title
          <input type="text" id="evTitle" required maxLength={100} placeholder="Trip, meeting or dinner" value={title}
            onChange={e => setTitle(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); save(); } }} />
        </label>
        <div className="pair">
          <label className="od-field">Starts
            <input type="date" id="evStart" required value={start} min="1901-01-01" max="9998-12-31" onChange={e => {
              const v = e.target.value;
              if (v && (end === start || end < v)) setEnd(v);
              setStart(v);
            }} />
          </label>
          <label className="od-field">Ends
            <input type="date" id="evEnd" required value={end} min={start} max="9998-12-31" onChange={e => setEnd(e.target.value)} />
          </label>
        </div>
        <label className="all-day">All day<input id="evAll" type="checkbox" role="switch" checked={allDay} onChange={e => { setAllDay(e.target.checked); changed(); }} /></label>
        {!allDay && (
          <div className="pair" id="evTimes">
            <label className="od-field">Start time<input type="time" id="evFrom" value={from} onChange={e => setFrom(e.target.value)} /></label>
            <label className="od-field">End time<input type="time" id="evTo" value={to} onChange={e => setTo(e.target.value)} /></label>
          </div>
        )}
        <label className="od-field">Notes (optional)
          <textarea id="evNote" rows={2} maxLength={600} placeholder="Add a detail for each other" value={note} onChange={e => setNote(e.target.value)} />
        </label>
        {clashes.length > 0 && (
          <div className="event-problem" role="status">
            <b>Schedule conflict</b>
            {clashes.map((x, i) => <span key={x.id}>{i > 0 && <br />}{ownerName(x.owner)} · {x.title} · {x.start === x.end ? shortDate(x.start) + ' · ' : ''}{eventWhen(x)}</span>)}
          </div>
        )}
        {error && <p className="error" role="alert">{error[1]}</p>}
        <button type="button" className="action primary" id="saveEvent" disabled={busy} onClick={save}>
          {clashes.length && confirmed === fingerprint ? 'Save anyway' : existing ? 'Save changes' : who === 'both' ? 'Save date' : 'Save event'}
        </button>
        {existing && isOuting(existing) && existing.start <= hkDay() && unchanged && (
          <button type="button" className="action secondary" onClick={() => onVisit(existing)}><Icon name="tick" />Mark as visited</button>
        )}
        {existing && !askDelete && <button type="button" className="remove-date" onClick={() => setAskDelete(true)}>Delete event</button>}
        {existing && askDelete && (
          <div className="od-stack">
            <p className="hint">Remove this event from the calendar{existing.place ? ' and Us' : ''}?</p>
            <div className="od-row">
              <button type="button" className="action secondary od-fill" onClick={() => setAskDelete(false)}>Keep</button>
              <button type="button" className="action remove-confirm od-fill" disabled={busy}
                onClick={async () => { setBusy(true); try { await onDelete(existing); } catch { setError(['saveEvent', 'Couldn’t delete that. Try again.']); setBusy(false); } }}>Delete</button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
