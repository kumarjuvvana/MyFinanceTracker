import type { MindfulHabit, MindfulnessLog } from "../types";

export interface HabitCheckInSummary {
  date: string;
  completed: number;
  partial: number;
  missed: number;
  untracked: number;
  total: number;
}

export interface HabitPeriodMetric {
  id: string;
  title: string;
  category: string;
  completed: number;
  partial: number;
  expected: number;
  completionPercent: number;
  missedReasons: string[];
}

export interface HabitCategoryMetric {
  category: string;
  completed: number;
  partial: number;
  expected: number;
  completionPercent: number;
}

export interface HabitTrendPoint {
  key: string;
  label: string;
  completionPercent: number;
  completed: number;
  expected: number;
}

export interface HabitMilestone {
  id: string;
  title: string;
  detail: string;
  date: string;
}

export interface MindfulnessInsights {
  mostConsistent: HabitPeriodMetric[];
  needsAttention: HabitPeriodMetric[];
  commonMissedReasons: Array<{ reason: string; count: number }>;
  positivePatterns: string[];
  suggestions: string[];
}

export interface MindfulnessAnalytics {
  weeklyCompletionPercent: number;
  monthlyConsistencyPercent: number;
  totalReflections: number;
  currentStreak: number;
  longestStreak: number;
  weeklyHabitMetrics: HabitPeriodMetric[];
  monthlyHabitMetrics: HabitPeriodMetric[];
  monthlyCategoryMetrics: HabitCategoryMetric[];
  weeklyTrend: HabitTrendPoint[];
  monthlyTrend: HabitTrendPoint[];
  currentMonthCalendar: HabitCheckInSummary[];
  milestones: HabitMilestone[];
  insights: MindfulnessInsights;
}

function keyFor(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function dateFor(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

function addDays(date: Date, count: number): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  result.setDate(result.getDate() + count);
  return result;
}

function startOfWeek(date: Date): Date {
  return addDays(date, -((date.getDay() + 6) % 7));
}

function targetEndDate(habit: MindfulHabit): string | undefined {
  if (!habit.startDate || !habit.targetDays) return undefined;
  return keyFor(addDays(dateFor(habit.startDate), habit.targetDays - 1));
}

function isHabitActiveOn(habit: MindfulHabit, date: string): boolean {
  return (!habit.startDate || date >= habit.startDate) && (!targetEndDate(habit) || date <= targetEndDate(habit)!);
}

function statusFor(habit: MindfulHabit, date: string, completed: ReadonlySet<string>, partial: ReadonlySet<string>): "completed" | "partial" | "missed" | "untracked" {
  if (completed.has(date)) return "completed";
  if (partial.has(date)) return "partial";
  if (habit.missedReasons?.some((entry) => entry.date === date)) return "missed";
  return "untracked";
}

function habitDates(habit: MindfulHabit, logs: readonly MindfulnessLog[]): {
  completed: Set<string>;
  partial: Set<string>;
} {
  const completed = new Set(habit.completedDates ?? []);
  const partial = new Set(habit.partialDates ?? []);
  for (const log of logs) {
    if (log.completedHabitIds.includes(habit.id)) completed.add(log.date);
  }
  for (const date of completed) partial.delete(date);
  return { completed, partial };
}

function daysBetween(start: string, end: string): string[] {
  const result: string[] = [];
  for (let cursor = dateFor(start); keyFor(cursor) <= end; cursor = addDays(cursor, 1)) result.push(keyFor(cursor));
  return result;
}

function expectedCount(habit: MindfulHabit, start: string, end: string, periodEnd: string): number {
  const activeStart = habit.startDate && habit.startDate > start ? habit.startDate : start;
  const habitEnd = targetEndDate(habit);
  const activeEnd = habitEnd && habitEnd < end ? habitEnd : end;
  if (activeStart > activeEnd) return 0;
  if (activeStart > periodEnd) return 0;
  const frequency = habit.targetFrequency ?? "daily";
  const asOfEnd = periodEnd < activeEnd ? periodEnd : activeEnd;
  if (frequency === "daily") return activeStart <= asOfEnd ? daysBetween(activeStart, asOfEnd).length : 0;
  const fullPeriodDays = daysBetween(start, end).length;
  const activePeriodDays = daysBetween(activeStart, activeEnd).length;
  const completedPeriodEnd = periodEnd < activeEnd ? periodEnd : activeEnd;
  const completedPeriodDays = completedPeriodEnd >= activeStart ? daysBetween(activeStart, completedPeriodEnd).length : 0;
  const targetCount = habit.targetCount ?? 1;
  return Math.min(
    targetCount,
    Math.max(1, Math.ceil(targetCount * activePeriodDays / fullPeriodDays)),
    Math.ceil(targetCount * completedPeriodDays / fullPeriodDays),
  );
}

function periodMetric(habit: MindfulHabit, logs: readonly MindfulnessLog[], start: string, periodEnd: string, expectedEnd = periodEnd): HabitPeriodMetric {
  const { completed, partial } = habitDates(habit, logs);
  const completedCount = [...completed].filter((date) => date >= start && date <= periodEnd && isHabitActiveOn(habit, date)).length;
  const partialCount = [...partial].filter((date) => date >= start && date <= periodEnd && isHabitActiveOn(habit, date)).length;
  const expected = expectedCount(habit, start, expectedEnd, periodEnd);
  const misses = (habit.missedReasons ?? []).filter((entry) =>
    entry.date >= start && entry.date <= periodEnd && isHabitActiveOn(habit, entry.date)).map((entry) => entry.reason.trim()).filter(Boolean);
  return {
    id: habit.id,
    title: habit.title,
    category: habit.category?.trim() || "Uncategorized",
    completed: completedCount,
    partial: partialCount,
    expected,
    completionPercent: expected ? Math.min(100, Math.round(completedCount / expected * 100)) : 0,
    missedReasons: misses,
  };
}

function insightsFor(metrics: HabitPeriodMetric[], logs: readonly MindfulnessLog[]): MindfulnessInsights {
  const eligible = metrics.filter((metric) => metric.expected > 0);
  const mostConsistent = [...eligible].sort((a, b) => b.completionPercent - a.completionPercent || b.completed - a.completed).slice(0, 3);
  const needsAttention = [...eligible].filter((metric) => metric.completionPercent < 50)
    .sort((a, b) => a.completionPercent - b.completionPercent || b.expected - a.expected).slice(0, 3);
  const reasonCounts = new Map<string, number>();
  for (const metric of metrics) {
    for (const reason of metric.missedReasons) {
      const key = reason.toLocaleLowerCase();
      const previous = reasonCounts.get(key);
      reasonCounts.set(key, (previous ?? 0) + 1);
    }
  }
  const reasonLabels = new Map<string, string>();
  for (const metric of metrics) {
    for (const reason of metric.missedReasons) reasonLabels.set(reason.toLocaleLowerCase(), reason);
  }
  const commonMissedReasons = [...reasonCounts.entries()]
    .map(([key, count]) => ({ reason: reasonLabels.get(key) ?? key, count }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason))
    .slice(0, 3);
  const positivePatterns: string[] = [];
  const gratitudeCount = logs.filter((log) => Boolean(log.gratitude?.trim())).length;
  const reflectionCount = logs.filter((log) => Boolean(log.whatWentWell?.trim() || log.positiveAction.trim())).length;
  if (gratitudeCount) positivePatterns.push(`You recorded gratitude in ${gratitudeCount} ${gratitudeCount === 1 ? "reflection" : "reflections"}.`);
  if (reflectionCount) positivePatterns.push(`You noted positive actions or what went well in ${reflectionCount} ${reflectionCount === 1 ? "reflection" : "reflections"}.`);
  if (mostConsistent[0]?.completed) positivePatterns.push(`${mostConsistent[0].title} was your most consistent habit this week.`);
  const suggestions: string[] = [];
  if (needsAttention[0]) suggestions.push(`Consider making “${needsAttention[0].title}” easier to start with a small, specific step.`);
  if (commonMissedReasons[0]) suggestions.push(`If “${commonMissedReasons[0].reason}” comes up often, consider a flexible backup time or version of the habit.`);
  if (!suggestions.length && eligible.length) suggestions.push("Keep using a pace that feels sustainable; small repeatable actions count.");
  return { mostConsistent, needsAttention, commonMissedReasons, positivePatterns, suggestions };
}

function streaks(habits: readonly MindfulHabit[], logs: readonly MindfulnessLog[], today: string): { current: number; longest: number } {
  let current = 0;
  let longest = 0;
  for (const habit of habits) {
    const dates = new Set([...habitDates(habit, logs).completed].filter((date) => date <= today));
    let activeCurrent = 0;
    let cursor = dateFor(dates.has(today) ? today : keyFor(addDays(dateFor(today), -1)));
    while (dates.has(keyFor(cursor)) && isHabitActiveOn(habit, keyFor(cursor))) {
      activeCurrent += 1;
      cursor = addDays(cursor, -1);
    }
    current = Math.max(current, activeCurrent);
    let previous: string | undefined;
    let activeLongest = 0;
    let running = 0;
    for (const date of [...dates].sort()) {
      if (!isHabitActiveOn(habit, date)) continue;
      running = previous && keyFor(addDays(dateFor(previous), 1)) === date ? running + 1 : 1;
      activeLongest = Math.max(activeLongest, running);
      previous = date;
    }
    longest = Math.max(longest, activeLongest);
  }
  return { current, longest };
}

function summaryForPeriod(habits: readonly MindfulHabit[], logs: readonly MindfulnessLog[], start: string, periodEnd: string, expectedEnd = periodEnd): HabitTrendPoint {
  const metrics = habits.map((habit) => periodMetric(habit, logs, start, periodEnd, expectedEnd));
  const expected = metrics.reduce((sum, metric) => sum + metric.expected, 0);
  const completed = metrics.reduce((sum, metric) => sum + metric.completed, 0);
  return {
    key: start,
    label: start.slice(5),
    completionPercent: expected ? Math.min(100, Math.round(completed / expected * 100)) : 0,
    completed,
    expected,
  };
}

function milestonesFor(habits: readonly MindfulHabit[], logs: readonly MindfulnessLog[]): HabitMilestone[] {
  const checkIns: Array<{ date: string; habitId: string; habitTitle: string }> = [];
  for (const habit of habits) {
    for (const date of habitDates(habit, logs).completed) {
      checkIns.push({ date, habitId: habit.id, habitTitle: habit.title });
    }
  }
  checkIns.sort((a, b) => a.date.localeCompare(b.date) || a.habitId.localeCompare(b.habitId));

  const milestones: HabitMilestone[] = [];
  for (const threshold of [1, 10, 25, 50, 100]) {
    const checkIn = checkIns[threshold - 1];
    if (checkIn) {
      milestones.push({
        id: `check-ins-${threshold}`,
        title: threshold === 1 ? "First habit check-in" : `${threshold} habit check-ins`,
        detail: `${checkIn.habitTitle} was checked in on this date.`,
        date: checkIn.date,
      });
    }
  }

  for (const habit of habits) {
    const dates = [...habitDates(habit, logs).completed].sort();
    let streak = 0;
    let previous: string | undefined;
    for (const date of dates) {
      streak = previous && keyFor(addDays(dateFor(previous), 1)) === date ? streak + 1 : 1;
      previous = date;
      if (streak === 7 || streak === 30) {
        milestones.push({
          id: `streak-${habit.id}-${streak}-${date}`,
          title: `${streak}-day streak`,
          detail: habit.title,
          date,
        });
      }
    }
  }

  const reflections = [...logs].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  for (const threshold of [1, 10, 25, 50]) {
    const reflection = reflections[threshold - 1];
    if (reflection) {
      milestones.push({
        id: `reflections-${threshold}`,
        title: threshold === 1 ? "First reflection" : `${threshold} reflections`,
        detail: "A journal milestone from your saved reflections.",
        date: reflection.date,
      });
    }
  }
  return milestones.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

export function buildMindfulnessAnalytics(
  habits: readonly MindfulHabit[],
  logs: readonly MindfulnessLog[],
  today: string,
  calendarMonth = today.slice(0, 7),
): MindfulnessAnalytics {
  const currentDate = dateFor(today);
  const weekStart = keyFor(startOfWeek(currentDate));
  const monthStart = keyFor(new Date(currentDate.getFullYear(), currentDate.getMonth(), 1, 12));
  const weekStartDate = startOfWeek(currentDate);
  const weeklyPeriodEnd = keyFor(addDays(weekStartDate, 6));
  const weeklyHabitMetrics = habits.map((habit) => periodMetric(habit, logs, weekStart, today, weeklyPeriodEnd));
  const weeklyExpected = weeklyHabitMetrics.reduce((sum, metric) => sum + metric.expected, 0);
  const weeklyCompleted = weeklyHabitMetrics.reduce((sum, metric) => sum + metric.completed, 0);
  const currentMonthEnd = keyFor(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0, 12));
  const monthlyMetrics = habits.map((habit) => periodMetric(habit, logs, monthStart, today, currentMonthEnd));
  const monthlyExpected = monthlyMetrics.reduce((sum, metric) => sum + metric.expected, 0);
  const monthlyCompleted = monthlyMetrics.reduce((sum, metric) => sum + metric.completed, 0);
  const categories = new Map<string, { completed: number; partial: number; expected: number }>();
  for (const metric of monthlyMetrics) {
    const current = categories.get(metric.category) ?? { completed: 0, partial: 0, expected: 0 };
    current.completed += metric.completed;
    current.partial += metric.partial;
    current.expected += metric.expected;
    categories.set(metric.category, current);
  }
  const startMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() - 5, 1, 12);
  const monthlyTrend = Array.from({ length: 6 }, (_, index) => {
    const periodStart = new Date(startMonth.getFullYear(), startMonth.getMonth() + index, 1, 12);
    const periodEnd = new Date(periodStart.getFullYear(), periodStart.getMonth() + 1, 0, 12);
    const end = keyFor(periodEnd) < today ? keyFor(periodEnd) : today;
    return {
      ...summaryForPeriod(habits, logs, keyFor(periodStart), end),
      label: periodStart.toLocaleDateString(undefined, { month: "short" }),
    };
  });
  const weeklyTrend = Array.from({ length: 8 }, (_, index) => {
    const periodStart = addDays(weekStartDate, (index - 7) * 7);
    const periodEnd = addDays(periodStart, 6);
    return {
      ...summaryForPeriod(habits, logs, keyFor(periodStart), keyFor(periodEnd) < today ? keyFor(periodEnd) : today),
      label: periodStart.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
    };
  });
  const [calendarYear, calendarMonthNumber] = calendarMonth.split("-").map(Number);
  const calendarStart = startOfWeek(new Date(calendarYear, calendarMonthNumber - 1, 1, 12));
  const calendarEnd = addDays(startOfWeek(new Date(calendarYear, calendarMonthNumber, 0, 12)), 6);
  const completedByHabit = new Map(habits.map((habit) => [habit.id, habitDates(habit, logs).completed]));
  const partialByHabit = new Map(habits.map((habit) => [habit.id, habitDates(habit, logs).partial]));
  const currentMonthCalendar: HabitCheckInSummary[] = [];
  for (let date = calendarStart; date <= calendarEnd; date = addDays(date, 1)) {
    const key = keyFor(date);
    let completed = 0;
    let partial = 0;
    let missed = 0;
    let untracked = 0;
    let total = 0;
    if (key <= today) {
      for (const habit of habits) {
        if (!isHabitActiveOn(habit, key)) continue;
        total += 1;
        const status = statusFor(habit, key, completedByHabit.get(habit.id) ?? new Set(), partialByHabit.get(habit.id) ?? new Set());
        if (status === "completed") completed += 1;
        else if (status === "partial") partial += 1;
        else if (status === "missed") missed += 1;
        else untracked += 1;
      }
    }
    currentMonthCalendar.push({ date: key, completed, partial, missed, untracked, total });
  }
  const weeklyLogs = logs.filter((log) => log.date >= weekStart && log.date <= today);
  const currentStreaks = streaks(habits, logs, today);
  return {
    weeklyCompletionPercent: weeklyExpected ? Math.min(100, Math.round(weeklyCompleted / weeklyExpected * 100)) : 0,
    monthlyConsistencyPercent: monthlyExpected ? Math.min(100, Math.round(monthlyCompleted / monthlyExpected * 100)) : 0,
    totalReflections: logs.length,
    currentStreak: currentStreaks.current,
    longestStreak: currentStreaks.longest,
    weeklyHabitMetrics,
    monthlyHabitMetrics: monthlyMetrics,
    monthlyCategoryMetrics: [...categories.entries()].map(([category, metric]) => ({
      category,
      ...metric,
      completionPercent: metric.expected ? Math.min(100, Math.round(metric.completed / metric.expected * 100)) : 0,
    })).sort((a, b) => b.completionPercent - a.completionPercent || a.category.localeCompare(b.category)),
    weeklyTrend,
    monthlyTrend,
    currentMonthCalendar,
    milestones: milestonesFor(habits, logs),
    insights: insightsFor(weeklyHabitMetrics, weeklyLogs),
  };
}
