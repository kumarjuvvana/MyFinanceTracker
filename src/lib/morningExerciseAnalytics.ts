import type { MorningExerciseLog } from "../types";

export interface ExercisePeriodSummary {
  startDate: string;
  endDate: string;
  sessions: number;
  activeDays: number;
  minutes: number;
  walkingMinutes: number;
  pushUpReps: number;
  deepKneeBendReps: number;
  completedSessions: number;
  completionPercent: number;
}

export interface ExerciseDaySummary extends ExercisePeriodSummary {
  date: string;
  isCurrentMonth: boolean;
  isToday: boolean;
}

export interface ExerciseTrendPoint {
  key: string;
  label: string;
  minutes: number;
  walkingMinutes: number;
  activeDays: number;
  pushUpReps: number;
  deepKneeBendReps: number;
}

export interface ExerciseMilestone {
  id: string;
  title: string;
  detail: string;
  date: string;
}

export interface MorningExerciseAnalytics {
  today: ExercisePeriodSummary;
  thisWeek: ExercisePeriodSummary;
  thisMonth: ExercisePeriodSummary;
  currentStreak: number;
  longestStreak: number;
  dailyDuration: ExerciseTrendPoint[];
  weeklyTrend: ExerciseTrendPoint[];
  monthlyTrend: ExerciseTrendPoint[];
  monthlyCalendar: ExerciseDaySummary[];
  milestones: ExerciseMilestone[];
}

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function parseDateKey(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function addDays(date: Date, count: number): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  result.setDate(result.getDate() + count);
  return result;
}

function weekStart(date: Date): Date {
  return addDays(date, -((date.getDay() + 6) % 7));
}

function matchesActivity(activity: string, expression: RegExp): boolean {
  return expression.test(activity.toLocaleLowerCase());
}

function summarize(logs: readonly MorningExerciseLog[], startDate: string, endDate: string): ExercisePeriodSummary {
  const inRange = logs.filter((log) => log.date >= startDate && log.date <= endDate);
  const completedSessions = inRange.filter((log) => log.status !== "partial").length;
  return {
    startDate,
    endDate,
    sessions: inRange.length,
    activeDays: new Set(inRange.map((log) => log.date)).size,
    minutes: inRange.reduce((sum, log) => sum + (log.durationMinutes ?? 0), 0),
    walkingMinutes: inRange.reduce((sum, log) =>
      sum + (matchesActivity(log.activity, /\bwalk(?:ing)?\b/) ? log.durationMinutes ?? 0 : 0), 0),
    pushUpReps: inRange.reduce((sum, log) =>
      sum + (matchesActivity(log.activity, /push[\s-]*ups?/) ? log.count ?? 0 : 0), 0),
    deepKneeBendReps: inRange.reduce((sum, log) =>
      sum + (matchesActivity(log.activity, /(?:deep\s+)?knee\s+bends?|squats?/) ? log.count ?? 0 : 0), 0),
    completedSessions,
    completionPercent: inRange.length ? Math.round(completedSessions / inRange.length * 100) : 0,
  };
}

function trendPoint(logs: readonly MorningExerciseLog[], key: string, label: string, startDate: string, endDate: string): ExerciseTrendPoint {
  const summary = summarize(logs, startDate, endDate);
  return {
    key,
    label,
    minutes: summary.minutes,
    walkingMinutes: summary.walkingMinutes,
    activeDays: summary.activeDays,
    pushUpReps: summary.pushUpReps,
    deepKneeBendReps: summary.deepKneeBendReps,
  };
}

function buildMilestones(logs: readonly MorningExerciseLog[]): ExerciseMilestone[] {
  if (!logs.length) return [];
  const ordered = [...logs].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const milestones: ExerciseMilestone[] = [{
    id: "first-session",
    title: "First exercise logged",
    detail: "Your exercise tracking journey began.",
    date: ordered[0].date,
  }];
  const activeDates = [...new Set(ordered.map((log) => log.date))];
  for (const threshold of [10, 25, 50, 100, 250, 500]) {
    if (activeDates.length >= threshold) milestones.push({
      id: `active-days-${threshold}`,
      title: `${threshold} active days`,
      detail: `Recorded exercise on ${threshold} separate days.`,
      date: activeDates[threshold - 1],
    });
  }
  for (const threshold of [25, 50, 100, 250, 500]) {
    if (ordered.length >= threshold) milestones.push({
      id: `sessions-${threshold}`,
      title: `${threshold} exercise sessions`,
      detail: "A milestone reached through your saved exercise records.",
      date: ordered[threshold - 1].date,
    });
  }
  for (const threshold of [300, 1000, 2500, 5000, 10000]) {
    let minutes = 0;
    const crossingLog = ordered.find((log) => {
      minutes += log.durationMinutes ?? 0;
      return minutes >= threshold;
    });
    if (crossingLog) milestones.push({
      id: `minutes-${threshold}`,
      title: `${threshold.toLocaleString()} minutes exercised`,
      detail: "Cumulative duration from your saved exercise records.",
      date: crossingLog.date,
    });
  }
  return milestones.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

export function buildMorningExerciseAnalytics(logs: readonly MorningExerciseLog[], todayKey: string): MorningExerciseAnalytics {
  const recordedLogs = logs.filter((log) => log.date <= todayKey);
  const todayDate = parseDateKey(todayKey);
  const weekStartDate = weekStart(todayDate);
  const monthStartDate = new Date(todayDate.getFullYear(), todayDate.getMonth(), 1);
  const monthEndDate = new Date(todayDate.getFullYear(), todayDate.getMonth() + 1, 0);
  const activeDates = new Set(recordedLogs.map((log) => log.date));

  let currentStreak = 0;
  let streakCursor = activeDates.has(todayKey) ? todayDate : addDays(todayDate, -1);
  while (activeDates.has(dateKey(streakCursor))) {
    currentStreak += 1;
    streakCursor = addDays(streakCursor, -1);
  }

  let longestStreak = 0;
  let streak = 0;
  let previousDate: Date | undefined;
  for (const key of [...activeDates].sort()) {
    const currentDate = parseDateKey(key);
    streak = previousDate && dateKey(addDays(previousDate, 1)) === key ? streak + 1 : 1;
    longestStreak = Math.max(longestStreak, streak);
    previousDate = currentDate;
  }

  const dailyDuration = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(todayDate, index - 6);
    const key = dateKey(date);
    return trendPoint(recordedLogs, key, date.toLocaleDateString(undefined, { weekday: "short" }), key, key);
  });
  const currentWeekStart = weekStart(todayDate);
  const weeklyTrend = Array.from({ length: 12 }, (_, index) => {
    const start = addDays(currentWeekStart, (index - 11) * 7);
    const end = addDays(start, 6);
    const key = dateKey(start);
    return trendPoint(recordedLogs, key, start.toLocaleDateString(undefined, { month: "short", day: "numeric" }), key, dateKey(end));
  });
  const monthlyTrend = Array.from({ length: 12 }, (_, index) => {
    const monthStart = new Date(todayDate.getFullYear(), todayDate.getMonth() + index - 11, 1);
    const monthEnd = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0);
    const key = `${monthStart.getFullYear()}-${String(monthStart.getMonth() + 1).padStart(2, "0")}`;
    return trendPoint(
      recordedLogs,
      key,
      monthStart.toLocaleDateString(undefined, { month: "short" }),
      dateKey(monthStart),
      dateKey(monthEnd),
    );
  });

  const calendarStart = weekStart(monthStartDate);
  const calendarEnd = addDays(weekStart(monthEndDate), 6);
  const monthlyCalendar: ExerciseDaySummary[] = [];
  for (let date = calendarStart; date <= calendarEnd; date = addDays(date, 1)) {
    const key = dateKey(date);
    monthlyCalendar.push({
      ...summarize(recordedLogs, key, key),
      date: key,
      isCurrentMonth: date.getMonth() === todayDate.getMonth(),
      isToday: key === todayKey,
    });
  }

  return {
    today: summarize(recordedLogs, todayKey, todayKey),
    thisWeek: summarize(recordedLogs, dateKey(weekStartDate), todayKey),
    thisMonth: summarize(recordedLogs, dateKey(monthStartDate), todayKey),
    currentStreak,
    longestStreak,
    dailyDuration,
    weeklyTrend,
    monthlyTrend,
    monthlyCalendar,
    milestones: buildMilestones(recordedLogs),
  };
}
