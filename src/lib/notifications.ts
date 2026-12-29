import type { ImportantDate, Reminder } from "../types";
import { dayKey, formatTime, isNote, isRepeating, occursOn, snoozeActive } from "./reminderSchedule";

export type NotificationSource = "reminder" | "important" | "recurring" | "system";
export type NotificationTone = "danger" | "warn" | "info";

export interface NotificationSettings {
  toasts: boolean;
  digestMinutes: number;
  toastSeconds: number;
  maxVisible: number;
  /** Stop alerting for notes more than this many days overdue (0 = never stop). */
  maxOverdueDays: number;
  /** Replace a burst of popups with one summary popup. */
  groupToasts: boolean;
  position: "bottom-right" | "top-right";
  quietEnabled: boolean;
  quietFrom: string;
  quietTo: string;
  desktop: boolean;
  sources: { reminders: boolean; importantDates: boolean; recurring: boolean };
}

export interface RecurringReminder {
  id: string;
  title: string;
  message: string;
  everyMinutes: number;
  enabled: boolean;
  startTime: string;
  endTime: string;
  days: number[];
  lastFiredAt: number;
}

export interface NotificationItem {
  id: string;
  key: string;
  source: NotificationSource;
  sourceId: string;
  title: string;
  message: string;
  tone: NotificationTone;
  createdAt: number;
  read: boolean;
}

export interface NotificationState {
  settings: NotificationSettings;
  recurring: RecurringReminder[];
  inbox: NotificationItem[];
  lastShown: Record<string, number>;
  snoozed: Record<string, number>;
}

export interface Candidate {
  key: string;
  source: NotificationSource;
  sourceId: string;
  title: string;
  message: string;
  tone: NotificationTone;
  /** Re-notify interval from a linked alert; falls back to the global "Repeat due items" setting. */
  repeatMinutes?: number;
}

export const STORAGE_KEY = "myfinance-tracker.notifications.v1";
export const INBOX_LIMIT = 100;

export const DEFAULT_SETTINGS: NotificationSettings = {
  toasts: true,
  digestMinutes: 60,
  toastSeconds: 8,
  maxVisible: 3,
  maxOverdueDays: 14,
  groupToasts: true,
  position: "bottom-right",
  quietEnabled: false,
  quietFrom: "22:00",
  quietTo: "07:00",
  desktop: false,
  sources: { reminders: true, importantDates: true, recurring: true },
};

export const EMPTY_STATE: NotificationState = { settings: DEFAULT_SETTINGS, recurring: [], inbox: [], lastShown: {}, snoozed: {} };

export const INTERVAL_OPTIONS: { value: number; label: string }[] = [
  { value: 15, label: "Every 15 minutes" },
  { value: 30, label: "Every 30 minutes" },
  { value: 60, label: "Every hour" },
  { value: 120, label: "Every 2 hours" },
  { value: 240, label: "Every 4 hours" },
  { value: 480, label: "Every 8 hours" },
  { value: 1440, label: "Once a day" },
];

export const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asTime(value: unknown, fallback: string): string {
  return typeof value === "string" && /^\d{2}:\d{2}$/.test(value) ? value : fallback;
}

export function loadNotificationState(): NotificationState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw) as Partial<NotificationState>;
    const settings = (parsed.settings ?? {}) as Partial<NotificationSettings>;
    const sources = (settings.sources ?? {}) as Partial<NotificationSettings["sources"]>;
    return {
      settings: {
        toasts: settings.toasts !== false,
        digestMinutes: asNumber(settings.digestMinutes, DEFAULT_SETTINGS.digestMinutes),
        toastSeconds: asNumber(settings.toastSeconds, DEFAULT_SETTINGS.toastSeconds),
        maxVisible: Math.min(5, Math.max(1, asNumber(settings.maxVisible, DEFAULT_SETTINGS.maxVisible))),
        maxOverdueDays: Math.max(0, asNumber(settings.maxOverdueDays, DEFAULT_SETTINGS.maxOverdueDays)),
        groupToasts: settings.groupToasts !== false,
        position: settings.position === "top-right" ? "top-right" : "bottom-right",
        quietEnabled: settings.quietEnabled === true,
        quietFrom: asTime(settings.quietFrom, DEFAULT_SETTINGS.quietFrom),
        quietTo: asTime(settings.quietTo, DEFAULT_SETTINGS.quietTo),
        desktop: settings.desktop === true,
        sources: { reminders: sources.reminders !== false, importantDates: sources.importantDates !== false, recurring: sources.recurring !== false },
      },
      recurring: Array.isArray(parsed.recurring) ? parsed.recurring.filter((entry): entry is RecurringReminder => typeof entry?.id === "string" && typeof entry.title === "string") : [],
      inbox: Array.isArray(parsed.inbox) ? parsed.inbox.filter((entry): entry is NotificationItem => typeof entry?.id === "string").slice(0, INBOX_LIMIT) : [],
      lastShown: parsed.lastShown && typeof parsed.lastShown === "object" ? parsed.lastShown : {},
      snoozed: parsed.snoozed && typeof parsed.snoozed === "object" ? parsed.snoozed : {},
    };
  } catch {
    return EMPTY_STATE;
  }
}

export function saveNotificationState(state: NotificationState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage can be unavailable (private window); notifications still work for this session.
  }
}

function minutesOf(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours || 0) * 60 + (minutes || 0);
}

export function inWindow(now: Date, from: string, to: string): boolean {
  const current = now.getHours() * 60 + now.getMinutes();
  const start = minutesOf(from);
  const end = minutesOf(to);
  if (start === end) return true;
  return start < end ? current >= start && current < end : current >= start || current < end;
}

export function inQuietHours(settings: NotificationSettings, now: Date): boolean {
  return settings.quietEnabled && inWindow(now, settings.quietFrom, settings.quietTo);
}

function localDay(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function daysBetween(now: Date, isoDate: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return null;
  const [year, month, day] = isoDate.slice(0, 10).split("-").map(Number);
  const target = new Date(year, month - 1, day).getTime();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((target - start) / 86400000);
}

export function relativeDay(days: number): string {
  if (days < 0) return `Overdue by ${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"}`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `Due in ${days} days`;
}

export function dueCandidates(reminders: Reminder[], importantDates: ImportantDate[], settings: NotificationSettings, now: Date, linkedAlerts: RecurringReminder[] = []): Candidate[] {
  const out: Candidate[] = [];
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  if (settings.sources.reminders) {
    for (const reminder of reminders) {
      if (reminder.completed || reminder.alerts !== true) continue;
      const linked = reminder.alertId ? linkedAlerts.find((entry) => entry.id === reminder.alertId && entry.enabled) : undefined;
      if (linked) {
        if (linked.days.length && !linked.days.includes(now.getDay())) continue;
        if (!inWindow(now, linked.startTime, linked.endTime)) continue;
      }
      if (isNote(reminder)) {
        const firstLine = reminder.details.split("\n").map((line) => line.trim()).find(Boolean) ?? "";
        const base = firstLine ? (firstLine.length > 90 ? `${firstLine.slice(0, 87)}…` : firstLine) : "Pinned note";
        out.push({ key: `note:${reminder.id}`, source: "reminder", sourceId: reminder.id, title: reminder.title || "Note", message: linked?.message ? `${base} · ${linked.message}` : base, tone: "info", repeatMinutes: linked ? linked.everyMinutes : undefined });
        continue;
      }
      const extra = linked?.message ? ` · ${linked.message}` : "";
      const at = reminder.time ? ` at ${formatTime(reminder.time)}` : "";
      const afterTime = !reminder.time || nowMinutes >= minutesOf(reminder.time);
      const repeatMinutes = linked ? linked.everyMinutes : undefined;
      if (isRepeating(reminder)) {
        const done = new Set(reminder.doneDates ?? []);
        const snoozed = snoozeActive(reminder);
        const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
        const dates = new Set<string>();
        if (snoozed) dates.add(reminder.snoozedUntil as string);
        for (const day of [now, tomorrow]) {
          const key = dayKey(day);
          if (occursOn(reminder, day) && !done.has(key) && !(snoozed && reminder.snoozedFrom === key)) dates.add(key);
        }
        for (const date of dates) {
          const days = daysBetween(now, date);
          if (days === null || days > 1) continue;
          if (days === 0 && !afterTime) continue;
          if (days < 0 && settings.maxOverdueDays > 0 && days < -settings.maxOverdueDays) continue;
          out.push({
            key: `reminder:${reminder.id}:${date}`, source: "reminder", sourceId: reminder.id, title: reminder.title || "Reminder",
            message: `${days < 0 ? relativeDay(days) : days === 0 ? "Due today" : "Due tomorrow"}${days >= 0 ? at : ""}${extra}`,
            tone: days < 0 ? "danger" : days === 0 ? "warn" : "info", repeatMinutes,
          });
        }
        continue;
      }
      const days = daysBetween(now, reminder.date);
      if (days === null || days > 1) continue;
      if (settings.maxOverdueDays > 0 && days < -settings.maxOverdueDays) continue;
      if (days === 0 && !afterTime) continue;
      const bucket = days < 0 ? "overdue" : days === 0 ? "today" : "tomorrow";
      out.push({
        key: `reminder:${reminder.id}:${bucket}`, source: "reminder", sourceId: reminder.id, title: reminder.title || "Reminder",
        message: `${relativeDay(days)}${days >= 0 ? at : ""}${extra}`, tone: days < 0 ? "danger" : days === 0 ? "warn" : "info", repeatMinutes,
      });
    }
  }
  if (settings.sources.importantDates) {
    for (const entry of importantDates) {
      if (entry.alerts !== true) continue;
      const days = daysBetween(now, entry.date);
      if (days === null || days < 0 || days > 3) continue;
      out.push({
        key: `important:${entry.id}:${days === 0 ? "today" : "soon"}`, source: "important", sourceId: entry.id, title: entry.title || "Important date",
        message: days === 0 ? "Today" : `In ${days} day${days === 1 ? "" : "s"}${entry.person ? ` · ${entry.person}` : ""}`, tone: days === 0 ? "warn" : "info",
      });
    }
  }
  return out;
}

export function recurringDue(entry: RecurringReminder, now: Date): boolean {
  if (!entry.enabled || !entry.title.trim()) return false;
  if (entry.days.length && !entry.days.includes(now.getDay())) return false;
  if (!inWindow(now, entry.startTime, entry.endTime)) return false;
  return now.getTime() - entry.lastFiredAt >= entry.everyMinutes * 60000;
}

export function timeAgo(timestamp: number, now: number): string {
  const minutes = Math.max(0, Math.round((now - timestamp) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

export function describeRecurring(entry: RecurringReminder): string {
  const interval = INTERVAL_OPTIONS.find((option) => option.value === entry.everyMinutes)?.label ?? `Every ${entry.everyMinutes} min`;
  const days = entry.days.length && entry.days.length < 7 ? ` · ${entry.days.map((day) => DAY_LABELS[day]).join(", ")}` : "";
  const window = entry.startTime === entry.endTime ? "all day" : `${entry.startTime}–${entry.endTime}`;
  return `${interval} · ${window}${days}`;
}

export function todayKey(now: Date): string {
  return localDay(now);
}

/** One line describing a burst of alerts, e.g. "2 overdue · 1 due today · 3 coming up". */
export function summarizeAlerts(items: Array<Pick<NotificationItem, "tone">>): string {
  const overdue = items.filter((item) => item.tone === "danger").length;
  const today = items.filter((item) => item.tone === "warn").length;
  const soon = items.length - overdue - today;
  return [overdue && `${overdue} overdue`, today && `${today} due today`, soon && `${soon} coming up`].filter(Boolean).join(" · ");
}
