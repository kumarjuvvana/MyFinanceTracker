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
