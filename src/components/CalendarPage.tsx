import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowUpRight, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, List, Search, TriangleAlert } from "lucide-react";
import { Button, Card, EmptyState, Input, Modal, useSavedScreenView, useScreenViewSaver } from "./ui";
import { MultiSelect } from "./MultiSelect";
import { buildCalendarEvents, CALENDAR_MODULES, CALENDAR_MODULE_COLORS, eventTimeText, type CalendarEvent, type CalendarModule } from "../lib/calendarEvents";
import { loadImportantDates } from "../lib/importantDatesApi";
import { appHref } from "../lib/appRoute";
import { dayKey } from "../lib/reminderSchedule";
import type { ImportantDate, ImportantDateCategory, PersonalRecord, TrackerData } from "../types";

const STATUS_OPTIONS = ["Open", "Overdue", "Done"];
type CalendarView = "month" | "agenda";
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MAX_CHIPS = 3;

const longDate = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const shortDate = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

export function CalendarPage({ data, personalDocs }: { data: TrackerData; personalDocs: PersonalRecord[] | null }) {
  const saved = useSavedScreenView("calendar");
  const saveScreenView = useScreenViewSaver();
  const today = dayKey(new Date());
  const [cursor, setCursor] = useState(() => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), 1); });
  const [view, setView] = useState<CalendarView>(() => (saved.view === "agenda" ? "agenda" : "month"));
  const [modules, setModules] = useState<string[]>(() => (saved.modules ? saved.modules.split("||").filter((name) => (CALENDAR_MODULES as readonly string[]).includes(name)) : []));
  const [status, setStatus] = useState<string[]>(() => (saved.statuses ? saved.statuses.split("||").filter((name) => STATUS_OPTIONS.includes(name)) : []));
  const [query, setQuery] = useState("");
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [important, setImportant] = useState<{ dates: ImportantDate[]; categories: ImportantDateCategory[] }>({ dates: [], categories: [] });
  const [importantError, setImportantError] = useState(false);

  useEffect(() => {
    let active = true;
    loadImportantDates().then((response) => { if (active) setImportant({ dates: response.dates, categories: response.categories }); }).catch(() => { if (active) setImportantError(true); });
    return () => { active = false; };
  }, []);

  // Remember module filter and layout (same store as other screens), without saving on first render.
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    const timer = window.setTimeout(() => { void saveScreenView("calendar", { ...saved, modules: modules.join("||"), statuses: status.join("||"), view }).catch(() => undefined); }, 700);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modules, status, view]);

  const gridStart = useMemo(() => { const first = new Date(cursor); first.setDate(1 - ((first.getDay() + 6) % 7)); return first; }, [cursor]);
  const cells = useMemo(() => Array.from({ length: 42 }, (_, index) => { const day = new Date(gridStart); day.setDate(gridStart.getDate() + index); return day; }), [gridStart]);
  const from = dayKey(cells[0]);
  const to = dayKey(cells[41]);
  const monthKey = dayKey(cursor).slice(0, 7);

  const allEvents = useMemo(() => buildCalendarEvents({ data, importantDates: important.dates, importantCategories: important.categories, personalDocs }, from, to), [data, important, personalDocs, from, to]);
  const overdue = (event: CalendarEvent) => event.kind === "due" && !event.done && event.date < today;
  const events = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return allEvents.filter((event) => {
      if (modules.length && !modules.includes(event.module)) return false;
      if (status.length && !status.some((name) => (name === "Done" ? event.done : name === "Open" ? !event.done : overdue(event)))) return false;
      if (needle && ![event.title, event.label, event.detail ?? "", event.module].join(" ").toLowerCase().includes(needle)) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allEvents, modules, status, query, today]);

  const byDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const event of events) {
      const last = event.endDate && event.endDate > event.date ? event.endDate : event.date;
      const stepper = new Date(`${event.date}T12:00:00`);
      for (let guard = 0; guard < 62; guard += 1) {
        const key = dayKey(stepper);
        if (key > last) break;
        if (key >= from && key <= to) map.set(key, [...(map.get(key) ?? []), event]);
        stepper.setDate(stepper.getDate() + 1);
      }
    }
    return map;
  }, [events, from, to]);

  const monthEvents = events.filter((event) => event.date.slice(0, 7) === monthKey || (event.endDate && event.date.slice(0, 7) <= monthKey && event.endDate.slice(0, 7) >= monthKey));
  const counts = useMemo(() => { const map = new Map<CalendarModule, number>(); for (const event of monthEvents) map.set(event.module, (map.get(event.module) ?? 0) + 1); return map; }, [monthEvents]);
  const overdueCount = monthEvents.filter(overdue).length;
  const agendaDays = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const event of monthEvents) map.set(event.date, [...(map.get(event.date) ?? []), event]);
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [monthEvents]);

  const shift = (months: number) => setCursor((value) => new Date(value.getFullYear(), value.getMonth() + months, 1));
  const monthTitle = cursor.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const dayEvents = openDay ? byDay.get(openDay) ?? [] : [];

  function EventRow({ event }: { event: CalendarEvent }) {
    const isOverdue = overdue(event);
    return <li className={`cal-event ${event.done ? "is-done" : ""}`} style={{ "--cal-color": CALENDAR_MODULE_COLORS[event.module] } as CSSProperties}>
      <span className="cal-event-bar" aria-hidden="true" />
      <div className="cal-event-main">
        <div className="cal-event-top"><strong>{event.title}</strong>
          {event.done ? <span className="cal-badge ok"><CheckCircle2 size={12} />Done</span> : isOverdue ? <span className="cal-badge bad"><TriangleAlert size={12} />Overdue</span> : null}
        </div>
        <p className="cal-event-meta"><span>{event.module}</span><span>{event.label}</span>{eventTimeText(event) && <span>{eventTimeText(event)}</span>}{event.amount && <span>{event.amount}</span>}</p>
        {event.detail && <p className="cal-event-detail">{event.detail}</p>}
      </div>
      <a className="button button-outline button-sm cal-open" href={appHref(event.page, event.recordId ? { id: event.recordId, mode: event.mode ?? "view" } : {})} target="_blank" rel="noopener noreferrer" title={event.recordId ? `Open this ${event.module.toLowerCase()} item in a new tab` : `Open ${event.page} in a new tab`}>Open<ArrowUpRight size={13} /></a>
    </li>;
  }

  return <div className="calendar-page">
    <Card className="cal-toolbar">
      <div className="cal-nav">
        <Button variant="outline" size="sm" type="button" aria-label="Previous month" onClick={() => shift(-1)}><ChevronLeft size={16} /></Button>
        <h2 className="cal-month">{monthTitle}</h2>
        <Button variant="outline" size="sm" type="button" aria-label="Next month" onClick={() => shift(1)}><ChevronRight size={16} /></Button>
        <Button variant="outline" size="sm" type="button" onClick={() => { const now = new Date(); setCursor(new Date(now.getFullYear(), now.getMonth(), 1)); }}>Today</Button>
        <div className="cal-view-toggle" role="group" aria-label="Calendar view">
          <button type="button" className={view === "month" ? "active" : ""} onClick={() => setView("month")}><CalendarDays size={14} />Month</button>
          <button type="button" className={view === "agenda" ? "active" : ""} onClick={() => setView("agenda")}><List size={14} />Agenda</button>
        </div>
      </div>
      <div className="cal-filters">
        <label className="cal-search"><Search size={14} /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search title, module, notes" aria-label="Search calendar" /></label>
        <MultiSelect options={[...CALENDAR_MODULES]} value={modules} onChange={setModules} allLabel="All modules" ariaLabel="Modules" />
        <MultiSelect options={STATUS_OPTIONS} value={status} onChange={setStatus} allLabel="All statuses" ariaLabel="Statuses" />
        {(modules.length > 0 || status.length > 0 || query) && <Button variant="ghost" size="sm" type="button" onClick={() => { setModules([]); setStatus([]); setQuery(""); }}>Clear</Button>}
      </div>
      <div className="cal-legend" aria-label="Items this month">
        <span className="cal-total"><strong>{monthEvents.length}</strong> this month{overdueCount > 0 && <em> · {overdueCount} overdue</em>}</span>
        {CALENDAR_MODULES.filter((name) => counts.has(name)).map((name) => <button type="button" key={name} className={`cal-chip ${modules.includes(name) ? "active" : ""}`} style={{ "--cal-color": CALENDAR_MODULE_COLORS[name] } as CSSProperties} onClick={() => setModules((current) => current.includes(name) ? current.filter((entry) => entry !== name) : [...current, name])} title={`Filter to ${name}`}><i />{name}<b>{counts.get(name)}</b></button>)}
      </div>
      {importantError && <p className="cal-note">Important dates could not be loaded, so they are not shown.</p>}
    </Card>

    {view === "month" ? <Card className="cal-card">
      <div className="cal-grid" role="grid" aria-label={monthTitle}>
        {WEEKDAYS.map((name) => <div className="cal-weekday" role="columnheader" key={name}>{name}</div>)}
        {cells.map((day) => {
          const key = dayKey(day);
          const list = byDay.get(key) ?? [];
          const outside = key.slice(0, 7) !== monthKey;
          return <button type="button" role="gridcell" key={key} className={`cal-cell ${outside ? "outside" : ""} ${key === today ? "today" : ""} ${list.length ? "has-events" : ""}`} onClick={() => setOpenDay(key)} aria-label={`${longDate(key)}, ${list.length} item${list.length === 1 ? "" : "s"}`}>
            <span className="cal-daynum">{day.getDate()}</span>
            <span className="cal-chips">
              {list.slice(0, MAX_CHIPS).map((event) => <span key={`${event.id}-${key}`} className={`cal-pill ${event.done ? "is-done" : ""} ${overdue(event) ? "is-overdue" : ""}`} style={{ "--cal-color": CALENDAR_MODULE_COLORS[event.module] } as CSSProperties}>{event.title}</span>)}
              {list.length > MAX_CHIPS && <span className="cal-more">+{list.length - MAX_CHIPS} more</span>}
            </span>
            {list.length > 0 && <span className="cal-dots" aria-hidden="true">{Array.from(new Set(list.map((event) => event.module))).slice(0, 4).map((name) => <i key={name} style={{ background: CALENDAR_MODULE_COLORS[name] }} />)}</span>}
          </button>;
        })}
      </div>
    </Card> : <Card className="cal-card cal-agenda">
      {agendaDays.length === 0 ? <EmptyState icon={<CalendarDays size={22} />} title="Nothing this month" description="No dated items match the current filters." /> : agendaDays.map(([key, list]) => <section key={key} className={key === today ? "is-today" : ""}>
        <button type="button" className="cal-agenda-date" onClick={() => setOpenDay(key)}><strong>{shortDate(key)}</strong>{key === today && <span>Today</span>}<em>{list.length}</em></button>
        <ul className="cal-events">{list.map((event) => <EventRow key={event.id} event={event} />)}</ul>
      </section>)}
    </Card>}

    {openDay && <Modal title={longDate(openDay)} onClose={() => setOpenDay(null)} className="cal-day-modal">
      {dayEvents.length === 0 ? <p className="cal-empty">Nothing is scheduled for this day{modules.length || status.length || query ? " with the current filters" : ""}.</p>
        : <ul className="cal-events">{dayEvents.map((event) => <EventRow key={event.id} event={event} />)}</ul>}
    </Modal>}
  </div>;
}
