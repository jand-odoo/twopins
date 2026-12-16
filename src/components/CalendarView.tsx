import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { nearest, project, reducedMotion, rubber } from '../data/motion';
import { Icon } from './Icon';
import { Photo } from './bits';
import { OwnerMark } from './EventEditor';
import { MemoryImage } from './MemorySheets';
import { people, type Place } from '../data/places';
import {
  compactPartner, dateAt, dayEvents, dayText, eventWhen, firstDay, hkDay, multiDay, orderEvents, ownerName,
  shiftDay, shortDate, showDate, stepMonth, type CalEvent, type Owner,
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
  onReorder: (ids: string[]) => void;   // the day's single-day entries, top first
}

const travel = /trip|flight|holiday|travel|vacation|away/i;
const rangeIcon = (e: CalEvent) => (travel.test(e.title) ? <Icon name="plane" /> : <OwnerMark who={e.owner} />);

function EventArt({ e, place }: { e: CalEvent; place?: Place }): ReactNode {
  if (e.memory) return <MemoryImage photo={e.memory.photo} place={place} title={e.title} />;
  if (place) return <Photo place={place} />;
  return <Icon name={e.start < e.end && travel.test(e.title) ? 'plane' : e.owner === 'both' ? 'heart' : 'calendar'} />;
}

// Shared calendar: month grid with multi-day bands, and a day agenda in a draggable bottom sheet.
export function CalendarView({ events, places, day, onDay, onAdd, onEdit, onOpenPlace, onReadMemory, onReorder }: Props) {
  const schedule = useRef<HTMLElement>(null);
  const monthScroll = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const agenda = useRef<HTMLElement>(null);
  const days = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [raised, setRaised] = useState(false);
  const [space, setSpace] = useState(240);
  const [max, setMax] = useState(560);
  const dragging = useRef(false);
  const dragged = useRef(false);   // a drag just ended: ignore the click that follows
  const raisedRef = useRef(raised);
  raisedRef.current = raised;
  const today = hkDay();
  const byId = (id: string | null) => places.find(p => p.id === id);

  const levels = useCallback((): [number, number] => {
    const height = schedule.current?.clientHeight ?? 0, content = panel.current;
    const base = Math.max(Math.min(250, height * 0.43), height - ((content?.offsetTop ?? 0) + (content?.offsetHeight ?? 0) + 16));
    return [Math.round(base), Math.max(base, height - 112)];
  }, []);
  const resize = useCallback((up = raised) => {
    if (!schedule.current?.clientHeight) return;
    const l = levels();
    setSpace(l[+up]); setMax(l[1]);
  }, [levels, raised]);
  useLayoutEffect(() => { resize(); }, [resize, day, events]);
  // The panel's slide animation is for drags and snaps; while the tab opens and measures itself it
  // would play from the default size, so it only switches on once the first frames are drawn.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    let id = requestAnimationFrame(() => { id = requestAnimationFrame(() => setSettled(true)); });
    return () => cancelAnimationFrame(id);
  }, []);
  useEffect(() => {
    const ro = new ResizeObserver(() => { if (!dragging.current) resize(); });
    if (schedule.current) ro.observe(schedule.current);
    return () => ro.disconnect();
  }, [resize]);

  function choose(d: string, focus = false) {
    if (raisedRef.current) setRaised(false);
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
      const first = Math.max(0, col(start, e.start)), last = Math.min(6, col(start, e.end));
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
  // An empty day points to the next thing you're doing together (not someone's busy time), or shows nothing.
  const next = rows.length ? null : events.filter(e => e.owner === 'both' && !e.memory && e.start > day).sort(orderEvents)[0];
  const busy = new Set(rows.map(e => e.owner));
  const status = !rows.length ? 'Both free'
    : busy.size === 1 && busy.has('partner') ? compactPartner() + ' busy' : busy.size === 1 && busy.has('me') ? 'You’re busy'
    : rows.length + ' plan' + (rows.length === 1 ? '' : 's');

  const movable = rows.filter(e => !multiDay(e)).length;

  function openEntry(e: CalEvent) {
    const place = byId(e.place);
    if (e.memory) onReadMemory(e);
    else if (place) onOpenPlace(place);
    else onEdit(e);
  }

  /** Snap the day panel up or down (animated by CSS). */
  function settle(up: boolean) {
    const l = levels();
    setRaised(up); setSpace(l[+up]); setMax(l[1]);
    const el = agenda.current;
    if (el) { el.style.transform = `translate3d(0,${l[1] - l[+up]}px,0)`; }
    if (!up) list.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Drag the day panel: by its grip, by its list while it's lowered, or down from the top of the
  // raised list. Flicks count; it follows the finger without re-rendering the month.
  useEffect(() => {
    const el = agenda.current;
    if (!el) return;
    let d: { y: number; x: number; base: number; grip: boolean; mode: 0 | 1 | -1; trail: { y: number; t: number }[]; px: number; l: [number, number] } | null = null;
    const put = (px: number, l: [number, number]) => { el.style.transform = `translate3d(0,${l[1] - px}px,0)`; };
    const begin = (x: number, y: number, t: number, target: HTMLElement) => {
      const l = levels();
      d = { x, y, base: l[+raisedRef.current], grip: !!target.closest('#agendaGrip'), mode: 0, trail: [{ y, t }], px: l[+raisedRef.current], l };
    };
    const follow = (x: number, y: number, t: number, e: Event) => {
      if (!d || d.mode === -1) return;
      const dy = y - d.y, dx = x - d.x, atTop = (list.current?.scrollTop ?? 0) <= 0;
      if (d.mode === 0) {
        if (raisedRef.current && atTop && dy > 0 && e.cancelable) e.preventDefault();
        if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
        if (Math.abs(dx) > Math.abs(dy) || !(d.grip || !raisedRef.current || (atTop && dy > 0))) { d.mode = -1; return; }
        d.mode = 1; dragging.current = true;
        el.classList.add('dragging');
      }
      if (e.cancelable) e.preventDefault();
      d.trail.push({ y, t });
      if (d.trail.length > 6) d.trail.shift();
      let px = d.base - dy;
      if (px > d.l[1]) px = d.l[1] + rubber(px - d.l[1]);
      if (px < d.l[0]) px = d.l[0] + rubber(px - d.l[0]);
      d.px = px;
      put(px, d.l);
    };
    const finish = () => {
      const was = d;
      d = null;
      if (!was || was.mode !== 1) return;
      dragging.current = false; dragged.current = true;
      setTimeout(() => { dragged.current = false; }, 80);
      el.classList.remove('dragging');
      const a = was.trail[0], b = was.trail[was.trail.length - 1];
      const v = b.t > a.t ? -(b.y - a.y) / (b.t - a.t) : 0;
      settle(nearest(was.l, project(was.px, v)) === 1);
    };
    const ts = (e: TouchEvent) => { if (e.touches.length === 1) begin(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp, e.target as HTMLElement); else d = null; };
    const tm = (e: TouchEvent) => follow(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp, e);
    const pd = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || !(e.target as HTMLElement).closest('#agendaGrip')) return;
      begin(e.clientX, e.clientY, e.timeStamp, e.target as HTMLElement);
      const mm = (m: PointerEvent) => follow(m.clientX, m.clientY, m.timeStamp, m);
      const mu = () => { removeEventListener('pointermove', mm); removeEventListener('pointerup', mu); finish(); };
      addEventListener('pointermove', mm);
      addEventListener('pointerup', mu);
    };
    el.addEventListener('touchstart', ts, { passive: true });
    el.addEventListener('touchmove', tm, { passive: false });
    el.addEventListener('touchend', finish);
    el.addEventListener('touchcancel', finish);
    el.addEventListener('pointerdown', pd);
    return () => {
      el.removeEventListener('touchstart', ts);
      el.removeEventListener('touchmove', tm);
      el.removeEventListener('touchend', finish);
      el.removeEventListener('touchcancel', finish);
      el.removeEventListener('pointerdown', pd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [levels]);

  // Hold a plan for a moment, then drag it up or down to change the day's order.
  const reorderRef = useRef(onReorder);
  reorderRef.current = onReorder;
  useEffect(() => {
    const box = list.current;
    if (!box) return;
    let timer = 0, swallow = false;
    let press: { x: number; y: number; row: HTMLElement } | null = null;
    let drag: { row: HTMLElement; rows: HTMLElement[]; from: number; to: number; y0: number; step: number; mids: number[] } | null = null;
    const gapOf = (rows: HTMLElement[]) => (rows.length > 1 ? Math.max(0, rows[1].offsetTop - rows[0].offsetTop - rows[0].offsetHeight) : 0);
    const lift = () => {
      if (!press) return;
      const rows = [...box.querySelectorAll<HTMLElement>('.schedule-row[data-movable=true]')];
      const from = rows.indexOf(press.row);
      if (from < 0) return;
      drag = { row: press.row, rows, from, to: from, y0: press.y, step: press.row.offsetHeight + gapOf(rows), mids: rows.map(r => r.offsetTop + r.offsetHeight / 2) };
      swallow = true;
      press.row.classList.add('lifted');
      box.classList.add('reordering');
      navigator.vibrate?.(8);
    };
    const begin = (x: number, y: number, target: EventTarget | null) => {
      swallow = false;
      const row = (target as HTMLElement | null)?.closest<HTMLElement>('.schedule-row[data-movable=true]');
      if (!row) return;
      press = { x, y, row };
      timer = window.setTimeout(lift, 380);
    };
    const follow = (x: number, y: number, e: Event) => {
      if (press && !drag) {
        if (Math.hypot(x - press.x, y - press.y) > 8) { clearTimeout(timer); press = null; }
        return;
      }
      if (!drag) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      const d = drag, dy = Math.max(d.mids[0] - d.mids[d.from] - 12, Math.min(d.mids[d.mids.length - 1] - d.mids[d.from] + 12, y - d.y0));
      d.row.style.transform = `translate3d(0,${dy}px,0)`;
      const centre = d.mids[d.from] + dy;
      const to = d.mids.filter((m, i) => i !== d.from && m < centre).length;
      if (to === d.to) return;
      d.to = to;
      d.rows.forEach((r, i) => {
        if (i === d.from) return;
        const shift = d.from < to && i > d.from && i <= to ? -d.step : d.from > to && i >= to && i < d.from ? d.step : 0;
        r.style.transform = shift ? `translate3d(0,${shift}px,0)` : '';
      });
    };
    const finish = (e?: Event) => {
      clearTimeout(timer);
      press = null;
      if (!drag) return;
      e?.stopPropagation();
      const { row, rows, from, to } = drag, gap = gapOf(rows);
      drag = null;
      box.classList.remove('reordering');
      let off = 0;
      if (to > from) for (let i = from + 1; i <= to; i++) off += rows[i].offsetHeight + gap;
      else for (let i = to; i < from; i++) off -= rows[i].offsetHeight + gap;
      row.classList.add('dropping');
      row.style.transform = `translate3d(0,${off}px,0)`;
      window.setTimeout(() => {
        if (to !== from) {
          const ids = rows.map(r => r.dataset.id!);
          ids.splice(to, 0, ...ids.splice(from, 1));
          flushSync(() => reorderRef.current(ids));
        }
        rows.forEach(r => { r.style.transform = ''; });
        row.classList.remove('lifted', 'dropping');
      }, reducedMotion() ? 0 : 200);
    };
    const ts = (e: TouchEvent) => { if (e.touches.length === 1) begin(e.touches[0].clientX, e.touches[0].clientY, e.target); else finish(); };
    const tm = (e: TouchEvent) => follow(e.touches[0].clientX, e.touches[0].clientY, e);
    const pd = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      begin(e.clientX, e.clientY, e.target);
      const mm = (m: PointerEvent) => follow(m.clientX, m.clientY, m);
      const mu = () => { removeEventListener('pointermove', mm); removeEventListener('pointerup', mu); finish(); };
      addEventListener('pointermove', mm);
      addEventListener('pointerup', mu);
    };
    // A long press opens nothing: swallow the click that follows it.
    const click = (e: MouseEvent) => { if (swallow) { e.preventDefault(); e.stopPropagation(); swallow = false; } };
    const menu = (e: Event) => { if (press || drag) e.preventDefault(); };
    box.addEventListener('touchstart', ts, { passive: true });
    box.addEventListener('touchmove', tm, { passive: false });
    box.addEventListener('touchend', finish);
    box.addEventListener('touchcancel', finish);
    box.addEventListener('pointerdown', pd);
    box.addEventListener('click', click, true);
    box.addEventListener('contextmenu', menu);
    return () => {
      clearTimeout(timer);
      box.removeEventListener('touchstart', ts);
      box.removeEventListener('touchmove', tm);
      box.removeEventListener('touchend', finish);
      box.removeEventListener('touchcancel', finish);
      box.removeEventListener('pointerdown', pd);
      box.removeEventListener('click', click, true);
      box.removeEventListener('contextmenu', menu);
    };
  }, []);

  /** Change month with a slide (also used by the arrows). */
  function slideMonth(step: 1 | -1, fromX = 0) {
    const el = days.current, target = stepMonth(day, step);
    monthScroll.current?.scrollTo({ top: 0, behavior: 'smooth' });
    if (!el || reducedMotion()) return choose(target);
    const width = el.offsetWidth;
    const out = el.animate([{ transform: `translateX(${fromX}px)`, opacity: 1 - Math.min(0.6, Math.abs(fromX) / width) }, { transform: `translateX(${-step * width * 0.35}px)`, opacity: 0 }],
      { duration: 130, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
    out.onfinish = () => {
      flushSync(() => choose(target));
      el.style.transform = '';
      out.cancel();
      el.animate([{ transform: `translateX(${step * width * 0.35}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.2,.9,.22,1)' });
    };
  }

  // Swipe the month grid sideways to change month; it follows the finger.
  useEffect(() => {
    const el = days.current;
    if (!el) return;
    let d: { x: number; y: number; mode: 0 | 1 | -1; trail: { x: number; t: number }[]; dx: number } | null = null;
    const ts = (e: TouchEvent) => { const t = e.touches[0]; d = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, mode: 0, trail: [{ x: t.clientX, t: e.timeStamp }], dx: 0 } : null; };
    const tm = (e: TouchEvent) => {
      if (!d || d.mode === -1) return;
      const t = e.touches[0], dx = t.clientX - d.x, dy = t.clientY - d.y;
      if (d.mode === 0) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dy) >= Math.abs(dx)) { d.mode = -1; return; }
        d.mode = 1;
      }
      if (e.cancelable) e.preventDefault();
      d.trail.push({ x: t.clientX, t: e.timeStamp });
      if (d.trail.length > 6) d.trail.shift();
      d.dx = dx;
      el.style.transition = 'none';
      el.style.transform = `translateX(${dx * 0.9}px)`;
      el.style.opacity = String(1 - Math.min(0.5, Math.abs(dx) / el.offsetWidth));
    };
    const te = () => {
      const was = d;
      d = null;
      if (!was || was.mode !== 1) return;
      const a = was.trail[0], b = was.trail[was.trail.length - 1];
      const v = b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0;
      el.style.opacity = '';
      if (Math.abs(was.dx) > 64 || Math.abs(v) > 0.45) { el.style.transition = ''; slideMonth(was.dx < 0 ? 1 : -1, was.dx * 0.9); }
      else { el.style.transition = 'transform .3s cubic-bezier(.2,.9,.22,1)'; el.style.transform = ''; }
    };
    el.addEventListener('touchstart', ts, { passive: true });
    el.addEventListener('touchmove', tm, { passive: false });
    el.addEventListener('touchend', te);
    el.addEventListener('touchcancel', te);
    return () => {
      el.removeEventListener('touchstart', ts);
      el.removeEventListener('touchmove', tm);
      el.removeEventListener('touchend', te);
      el.removeEventListener('touchcancel', te);
    };
  });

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
            <button type="button" aria-label="Previous month" onClick={() => slideMonth(-1)}><Icon name="left" /></button>
            <button type="button" aria-label="Next month" onClick={() => slideMonth(1)}><Icon name="right" /></button>
          </div>
          <div className="weekdays" aria-hidden="true">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <span key={d}>{d}</span>)}</div>
          <div id="monthDays" ref={days} aria-labelledby="monthLabel" role="group">{weeks.map(week)}</div>
          <div id="legend">
            <span data-person="me"><i className="mark" />You</span>
            <span data-person="partner"><i className="mark" />{people.partner.name}</span>
            <span data-person="both"><i className="mark"><Icon name="heart" /></i>Together</span>
          </div>
        </div>
      </div>
      <section id="agenda" ref={agenda} aria-labelledby="dayTitle" data-raised={raised}
        style={{ height: max, transform: `translate3d(0,${max - space}px,0)`, transition: settled ? undefined : 'none' }}>
        <button id="agendaGrip" type="button" aria-expanded={raised} aria-controls="agendaList"
          onClick={() => { if (!dragged.current) settle(!raised); }}
          onKeyDown={e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); settle(e.key === 'ArrowUp'); } }}>
          <span className="grip-line" />
          <span className="od-row day-intro">
            <span id="dayTitle">{(day === today ? 'Today' : showDate(day, { weekday: 'short' })) + ', ' + shortDate(day)}</span>
            <span id="dayStatus">{status}</span>
            <span id="agendaArrow"><Icon name="chevron" /></span>
          </span>
        </button>
        <div className="od-scroll" id="agendaList" ref={list}>
          {rows.map(e => {
            const place = byId(e.place);
            const title = place && place.name !== e.title ? e.title + ' · ' + place.name : e.title;
            const when = eventWhen(e), warn = e.memory ? ' · Visited' : '';
            return (
              <article key={e.id} className="schedule-row" data-person={e.owner} data-id={e.id} data-movable={movable > 1 && !multiDay(e)}>
                <button className="event-link" type="button" onClick={() => openEntry(e)}
                  aria-label={(e.memory ? 'View memory for ' : place ? 'View place for ' : 'Edit ') + title}>
                  <span className="ev-art"><EventArt e={e} place={place} /></span>
                  <span className="od-field od-fill ev-copy">
                    <strong className="od-clamp-2">{title}</strong>
                    <small><b>{ownerName(e.owner)}</b>{when && ' · ' + when}{warn}</small>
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
                <span className="next-label">Next together · {showDate(next.start, { weekday: 'short', day: 'numeric', month: 'short', year: next.start.slice(0, 4) === day.slice(0, 4) ? undefined : 'numeric' })}</span>
                <strong className="od-clamp-2">{next.title}</strong>
                <small><b>{ownerName(next.owner)}</b>{next.start < next.end && ' · Until ' + shortDate(next.end)}</small>
              </span>
              <Icon name="right" />
            </button>
          ) : <div className="day-open od-stack"><p>{day === today ? 'No plans today' : 'No plans this day'}</p></div>)}
          <div className="od-row">
            <button type="button" className="add-entry" onClick={() => onAdd('both')}><Icon name="heart" />Plan a date</button>
            <span className="od-fill" />
            <button type="button" className="add-entry" onClick={() => onAdd('me')}><Icon name="plus" />Add event</button>
          </div>
          <p className="data-hint">{movable > 1 ? 'Hold and drag a plan to reorder · ' : ''}Shared between you both</p>
        </div>
      </section>
    </section>
  );
}
