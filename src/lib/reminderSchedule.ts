import type { Reminder, ReminderRepeat } from "../types";

export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_MS = 86400000;

export const isNote = (reminder: Pick<Reminder, "kind">) => reminder.kind === "note";

export function parseDay(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const dayDiff = (a: Date, b: Date) => Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY_MS);
const weekStart = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate() - date.getDay());
const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();

export function isRepeating(reminder: Pick<Reminder, "repeat" | "kind">): boolean {
  return !isNote(reminder) && Boolean(reminder.repeat && reminder.repeat.unit !== "none");
}

function matchesPattern(reminder: Pick<Reminder, "date" | "repeat" | "kind">, day: Date): boolean {
  const start = parseDay(reminder.date);
  if (!start) return false;
  const repeat = reminder.repeat;
  if (!repeat || repeat.unit === "none" || isNote(reminder)) return dayDiff(start, day) === 0;
  if (dayDiff(start, day) < 0) return false;
  const every = Math.max(1, Math.floor(repeat.every || 1));
  if (repeat.unit === "daily") return dayDiff(start, day) % every === 0;
  if (repeat.unit === "weekly") {
    const weeks = Math.round((weekStart(day).getTime() - weekStart(start).getTime()) / (7 * DAY_MS));
    const days = repeat.days?.length ? repeat.days : [start.getDay()];
    return weeks % every === 0 && days.includes(day.getDay());
  }
  if (repeat.unit === "monthly") {
    const months = (day.getFullYear() - start.getFullYear()) * 12 + day.getMonth() - start.getMonth();
    return months % every === 0 && day.getDate() === Math.min(start.getDate(), daysInMonth(day.getFullYear(), day.getMonth()));
  }
  const years = day.getFullYear() - start.getFullYear();
  return years % every === 0 && day.getMonth() === start.getMonth()
    && day.getDate() === Math.min(start.getDate(), daysInMonth(day.getFullYear(), day.getMonth()));
}

const lastDayCache = new Map<string, Date | null>();

/** Last day of an "after N occurrences" repeat, or null when it is not count-limited. */
function countLastDay(reminder: Pick<Reminder, "date" | "repeat" | "kind">): Date | null {
  const repeat = reminder.repeat;
  const start = parseDay(reminder.date);
  if (!repeat || !start || !repeat.count || repeat.count < 1) return null;
  const key = `${reminder.date}|${JSON.stringify(repeat)}`;
  if (lastDayCache.has(key)) return lastDayCache.get(key) ?? null;
  let seen = 0;
  let last: Date | null = null;
  const limit = 366 * 60;
  for (let offset = 0; offset <= limit && seen < repeat.count; offset += 1) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
    if (matchesPattern(reminder, day)) { seen += 1; last = day; }
  }
  if (lastDayCache.size > 200) lastDayCache.clear();
  lastDayCache.set(key, last);
  return last;
}

export function occursOn(reminder: Pick<Reminder, "date" | "repeat" | "kind">, day: Date): boolean {
  if (!matchesPattern(reminder, day)) return false;
  const repeat = reminder.repeat;
  if (!repeat || repeat.unit === "none" || isNote(reminder)) return true;
  if (repeat.until) {
    const until = parseDay(repeat.until);
    if (until && dayDiff(until, day) > 0) return false;
  }
  if (repeat.count) {
    const last = countLastDay(reminder);
    if (last && dayDiff(last, day) > 0) return false;
  }
  return true;
}

/** First day on or after `from` the reminder occurs, or null when a repeat has ended. */
export function nextOccurrence(reminder: Pick<Reminder, "date" | "repeat" | "kind">, from: Date): Date | null {
  const start = parseDay(reminder.date);
  if (!start) return null;
  if (!isRepeating(reminder)) return start;
  const every = Math.max(1, Math.floor(reminder.repeat?.every || 1));
  const span = Math.min(4000, 400 * every);
  const first = dayDiff(start, from) > 0 ? startOfDay(from) : start;
  for (let offset = 0; offset <= span; offset += 1) {
    const day = new Date(first.getFullYear(), first.getMonth(), first.getDate() + offset);
    if (occursOn(reminder, day)) return day;
  }
  return null;
}

const doneSet = (reminder: Pick<Reminder, "doneDates">) => new Set(reminder.doneDates ?? []);

/** True while a repeating reminder has a snoozed occurrence waiting for its new date. */
export function snoozeActive(reminder: Pick<Reminder, "doneDates" | "snoozedFrom" | "snoozedUntil" | "repeat" | "kind">): boolean {
  return isRepeating(reminder) && Boolean(reminder.snoozedFrom && reminder.snoozedUntil) && !doneSet(reminder).has(reminder.snoozedFrom as string);
}

/** First occurrence on or after `from` that has not been ticked off. */
function nextUndone(reminder: Pick<Reminder, "date" | "repeat" | "kind" | "doneDates">, from: Date): Date | null {
  // Ticks recorded for dates that have not arrived yet are ignored, so repeated clicks can never push the reminder ahead.
  const todayKey = dayKey(new Date());
  const done = new Set([...doneSet(reminder)].filter((day) => day <= todayKey));
  let cursor = from;
  for (let guard = 0; guard < 400; guard += 1) {
    const next = nextOccurrence(reminder, cursor);
    if (!next) return null;
    if (!done.has(dayKey(next))) return next;
    cursor = new Date(next.getFullYear(), next.getMonth(), next.getDate() + 1);
  }
  return null;
}

/** Date the list, cards and dashboards should treat as "due": the next un-ticked occurrence (or snoozed date) for repeats. */
export function effectiveDate(reminder: Pick<Reminder, "date" | "repeat" | "kind" | "doneDates" | "snoozedFrom" | "snoozedUntil">, now = new Date()): string {
  if (!isRepeating(reminder)) return reminder.date;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const snoozed = snoozeActive(reminder);
  const from = snoozed ? parseDay(reminder.snoozedFrom as string) : null;
  const after = from ? new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1) : today;
  const next = nextUndone(reminder, after < today ? today : after);
  const candidates = [next ? dayKey(next) : "", snoozed ? (reminder.snoozedUntil as string) : ""].filter(Boolean).sort();
  return candidates[0] ?? reminder.date;
}

/** The occurrence a "Done" tick applies to right now (the snoozed one, or the next un-ticked one). */
export function currentOccurrence(reminder: Pick<Reminder, "date" | "repeat" | "kind" | "doneDates" | "snoozedFrom" | "snoozedUntil">, now = new Date()): string | null {
  if (snoozeActive(reminder)) return reminder.snoozedFrom as string;
  const next = nextUndone(reminder, new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  return next ? dayKey(next) : null;
}

export function lastDoneDate(reminder: Pick<Reminder, "doneDates">): string {
  const sorted = [...(reminder.doneDates ?? [])].sort();
  return sorted[sorted.length - 1] ?? "";
}

/** Marks the reminder done. A repeating reminder only ticks off its current occurrence and stays active. */
export function markDone<T extends Reminder>(reminder: T, now = new Date()): T {
  if (!isRepeating(reminder)) return { ...reminder, completed: true };
  const occurrence = currentOccurrence(reminder, now);
  if (!occurrence || occurrence > dayKey(now)) return reminder;
  const doneDates = occurrence ? [...new Set([...(reminder.doneDates ?? []), occurrence])].sort().slice(-120) : reminder.doneDates;
  const { snoozedFrom: _from, snoozedUntil: _until, ...rest } = reminder;
  void _from; void _until;
  return { ...rest, doneDates } as T;
}

/** Toggle used by the tick button: ticks the current occurrence, or resumes / reopens when already finished. */
export function toggleDone<T extends Reminder>(reminder: T, now = new Date()): T {
  if (reminder.completed) return { ...reminder, completed: false };
  return markDone(reminder, now);
}

/** Moves the reminder to a new date. Repeating reminders only move the current occurrence. */
export function snoozeTo<T extends Reminder>(reminder: T, until: string, now = new Date()): T {
  if (!isRepeating(reminder)) return { ...reminder, date: until, completed: false };
  const occurrence = currentOccurrence(reminder, now);
  return occurrence ? { ...reminder, snoozedFrom: occurrence, snoozedUntil: until } : reminder;
}

export function formatTime(time: string | undefined): string {
  if (!time || !/^\d{2}:\d{2}$/.test(time)) return "";
  const [hours, minutes] = time.split(":").map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}

export function describeRepeat(repeat: ReminderRepeat | undefined): string {
  if (!repeat || repeat.unit === "none") return "Does not repeat";
  const every = Math.max(1, Math.floor(repeat.every || 1));
  const unit = { daily: "day", weekly: "week", monthly: "month", yearly: "year" }[repeat.unit];
  const base = every === 1 ? { daily: "Daily", weekly: "Weekly", monthly: "Monthly", yearly: "Yearly" }[repeat.unit] : `Every ${every} ${unit}s`;
  const days = repeat.unit === "weekly" && repeat.days?.length && repeat.days.length < 7 ? ` on ${[...repeat.days].sort().map((day) => WEEKDAY_SHORT[day]).join(", ")}` : "";
  const ends = repeat.count ? `${repeat.count} time${repeat.count === 1 ? "" : "s"}` : repeat.until ? `until ${repeat.until}` : "forever";
  return `${base}${days} · ${ends}`;
}

/** e.g. "9:30 AM · Weekly on Mon, Wed · forever". */
export function describeSchedule(reminder: Pick<Reminder, "time" | "repeat" | "kind">): string {
  if (isNote(reminder)) return "";
  const parts = [formatTime(reminder.time), isRepeating(reminder) ? describeRepeat(reminder.repeat) : ""].filter(Boolean);
  return parts.join(" · ");
}

/** Default slot used when a note becomes a reminder: the next whole hour today, or 9 AM tomorrow late in the evening. */
export function defaultReminderSlot(now = new Date()): { date: string; time: string } {
  if (now.getHours() >= 22) return { date: dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)), time: "09:00" };
  return { date: dayKey(now), time: `${String(now.getHours() + 1).padStart(2, "0")}:00` };
}

/** A repeating reminder can only be ticked once its occurrence has arrived; before that it just waits for its date. */
export function canMarkDone(reminder: Reminder, now = new Date()): boolean {
  if (reminder.completed || !isRepeating(reminder)) return true;
  const occurrence = currentOccurrence(reminder, now);
  return Boolean(occurrence && occurrence <= dayKey(now));
}

/** The date the reminder will come back on after the current occurrence is ticked off (ignores whether it is due yet). */
export function nextRepeatDate(reminder: Reminder, now = new Date()): string {
  const occurrence = currentOccurrence(reminder, now);
  if (!occurrence) return "";
  const done = { ...reminder, doneDates: [...(reminder.doneDates ?? []), occurrence], snoozedFrom: undefined, snoozedUntil: undefined };
  const after = parseDay(occurrence);
  if (!after) return "";
  const next = nextOccurrence(done, new Date(after.getFullYear(), after.getMonth(), after.getDate() + 1));
  return next ? dayKey(next) : "";
}
