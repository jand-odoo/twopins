import { useState } from 'react';
import { Icon } from './Icon';
import { dateAt, daysBetween, firstDay, hkDay, shiftDay, showDate, stepMonth } from '../data/days';

const weekdays = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** "Sat 19 Dec", or "Tue 22 – Sun 27 Dec · 6 days" for a range. */
export function rangeText(start: string, end: string) {
  const full = (d: string, year: boolean) => showDate(d, { weekday: 'short', day: 'numeric', month: 'short', year: year ? 'numeric' : undefined });
  const otherYear = start.slice(0, 4) !== hkDay().slice(0, 4) || end.slice(0, 4) !== start.slice(0, 4);
  if (start === end) return full(start, otherYear);
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  const first = sameMonth ? showDate(start, { weekday: 'short', day: 'numeric' }) : full(start, otherYear);
  return first + ' – ' + full(end, otherYear) + ' · ' + (daysBetween(start, end) + 1) + ' days';
}

/**
 * One calendar for a date range, like booking apps: tap the first day, then the
 * last (tap the same day again for a single day). Tapping before the start restarts.
 */
export function DateRange({ start, end, onChange }: { start: string; end: string; onChange: (start: string, end: string) => void }) {
  const [month, setMonth] = useState(firstDay(start));
  const [picking, setPicking] = useState<'start' | 'end'>('start');
  const gridStart = shiftDay(month, -((dateAt(month).getUTCDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => shiftDay(gridStart, i));
  const weeks = days.slice(35).some(d => d.slice(0, 7) === month.slice(0, 7)) ? 6 : 5;
  const today = hkDay();

  function pick(d: string) {
    if (picking === 'start' || d < start) { onChange(d, d); setPicking('end'); }
    else { onChange(start, d); setPicking('start'); }
  }

  return (
    <div className="range-picker">
      <div className="range-head">
        <b>{showDate(month, { month: 'long', year: 'numeric' })}</b>
        <span className="range-hint" aria-live="polite">{picking === 'end' ? 'Tap the last day' : 'Tap the first day'}</span>
        <button type="button" className="range-step" aria-label="Previous month" onClick={() => setMonth(stepMonth(month, -1))}><Icon name="left" /></button>
        <button type="button" className="range-step" aria-label="Next month" onClick={() => setMonth(stepMonth(month, 1))}><Icon name="right" /></button>
      </div>
      <div className="range-grid" role="group" aria-label={showDate(month, { month: 'long', year: 'numeric' })}>
        {weekdays.map((w, i) => <span key={i} className="range-dow" aria-hidden="true">{w}</span>)}
        {days.slice(0, weeks * 7).map(d => {
          if (d.slice(0, 7) !== month.slice(0, 7)) return <span key={d} />;
          const edge = d === start || d === end, inside = d > start && d < end;
          const cls = ['range-day', edge && 'edge', inside && 'inside', d === start && start < end && 'from', d === end && start < end && 'to', d === today && 'today']
            .filter(Boolean).join(' ');
          return (
            <button key={d} type="button" className={cls} aria-pressed={edge}
              aria-label={showDate(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} onClick={() => pick(d)}>
              <span>{Number(d.slice(8))}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
