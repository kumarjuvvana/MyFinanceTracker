import { dayKey } from "./reminderSchedule";

export const DUE_RANGE_OPTIONS = ["Overdue", "Today", "Tomorrow", "This week", "Next week", "This month", "Next month", "Next 3 months", "Next 6 months", "This year", "Next year"] as const;
export type DueRange = typeof DUE_RANGE_OPTIONS[number];

const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const mondayOf = (date: Date) => addDays(date, -((date.getDay() + 6) % 7));

/** Inclusive YYYY-MM-DD bounds for a due range ("" means open-ended). Weeks run Monday to Sunday. */
export function dueRangeBounds(range: string, now = new Date()): { from: string; to: string } | null {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const key = dayKey;
  switch (range) {
    case "Overdue": return { from: "", to: key(addDays(today, -1)) };
    case "Today": return { from: key(today), to: key(today) };
    case "Tomorrow": return { from: key(addDays(today, 1)), to: key(addDays(today, 1)) };
    case "This week": { const start = mondayOf(today); return { from: key(start), to: key(addDays(start, 6)) }; }
    case "Next week": { const start = addDays(mondayOf(today), 7); return { from: key(start), to: key(addDays(start, 6)) }; }
    case "This month": return { from: key(new Date(today.getFullYear(), today.getMonth(), 1)), to: key(new Date(today.getFullYear(), today.getMonth() + 1, 0)) };
    case "Next month": return { from: key(new Date(today.getFullYear(), today.getMonth() + 1, 1)), to: key(new Date(today.getFullYear(), today.getMonth() + 2, 0)) };
    case "Next 3 months": return { from: key(today), to: key(addDays(new Date(today.getFullYear(), today.getMonth() + 3, today.getDate()), -1)) };
    case "Next 6 months": return { from: key(today), to: key(addDays(new Date(today.getFullYear(), today.getMonth() + 6, today.getDate()), -1)) };
    case "This year": return { from: `${today.getFullYear()}-01-01`, to: `${today.getFullYear()}-12-31` };
    case "Next year": return { from: `${today.getFullYear() + 1}-01-01`, to: `${today.getFullYear() + 1}-12-31` };
    default: return null;
  }
}

/** True when `due` falls in any selected range or the custom from/to range. No selection matches everything. */
export function matchesDueFilter(due: string, completed: boolean, ranges: string[], customFrom: string, customTo: string, now = new Date()): boolean {
  const custom = Boolean(customFrom || customTo);
  if (!ranges.length && !custom) return true;
  if (custom && (!customFrom || due >= customFrom) && (!customTo || due <= customTo)) return true;
  return ranges.some((range) => {
    if (range === "Overdue" && completed) return false;
    const bounds = dueRangeBounds(range, now);
    return Boolean(bounds) && (!bounds!.from || due >= bounds!.from) && (!bounds!.to || due <= bounds!.to);
  });
}
