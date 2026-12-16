import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Icon } from './Icon';
import { Photo } from './bits';
import { OwnerMark } from './EventEditor';
import { MemoryImage } from './MemorySheets';
import { people, type Place } from '../data/places';
import {
  compactPartner, dateAt, dayEvents, dayText, eventWhen, firstDay, hkDay, hkNow, orderEvents, overlaps, ownerName,
  shiftDay, shortDate, showDate, startAt, stepMonth, type CalEvent, type Owner,
} from '../data/days';

interface Props {
  events: CalEvent[];
  places: Place[];
  day: string;
  onDay: (day: string) => void;
  onAdd: (mode: Owner) => void;
  onEdit: (e: CalEvent) => void;
  onOpenPlace: (p: Place) => void;
  onReadMemory: (e: CalEvent) => void;
}

const travel = /trip|flight|holiday|travel|vacation|away/i;
const rangeIcon = (e: CalEvent) => (travel.test(e.title) ? <Icon name="plane" /> : <OwnerMark who={e.owner} />);

function EventArt({ e, place }: { e: CalEvent; place?: Place }): ReactNode {
  if (e.memory) return <MemoryImage photo={e.memory.photo} place={place} title={e.title} />;
  if (place) return <Photo place={place} />;
  return <Icon name={e.start < e.end && travel.test(e.title) ? 'plane' : e.owner === 'both' ? 'heart' : e.from ? 'clock' : 'calendar'} />;
}

// Shared calendar: month grid with multi-day bands, and a day agenda in a draggable bottom sheet.
export function CalendarView({ events, places, day, onDay, onAdd, onEdit, onOpenPlace, onReadMemory }: Props) {
  const schedule = useRef<HTMLElement>(null);
  const monthScroll = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const agenda = useRef<HTMLElement>(null);
  const [raised, setRaised] = useState(false);
  const [space, setSpace] = useState(240);
  const drag = useRef<{ y: number; height: number; scale: number; stops: [number, number] } | null>(null);
  const today = hkDay();
  const byId = (id: string | null) => places.find(p => p.id === id);

  const levels = useCallback((): [number, number] => {
    const height = schedule.current?.clientHeight ?? 0, content = panel.current;
    const base = Math.max(Math.min(250, height * 0.43), height - ((content?.offsetTop ?? 0) + (content?.offsetHeight ?? 0) + 16));
    return [Math.round(base), Math.max(base, height - 112)];
  }, []);
  const resize = useCallback((up = raised) => { if (schedule.current?.clientHeight) setSpace(levels()[+up]); }, [levels, raised]);
  useLayoutEffect(() => { resize(); }, [resize, day, events]);
  useEffect(() => {
    const ro = new ResizeObserver(() => { if (!drag.current) resize(); });
    if (schedule.current) ro.observe(schedule.current);
    return () => ro.disconnect();
  }, [resize]);

  function choose(d: string, focus = false) {
    setRaised(false);
    onDay(d);
    requestAnimationFrame(() => {
      const active = document.getElementById('day-' + d);
      if (focus) active?.focus({ preventScroll: true });
      const scroller = monthScroll.current, sheet = agenda.current;
      if (!active || !scroller || !sheet) return;
      const r = active.getBoundingClientRect(), available = sheet.getBoundingClientRect().top;
      if (r.bottom > available) scroller.scrollTop += r.bottom - available + 8;
      else if (r.top < scroller.getBoundingClientRect().top) scroller.scrollTop = 0;
    });
  }

  // --- month grid
  const month = firstDay(day);
  const gridStart = shiftDay(month, -((dateAt(month).getUTCDay() + 6) % 7));
  const weeks: string[] = [];
  for (let i = 0; i < 6; i++) {
    const w = shiftDay(gridStart, i * 7);
    if (i >= 4 && firstDay(w) !== month) break;
    weeks.push(w);
  }
  const col = (start: string, d: string) => Math.round((dateAt(d).getTime() - dateAt(start).getTime()) / 86400000);
  function week(start: string) {
    const end = shiftDay(start, 6);
    const spans = events.filter(e => e.start < e.end && e.start <= end && e.end >= start).sort(orderEvents);
    const lanes: number[] = [];
    const bands: ReactNode[] = [];
    for (const e of spans) {
      const first = Math.max(0, col(start, e.start)), last = Math.min(6, col(start, e.end) - (e.to === '00:00' ? 1 : 0));
      if (last < first) continue;
      let track = lanes.findIndex(t => t < first);
      if (track < 0) track = lanes.length;
      lanes[track] = last;
      bands.push(
        <div key={e.id} aria-hidden="true" className={'trip-band' + (e.start >= start ? ' begin' : '') + (e.end <= end ? ' end' : '')} data-person={e.owner}
          style={{ gridColumn: `${first + 1}/${last + 2}`, '--lane': track + 2 } as CSSProperties}>
          {rangeIcon(e)}{last > first && <span className="od-truncate">{e.title}</span>}
        </div>,
      );
    }
    const cells = Array.from({ length: 7 }, (_, i) => {
      const d = shiftDay(start, i), entries = dayEvents(events, d);
      const who = (['me', 'partner', 'both'] as Owner[]).filter(k => entries.some(e => e.owner === k && e.start === e.end));
      const label = dayText(d) + '. ' + (entries.map(e => ownerName(e.owner) + ', ' + e.title).join('. ') || 'Nothing scheduled');
      return (
        <button key={d} type="button" className={'cal-day' + (firstDay(d) === month ? '' : ' off')} style={{ gridColumn: i + 1 }} id={'day-' + d}
          aria-label={label} aria-pressed={d === day} aria-current={d === today ? 'date' : undefined} onClick={() => choose(d, true)}
          onKeyDown={e => {
            const move = ({ ArrowDown: 7, ArrowUp: -7, ArrowLeft: -1, ArrowRight: 1 } as Record<string, number>)[e.key];
            if (move) { e.preventDefault(); choose(shiftDay(d, move), true); }
          }}>
          <span className="num">{Number(d.slice(8))}</span>
          <span className="indications">{who.map(k => <OwnerMark key={k} who={k} />)}</span>
        </button>
      );
    });
    return (
      <div key={start} className={'cal-week ' + (lanes.length ? 'has-band' : 'no-track')} style={{ '--tracks': lanes.length } as CSSProperties}>
        {cells}{bands}
      </div>
    );
  }

  // --- agenda
  const rows = dayEvents(events, day);
  const now = hkNow();
  const next = rows.length ? null : events.filter(e => !e.memory && e.start > day && startAt(e) >= now).sort(orderEvents)[0];
  const busy = new Set(rows.map(e => e.owner));
  const status = !rows.length ? 'Both free' : rows.some(e => overlaps(events, e).length) ? 'Overlap'
    : busy.size === 1 && busy.has('partner') ? compactPartner() + ' busy' : busy.size === 1 && busy.has('me') ? 'You’re busy'
    : rows.length + ' event' + (rows.length === 1 ? '' : 's');

  function openEntry(e: CalEvent) {
    const place = byId(e.place);
    if (e.memory) onReadMemory(e);
    else if (place) onOpenPlace(place);
    else onEdit(e);
  }

  const grip = {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 || !schedule.current || !agenda.current) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { y: e.clientY, height: agenda.current.offsetHeight, scale: schedule.current.clientHeight / schedule.current.getBoundingClientRect().height, stops: levels() };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = drag.current;
      if (d) setSpace(Math.min(d.stops[1], Math.max(d.stops[0], d.height + (d.y - e.clientY) * d.scale)));
    },
    onPointerUp: (e: React.PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const delta = (d.y - e.clientY) * d.scale;
      drag.current = null;
      const up = Math.abs(delta) < 6 ? !raised : Math.abs(delta) > 24 ? delta > 0 : raised;
      setRaised(up); setSpace(levels()[+up]);
    },
    onPointerCancel: () => { drag.current = null; resize(); },
    onClick: (e: React.MouseEvent) => { if (e.detail === 0) { setRaised(!raised); setSpace(levels()[+!raised]); } },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const up = e.key === 'ArrowUp'; setRaised(up); setSpace(levels()[+up]); }
    },
  };

  return (
    <section id="schedule" ref={schedule} aria-label="Shared calendar" style={{ '--agenda-space': space + 'px' } as CSSProperties}>
      <div id="monthScroll" className="od-scroll" ref={monthScroll}>
        <header className="cal-head od-row">
          <h1 className="od-fill">Calendar</h1>
          <button id="today" type="button" onClick={() => { monthScroll.current?.scrollTo(0, 0); choose(today); }}>Today</button>
          <button id="newEvent" className="round primary" type="button" aria-label="Add an event" onClick={() => onAdd('me')}><Icon name="plus" /></button>
        </header>
        <div className="month-panel" ref={panel}>
          <div className="month-step od-row">
            <h2 id="monthLabel" className="od-fill" aria-live="polite">{showDate(day, { month: 'long' })} <span>{day.slice(0, 4)}</span></h2>
            <button type="button" aria-label="Previous month" onClick={() => { monthScroll.current?.scrollTo(0, 0); choose(stepMonth(day, -1)); }}><Icon name="left" /></button>
            <button type="button" aria-label="Next month" onClick={() => { monthScroll.current?.scrollTo(0, 0); choose(stepMonth(day, 1)); }}><Icon name="right" /></button>
          </div>
          <div className="weekdays" aria-hidden="true">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <span key={d}>{d}</span>)}</div>
          <div id="monthDays" aria-labelledby="monthLabel" role="group">{weeks.map(week)}</div>
          <div id="legend">
            <span data-person="me"><i className="mark" />You</span>
            <span data-person="partner"><i className="mark" />{people.partner.name}</span>
            <span data-person="both"><i className="mark"><Icon name="heart" /></i>Together</span>
          </div>
        </div>
      </div>
      <section id="agenda" ref={agenda} aria-labelledby="dayTitle">
        <button id="agendaGrip" type="button" aria-expanded={raised} aria-controls="agendaList" {...grip}>
          <span className="grip-line" />
          <span className="od-row day-intro">
            <span id="dayTitle">{(day === today ? 'Today' : showDate(day, { weekday: 'short' })) + ', ' + shortDate(day)}</span>
            <span id="dayStatus">{status}</span>
            <span id="agendaArrow"><Icon name="chevron" /></span>
          </span>
        </button>
        <div className="od-scroll" id="agendaList">
          {rows.map(e => {
            const place = byId(e.place);
            const title = place && place.name !== e.title ? e.title + ' · ' + place.name : e.title;
            const warn = e.memory ? ' · Visited' : overlaps(events, e).length ? ' · Overlap' : '';
            return (
              <article key={e.id} className="schedule-row" data-person={e.owner}>
                <button className="event-link" type="button" onClick={() => openEntry(e)}
                  aria-label={(e.memory ? 'View memory for ' : place ? 'View place for ' : 'Edit ') + title}>
                  <span className="ev-art"><EventArt e={e} place={place} /></span>
                  <span className="od-field od-fill ev-copy">
                    <strong className="od-clamp-2">{title}</strong>
                    <small><b>{ownerName(e.owner)}</b> · {eventWhen(e)}{warn}</small>
                    {e.note && <span className="ev-note od-clamp-2">{e.note}</span>}
                  </span>
                </button>
                <button type="button" className="edit-entry" aria-label={'Edit ' + title} onClick={() => onEdit(e)}><Icon name="pen" /></button>
              </article>
            );
          })}
          {!rows.length && (next ? (
            <button type="button" className="next-event od-row" data-person={next.owner} onClick={() => choose(next.start, true)}>
              <span className="ev-art"><EventArt e={next} place={byId(next.place)} /></span>
              <span className="od-field od-fill ev-copy">
                <span className="next-label">Next up · {showDate(next.start, { weekday: 'short', day: 'numeric', month: 'short', year: next.start.slice(0, 4) === day.slice(0, 4) ? undefined : 'numeric' })}</span>
                <strong className="od-clamp-2">{next.title}</strong>
                <small><b>{ownerName(next.owner)}</b> · {next.start === next.end ? eventWhen(next) : (next.from ? next.from + ' · ' : '') + 'Until ' + shortDate(next.end) + (next.to ? ' at ' + next.to : '')}</small>
              </span>
              <Icon name="right" />
            </button>
          ) : <div className="day-open od-stack"><p>No upcoming events after this day.</p></div>)}
          <div className="od-row">
            <button type="button" className="add-entry" onClick={() => onAdd('both')}><Icon name="heart" />Plan a date</button>
            <span className="od-fill" />
            <button type="button" className="add-entry" onClick={() => onAdd('me')}><Icon name="plus" />Add event</button>
          </div>
          <p className="data-hint">Hong Kong time · Shared between you both</p>
        </div>
      </section>
    </section>
  );
}
