export interface MonthlyValue {
  period: string;
  value: number;
}

export interface LinearTrendProjection {
  observed: MonthlyValue[];
  projected: MonthlyValue[];
  monthlyChange: number;
  residualError: number;
}

export type TrendProjectionResult =
  | { status: "ready"; projection: LinearTrendProjection }
  | { status: "insufficient-history"; message: string };

function monthNumber(period: string): number | null {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? year * 12 + month - 1 : null;
}

function periodFromMonthNumber(value: number): string {
  const year = Math.floor(value / 12);
  const month = value % 12 + 1;
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function projectLinearTrend(points: readonly MonthlyValue[], horizon = 3): TrendProjectionResult {
  if (!Number.isInteger(horizon) || horizon < 1 || horizon > 12) {
    throw new RangeError("Forecast horizon must be from 1 to 12 months.");
  }
  const ordered = [...points].sort((left, right) => left.period.localeCompare(right.period));
  if (ordered.some((point) => monthNumber(point.period) === null || !Number.isFinite(point.value) || point.value < 0)) {
    return { status: "insufficient-history", message: "Only valid, non-negative monthly values can be projected." };
  }
  if (new Set(ordered.map((point) => point.period)).size !== ordered.length) {
    return { status: "insufficient-history", message: "There must be one recorded value per month." };
  }
  if (ordered.length < 3) {
    return { status: "insufficient-history", message: "At least three monthly observations are required." };
  }
  const monthNumbers = ordered.map((point) => monthNumber(point.period) as number);
  if (monthNumbers.some((month, index) => index > 0 && month - monthNumbers[index - 1] !== 1)) {
    return { status: "insufficient-history", message: "A gap in monthly history prevents a conservative projection." };
  }

  const origin = monthNumbers[0];
  const xs = monthNumbers.map((month) => month - origin);
  const meanX = xs.reduce((sum, value) => sum + value, 0) / xs.length;
  const meanY = ordered.reduce((sum, point) => sum + point.value, 0) / ordered.length;
  const denominator = xs.reduce((sum, value) => sum + (value - meanX) ** 2, 0);
  const monthlyChange = xs.reduce((sum, value, index) =>
    sum + (value - meanX) * (ordered[index].value - meanY), 0) / denominator;
  const intercept = meanY - monthlyChange * meanX;
  const residualError = Math.sqrt(ordered.reduce((sum, point, index) =>
    sum + (point.value - (intercept + monthlyChange * xs[index])) ** 2, 0) / ordered.length);
  const lastMonth = monthNumbers[monthNumbers.length - 1];
  return {
    status: "ready",
    projection: {
      observed: ordered,
      monthlyChange,
      residualError,
      projected: Array.from({ length: horizon }, (_, index) => {
        const month = lastMonth + index + 1;
        return {
          period: periodFromMonthNumber(month),
          value: Math.max(0, intercept + monthlyChange * (month - origin)),
        };
      }),
    },
  };
}

export const TREND_MIN_MONTHS = 3;
const TREND_WINDOW_MONTHS = 6;

export function periodLabel(period: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match || monthNumber(period) === null) return period;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1))
    .toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
}

export type TrendReadinessStatus = "ready" | "building" | "stale" | "gap" | "none";

export interface TrendReadiness {
  status: TrendReadinessStatus;
  completedMonths: number;
  monthsNeeded: number | null;
  latestPeriod: string | null;
  firstEligiblePeriod: string | null;
}

/**
 * Mirrors the eligibility rules of projectLinearTrend for the last six completed
 * months, and says how far a series is from qualifying. Only months before
 * currentPeriod count, because the current month is still incomplete.
 */
export function trendReadiness(
  completedPeriods: readonly string[],
  currentPeriod: string,
  required = TREND_MIN_MONTHS,
): TrendReadiness {
  const current = monthNumber(currentPeriod);
  if (current === null) throw new RangeError("Current period must be formatted as YYYY-MM.");
  const months = [...new Set(completedPeriods
    .map(monthNumber)
    .filter((month): month is number => month !== null && month < current))]
    .sort((left, right) => left - right)
    .slice(-TREND_WINDOW_MONTHS);
  if (months.length === 0) {
    return { status: "none", completedMonths: 0, monthsNeeded: required, latestPeriod: null, firstEligiblePeriod: null };
  }
  const latest = months[months.length - 1];
  const latestPeriod = periodFromMonthNumber(latest);
  const contiguous = months.every((month, index) => index === 0 || month - months[index - 1] === 1);
  if (!contiguous) {
    return { status: "gap", completedMonths: months.length, monthsNeeded: null, latestPeriod, firstEligiblePeriod: null };
  }
  if (months.length >= required) {
    return { status: "ready", completedMonths: months.length, monthsNeeded: 0, latestPeriod, firstEligiblePeriod: null };
  }
  if (latest !== current - 1) {
    return { status: "stale", completedMonths: months.length, monthsNeeded: null, latestPeriod, firstEligiblePeriod: null };
  }
  const monthsNeeded = required - months.length;
  return {
    status: "building",
    completedMonths: months.length,
    monthsNeeded,
    latestPeriod,
    firstEligiblePeriod: periodFromMonthNumber(current + monthsNeeded),
  };
}

export function collapseDuplicateInstruments<T extends { name: string; assetType: string; currency: string }>(
  series: readonly T[],
): Array<T & { holdings: number }> {
  const unique = new Map<string, T & { holdings: number }>();
  for (const entry of series) {
    const key = `${entry.assetType}|${entry.name}|${entry.currency}`;
    const existing = unique.get(key);
    if (existing) existing.holdings += 1;
    else unique.set(key, { ...entry, holdings: 1 });
  }
  return [...unique.values()];
}

export interface PricePointInput {
  seriesId: string;
  name: string;
  assetType: string;
  currency: string;
  date: string;
  value: number;
}

export interface InstrumentMovement {
  name: string;
  assetType: string;
  currency: string;
  firstDate: string;
  lastDate: string;
  firstValue: number;
  lastValue: number;
  changePercent: number;
  holdings: number;
}

export interface AssetTypeMovement {
  assetType: string;
  instruments: number;
  up: number;
  down: number;
  flat: number;
  averageChangePercent: number;
}

export interface PriceMovementSummary {
  instruments: number;
  windowStart: string | null;
  windowEnd: string | null;
  byType: AssetTypeMovement[];
  gainers: InstrumentMovement[];
  decliners: InstrumentMovement[];
  movements: InstrumentMovement[];
}

/** Descriptive first-to-latest price change per instrument; not a forecast. */
export function summarizePriceMovement(points: readonly PricePointInput[], topCount = 3): PriceMovementSummary {
  const bySeries = new Map<string, PricePointInput[]>();
  for (const point of points) {
    if (!Number.isFinite(point.value) || point.value <= 0 || !/^\d{4}-\d{2}-\d{2}/.test(point.date)) continue;
    const entries = bySeries.get(point.seriesId);
    if (entries) entries.push(point);
    else bySeries.set(point.seriesId, [point]);
  }
  const movements = new Map<string, InstrumentMovement>();
  for (const entries of bySeries.values()) {
    const sorted = [...entries].sort((left, right) => left.date.localeCompare(right.date));
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    if (first.date.slice(0, 10) === last.date.slice(0, 10)) continue;
    const key = `${last.assetType}|${last.name}|${last.currency}`;
    const existing = movements.get(key);
    if (existing) {
      existing.holdings += 1;
      continue;
    }
    movements.set(key, {
      name: last.name,
      assetType: last.assetType,
      currency: last.currency,
      firstDate: first.date.slice(0, 10),
      lastDate: last.date.slice(0, 10),
      firstValue: first.value,
      lastValue: last.value,
      changePercent: (last.value - first.value) / first.value * 100,
      holdings: 1,
    });
  }
  const all = [...movements.values()];
  const types = new Map<string, InstrumentMovement[]>();
  for (const movement of all) {
    const group = types.get(movement.assetType);
    if (group) group.push(movement);
    else types.set(movement.assetType, [movement]);
  }
  const flatThreshold = 0.005;
  return {
    movements: all,
    instruments: all.length,
    windowStart: all.map((entry) => entry.firstDate).sort()[0] ?? null,
    windowEnd: all.map((entry) => entry.lastDate).sort().reverse()[0] ?? null,
    byType: [...types.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([assetType, group]) => ({
      assetType,
      instruments: group.length,
      up: group.filter((entry) => entry.changePercent > flatThreshold).length,
      down: group.filter((entry) => entry.changePercent < -flatThreshold).length,
      flat: group.filter((entry) => Math.abs(entry.changePercent) <= flatThreshold).length,
      averageChangePercent: group.reduce((sum, entry) => sum + entry.changePercent, 0) / group.length,
    })),
    gainers: all.filter((entry) => entry.changePercent > flatThreshold)
      .sort((left, right) => right.changePercent - left.changePercent).slice(0, topCount),
    decliners: all.filter((entry) => entry.changePercent < -flatThreshold)
      .sort((left, right) => left.changePercent - right.changePercent).slice(0, topCount),
  };
}

export function periodShortLabel(period: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match || monthNumber(period) === null) return period;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1))
    .toLocaleDateString(undefined, { month: "short", year: "numeric", timeZone: "UTC" });
}

export function shortDateLabel(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!match) return date;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
    .toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
}

export type TimelineState = "recorded" | "current" | "upcoming" | "unlock";

export interface TimelineStep {
  period: string;
  state: TimelineState;
}

/**
 * The months between now and the first month a projection can appear, assuming
 * a value is recorded in every month from here on. Empty when the history has
 * a gap or has stalled, because no date can honestly be promised then.
 */
export function readinessTimeline(readiness: TrendReadiness, currentPeriod: string): TimelineStep[] {
  const current = monthNumber(currentPeriod);
  if (current === null) throw new RangeError("Current period must be formatted as YYYY-MM.");
  const build = (start: number, end: number, unlock: number | null): TimelineStep[] =>
    Array.from({ length: end - start + 1 }, (_, index) => {
      const month = start + index;
      const state: TimelineState = month < current ? "recorded"
        : month === current ? "current"
          : month === unlock ? "unlock" : "upcoming";
      return { period: periodFromMonthNumber(month), state };
    });
  if (readiness.status === "building" && readiness.firstEligiblePeriod) {
    const unlock = monthNumber(readiness.firstEligiblePeriod);
    if (unlock === null) return [];
    return build(current - readiness.completedMonths, unlock, unlock);
  }
  if (readiness.status === "none") {
    return build(current, current + (readiness.monthsNeeded ?? TREND_MIN_MONTHS), current + (readiness.monthsNeeded ?? TREND_MIN_MONTHS));
  }
  if (readiness.status === "ready") {
    return build(current - readiness.completedMonths, current, null);
  }
  return [];
}

export interface ChangeBucket {
  label: string;
  count: number;
  tone: "down" | "flat" | "up";
}

const CHANGE_BUCKETS: Array<{ label: string; from: number; to: number; tone: ChangeBucket["tone"] }> = [
  { label: "Below -15%", from: -Infinity, to: -15, tone: "down" },
  { label: "-15 to -10%", from: -15, to: -10, tone: "down" },
  { label: "-10 to -5%", from: -10, to: -5, tone: "down" },
  { label: "-5 to -2%", from: -5, to: -2, tone: "down" },
  { label: "-2 to +2%", from: -2, to: 2, tone: "flat" },
  { label: "+2 to +5%", from: 2, to: 5, tone: "up" },
  { label: "+5 to +10%", from: 5, to: 10, tone: "up" },
  { label: "+10 to +15%", from: 10, to: 15, tone: "up" },
  { label: "Above +15%", from: 15, to: Infinity, tone: "up" },
];

/** How many instruments fall into each percent-change band. */
export function changeDistribution(changes: readonly number[]): ChangeBucket[] {
  const finite = changes.filter((value) => Number.isFinite(value));
  return CHANGE_BUCKETS.map((bucket) => ({
    label: bucket.label,
    tone: bucket.tone,
    count: finite.filter((value) => value >= bucket.from && value < bucket.to).length,
  }));
}

export interface IndexedPerformance {
  dates: string[];
  series: Array<{ assetType: string; instruments: number; values: number[] }>;
}

/**
 * Average percent change since each instrument's own first saved price, by
 * asset type, on every date where all asset types have started. A price carries
 * forward until the next one is saved. The same instrument held in several
 * accounts counts once (the series with the most saved prices wins).
 */
export function indexedPerformanceByType(points: readonly PricePointInput[], maxDates = 45): IndexedPerformance {
  const bySeries = new Map<string, PricePointInput[]>();
  for (const point of points) {
    if (!Number.isFinite(point.value) || point.value <= 0 || !/^\d{4}-\d{2}-\d{2}/.test(point.date)) continue;
    const entries = bySeries.get(point.seriesId);
    if (entries) entries.push(point);
    else bySeries.set(point.seriesId, [point]);
  }
  const unique = new Map<string, PricePointInput[]>();
  for (const entries of bySeries.values()) {
    const sorted = [...entries].sort((left, right) => left.date.localeCompare(right.date));
    if (new Set(sorted.map((entry) => entry.date.slice(0, 10))).size < 2) continue;
    const last = sorted[sorted.length - 1];
    const key = `${last.assetType}|${last.name}|${last.currency}`;
    const existing = unique.get(key);
    if (!existing || sorted.length > existing.length) unique.set(key, sorted);
  }
  const byType = new Map<string, PricePointInput[][]>();
  for (const sorted of unique.values()) {
    const type = sorted[sorted.length - 1].assetType;
    const group = byType.get(type);
    if (group) group.push(sorted);
    else byType.set(type, [sorted]);
  }
  if (byType.size === 0) return { dates: [], series: [] };
  const typeStart = [...byType.values()].map((group) =>
    group.map((sorted) => sorted[0].date.slice(0, 10)).sort()[0]);
  const windowStart = typeStart.sort().reverse()[0];
  let dates = [...new Set([...unique.values()].flatMap((sorted) => sorted.map((entry) => entry.date.slice(0, 10))))]
    .filter((date) => date >= windowStart)
    .sort();
  if (dates.length > maxDates) {
    const step = (dates.length - 1) / (maxDates - 1);
    dates = Array.from({ length: maxDates }, (_, index) => dates[Math.round(index * step)]);
    dates = [...new Set(dates)];
  }
  const series = [...byType.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([assetType, group]) => ({
    assetType,
    instruments: group.length,
    values: dates.map((date) => {
      const changes: number[] = [];
      for (const sorted of group) {
        if (sorted[0].date.slice(0, 10) > date) continue;
        let latest = sorted[0];
        for (const entry of sorted) {
          if (entry.date.slice(0, 10) <= date) latest = entry;
          else break;
        }
        changes.push((latest.value / sorted[0].value - 1) * 100);
      }
      return changes.length ? changes.reduce((sum, value) => sum + value, 0) / changes.length : 0;
    }),
  }));
  return { dates, series };
}

export interface CoverageTransactionInput {
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  amount: number | null;
  paid: boolean;
}

export interface CoverageAccountInput {
  id: string;
  name: string;
  provider: string;
  category: string;
  billingType: string;
  currency: string;
  transactions: readonly CoverageTransactionInput[];
}

export type CoverageStatus = "covered" | "ending-soon" | "lapsed" | "no-entries";

export interface SubscriptionCoverage {
  id: string;
  name: string;
  provider: string;
  category: string;
  billingType: string;
  currency: string;
  status: CoverageStatus;
  periodStart: string | null;
  periodEnd: string | null;
  daysLeft: number | null;
  lastAmount: number | null;
  nextUnpaidDue: string | null;
}

function dayNumber(date: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!match) return null;
  const value = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isFinite(value) ? Math.round(value / 86400000) : null;
}

/**
 * Where each subscription's last recorded paid-for period stands against today.
 * Only recorded periods are used; renewals are never assumed.
 */
export function subscriptionCoverage(
  accounts: readonly CoverageAccountInput[],
  todayKey: string,
  endingSoonDays = 30,
): SubscriptionCoverage[] {
  const today = dayNumber(todayKey);
  if (today === null) throw new RangeError("Today must be formatted as YYYY-MM-DD.");
  const rows = accounts.map((account): SubscriptionCoverage => {
    const dated = account.transactions
      .map((transaction) => ({ transaction, end: dayNumber(transaction.periodEnd) }))
      .filter((entry): entry is { transaction: CoverageTransactionInput; end: number } => entry.end !== null)
      .sort((left, right) => right.end - left.end);
    const latest = dated[0];
    const nextUnpaid = account.transactions
      .filter((transaction) => !transaction.paid && dayNumber(transaction.dueDate) !== null && (dayNumber(transaction.dueDate) as number) >= today)
      .map((transaction) => transaction.dueDate.slice(0, 10))
      .sort()[0] ?? null;
    const base = {
      id: account.id,
      name: account.name,
      provider: account.provider,
      category: account.category,
      billingType: account.billingType,
      currency: account.currency,
      nextUnpaidDue: nextUnpaid,
    };
    if (!latest) {
      return { ...base, status: "no-entries", periodStart: null, periodEnd: null, daysLeft: null, lastAmount: null };
    }
    const daysLeft = latest.end - today;
    return {
      ...base,
      status: daysLeft < 0 ? "lapsed" : daysLeft <= endingSoonDays ? "ending-soon" : "covered",
      periodStart: latest.transaction.periodStart ? latest.transaction.periodStart.slice(0, 10) : null,
      periodEnd: latest.transaction.periodEnd.slice(0, 10),
      daysLeft,
      lastAmount: latest.transaction.amount,
    };
  });
  const rank = (row: SubscriptionCoverage) => (row.daysLeft === null ? Number.POSITIVE_INFINITY : row.daysLeft);
  return rows.sort((left, right) => rank(left) - rank(right) || left.name.localeCompare(right.name));
}
