import { DEFAULT_ISSUE_CLOSED_STATUSES, type ImportantDate, type ImportantDateCategory, type Page, type PersonalRecord, type TrackerData } from "../types";
import { dayKey, describeRepeat, formatTime, isNote, isRepeating, occursOn, parseDay } from "./reminderSchedule";

export const CALENDAR_MODULES = [
  "Notes & reminders", "Important dates", "Subscriptions & bills", "Issues & maintenance", "Vehicles", "Personal documents",
  "Education & careers", "Schools & Colleges", "Training & classes", "Asset manager", "Family", "Cooking", "Shopping trips",
] as const;
export type CalendarModule = (typeof CALENDAR_MODULES)[number];

/** Colours are fixed per module so the grid, legend and popup agree. */
export const CALENDAR_MODULE_COLORS: Record<CalendarModule, string> = {
  "Notes & reminders": "#2f7d57", "Important dates": "#c2410c", "Subscriptions & bills": "#2563eb", "Issues & maintenance": "#b45309",
  Vehicles: "#0e7490", "Personal documents": "#7c3aed", "Education & careers": "#be185d", "Schools & Colleges": "#db2777",
  "Training & classes": "#4f46e5", "Asset manager": "#047857", Family: "#e11d48", Cooking: "#ca8a04", "Shopping trips": "#64748b",
};

export interface CalendarEvent {
  id: string;
  date: string;
  /** Last day for multi-day events (holidays). Defaults to `date`. */
  endDate?: string;
  title: string;
  module: CalendarModule;
  /** What kind of date this is, e.g. "Bill due", "Expires". */
  label: string;
  /** "due" items can be overdue; "event" items are simply on that day. */
  kind: "due" | "event";
  done: boolean;
  time?: string;
  detail?: string;
  amount?: string;
  page: Page;
  /** Record to open in its own view/edit screen. Empty means only the module page can be opened. */
  recordId?: string;
  mode?: "view" | "edit";
}

export interface CalendarSources {
  data: TrackerData;
  importantDates: ImportantDate[];
  importantCategories: ImportantDateCategory[];
  personalDocs: PersonalRecord[] | null;
}

function money(value: number | null | undefined, currency = "INR") {
  if (value === null || value === undefined || !Number.isFinite(value)) return undefined;
  try { return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0 }).format(value); } catch { return String(value); }
}

const validDay = (value: string | undefined | null): value is string => Boolean(value && parseDay(value));

/** Builds every dated item that falls between `from` and `to` (inclusive, YYYY-MM-DD). */
export function buildCalendarEvents(sources: CalendarSources, from: string, to: string): CalendarEvent[] {
  const { data } = sources;
  const out: CalendarEvent[] = [];
  const within = (date: string) => date >= from && date <= to;
  const push = (event: CalendarEvent) => {
    const end = event.endDate && event.endDate > event.date ? event.endDate : event.date;
    if (end >= from && event.date <= to) out.push(event);
  };
  const closed = new Set<string>([...DEFAULT_ISSUE_CLOSED_STATUSES, ...(data.issueClosedStatuses ?? [])]);

  // Notes & reminders (repeats expanded day by day inside the range)
  const start = parseDay(from);
  const end = parseDay(to);
  for (const reminder of data.reminders ?? []) {
    if (isNote(reminder) || !validDay(reminder.date)) continue;
    const base = { recordId: reminder.id, mode: "view" as const, module: "Notes & reminders" as const, page: "Notes & reminders" as Page, kind: "due" as const, time: reminder.time || undefined, detail: [isRepeating(reminder) ? describeRepeat(reminder.repeat) : "", reminder.details?.split("\n")[0]].filter(Boolean).join(" · ") || undefined };
    if (!isRepeating(reminder)) {
      if (within(reminder.date)) push({ ...base, id: `rem:${reminder.id}:${reminder.date}`, date: reminder.date, title: reminder.title || "Reminder", label: "Reminder", done: reminder.completed });
      continue;
    }
    if (!start || !end) continue;
    const done = new Set(reminder.doneDates ?? []);
    for (let cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + 1)) {
      if (!occursOn(reminder, cursor)) continue;
      const key = dayKey(cursor);
      if (reminder.completed && key > (Array.from(done).sort().pop() ?? "")) continue;
      push({ ...base, id: `rem:${reminder.id}:${key}`, date: key, title: reminder.title || "Reminder", label: "Repeating reminder", done: done.has(key) });
    }
  }

  // Important dates
  const categoryNames = new Map(sources.importantCategories.map((category) => [category.id, category.name]));
  for (const entry of sources.importantDates) {
    if (!validDay(entry.date)) continue;
    push({ recordId: entry.id, mode: "view", id: `imp:${entry.id}`, date: entry.date, title: entry.title, module: "Important dates", label: categoryNames.get(entry.categoryId) ?? "Important date", kind: "event", done: false, detail: [entry.person, entry.note].filter(Boolean).join(" · ") || undefined, page: "Important dates" });
  }

  // Subscriptions & bills
  for (const account of data.subscriptions ?? []) {
    for (const transaction of account.transactions ?? []) {
      if (!validDay(transaction.dueDate)) continue;
      push({ recordId: transaction.id, mode: "edit", id: `sub:${transaction.id}`, date: transaction.dueDate, title: account.name, module: "Subscriptions & bills", label: transaction.paid ? "Paid" : "Bill due", kind: "due", done: transaction.paid, amount: money(transaction.amount, account.currency), detail: [account.provider, transaction.type].filter(Boolean).join(" · ") || undefined, page: "Subscriptions & bills" });
    }
  }

  // Issues & maintenance
  for (const issue of data.issueRecords ?? []) {
    if (!validDay(issue.dueDate)) continue;
    push({ recordId: issue.id, mode: "edit", id: `iss:${issue.id}`, date: issue.dueDate, title: issue.title, module: "Issues & maintenance", label: `Expected completion · ${issue.priority}`, kind: "due", done: closed.has(issue.status), detail: [issue.status, issue.assetName, issue.assignedTo].filter(Boolean).join(" · ") || undefined, amount: money(issue.estimatedCost), page: "Issues & maintenance" });
  }

  // Vehicles
  const vehicles = new Map((data.vehicles ?? []).map((vehicle) => [vehicle.id, vehicle.name]));
  for (const job of data.vehicleMaintenance ?? []) {
    if (!validDay(job.nextDueDate)) continue;
    push({ recordId: job.id, mode: "edit", id: `veh:${job.id}`, date: job.nextDueDate, title: `${vehicles.get(job.vehicleId) ?? "Vehicle"} · ${job.type}`, module: "Vehicles", label: "Service due", kind: "due", done: false, detail: job.description || undefined, page: "Vehicles" });
  }

  // Personal documents
  for (const record of sources.personalDocs ?? []) {
    if (record.isArchived === true || !validDay(record.dueDate)) continue;
    push({ recordId: record.id, mode: "edit", id: `doc:${record.id}`, date: record.dueDate, title: record.title, module: "Personal documents", label: "Document due", kind: "due", done: false, detail: [record.type, record.holder].filter(Boolean).join(" · ") || undefined, page: "Personal documents" });
  }

  // Education & careers
  for (const qualification of data.professionalQualifications ?? []) {
    if (!validDay(qualification.expiryDate)) continue;
    push({ recordId: qualification.id, mode: "edit", id: `qual:${qualification.id}`, date: qualification.expiryDate, title: qualification.name, module: "Education & careers", label: "Expires", kind: "due", done: false, detail: qualification.issuer || undefined, page: "Education & careers" });
  }

  // Schools & colleges
  for (const record of data.educationRecords ?? []) {
    const who = record.studentName || record.institution;
    for (const exam of record.exams ?? []) if (validDay(exam.date)) push({ recordId: record.id, mode: "edit", id: `exam:${exam.id}`, date: exam.date, title: `${exam.name || exam.subject} · ${who}`, module: "Schools & Colleges", label: "Exam", kind: "event", done: exam.marksObtained !== null && exam.marksObtained !== undefined, detail: [exam.subject, exam.assessmentType].filter(Boolean).join(" · ") || undefined, page: "Schools & Colleges" });
    for (const work of record.assignments ?? []) if (validDay(work.date)) push({ recordId: record.id, mode: "edit", id: `asg:${work.id}`, date: work.date, title: `${work.title || work.subject} · ${who}`, module: "Schools & Colleges", label: "Assignment", kind: "due", done: work.completed, detail: [work.subject, work.type].filter(Boolean).join(" · ") || undefined, page: "Schools & Colleges" });
    for (const charge of record.feeCharges ?? []) if (validDay(charge.dueDate)) push({ recordId: record.id, mode: "edit", id: `fee:${charge.id}`, date: charge.dueDate, title: `${charge.description || charge.feeType} · ${who}`, module: "Schools & Colleges", label: "Fee due", kind: "due", done: false, amount: money(charge.amount, record.currency), detail: charge.period || undefined, page: "Schools & Colleges" });
    for (const holiday of record.schoolHolidays ?? []) if (validDay(holiday.startDate)) push({ recordId: record.id, mode: "edit", id: `hol:${holiday.id}`, date: holiday.startDate, endDate: validDay(holiday.endDate) ? holiday.endDate : undefined, title: `${holiday.name} · ${record.institution || who}`, module: "Schools & Colleges", label: "Holiday", kind: "event", done: false, page: "Schools & Colleges" });
  }

  // Training & classes
  for (const session of data.trainingSessions ?? []) {
    if (!validDay(session.date)) continue;
    push({ recordId: session.id, mode: "edit", id: `trn:${session.id}`, date: session.date, title: session.courseName || session.topic, module: "Training & classes", label: "Class", kind: "event", done: false, time: session.startTime || undefined, detail: [session.topic, session.instructor, session.institution].filter(Boolean).join(" · ") || undefined, page: "Training & classes" });
  }

  // Assets
  for (const asset of data.assets ?? []) {
    if (!validDay(asset.maturityDate)) continue;
    push({ recordId: asset.id, mode: "edit", id: `ast:${asset.id}`, date: asset.maturityDate, title: asset.name, module: "Asset manager", label: "Matures", kind: "event", done: false, amount: money(asset.maturityAmount ?? asset.currentValue, asset.currency), detail: [asset.type, asset.institution].filter(Boolean).join(" · ") || undefined, page: "Asset manager" });
  }

  // Family birthdays and anniversaries repeat every year
  const years: number[] = [];
  if (start && end) for (let year = start.getFullYear(); year <= end.getFullYear(); year += 1) years.push(year);
  for (const member of data.familyMembers ?? []) {
    for (const [source, label] of [[member.dateOfBirth, "Birthday"], [member.marriageDate, "Anniversary"]] as const) {
      const base = parseDay(source ?? "");
      if (!base) continue;
      for (const year of years) {
        const day = dayKey(new Date(year, base.getMonth(), base.getDate()));
        const age = year - base.getFullYear();
        push({ recordId: member.id, mode: "edit", id: `fam:${member.id}:${label}:${year}`, date: day, title: `${member.name} · ${label}`, module: "Family", label, kind: "event", done: false, detail: age > 0 ? `${age} ${label === "Birthday" ? "years old" : "years"}` : undefined, page: "Family" });
      }
    }
  }

  // Cooking plans & shopping trips
  for (const plan of data.cookingPlans ?? []) if (validDay(plan.date)) push({ id: `cook:${plan.id}`, date: plan.date, title: plan.name, module: "Cooking", label: "Planned meal", kind: "event", done: plan.status === "Cooked", detail: plan.notes || undefined, page: "Cooking" });
  for (const trip of data.trips ?? []) if (validDay(trip.date)) push({ id: `trip:${trip.id}`, date: trip.date, title: trip.store || "Shopping trip", module: "Shopping trips", label: "Shopping trip", kind: "event", done: true, detail: trip.notes || undefined, page: "Shopping trips" });

  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "99").localeCompare(b.time ?? "99") || a.title.localeCompare(b.title));
}

export function eventTimeText(event: CalendarEvent) {
  return event.time ? (/^\d{2}:\d{2}$/.test(event.time) ? formatTime(event.time) : event.time) : "";
}
