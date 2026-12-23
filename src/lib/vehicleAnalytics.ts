import type { VehicleProfileData, VehicleProfileRow, VehicleProfileTableName } from "./databaseApi";
import { configureCodeLabels, fleetCategoryLabel, isCodedColumnHidden, vehicleDisplayName, vehicleTypeLabel } from "./vehicleProfilePresentation";

/*
  Vehicle analytics model
  -----------------------
  Pure functions that turn the RiderTracker tables into the figures used by the
  Reports views. Nothing here touches React or the network, and nothing is
  estimated: a measure is null when the records needed to compute it are missing.
  Column names differ between profiles, so each field is read from a list of
  accepted column names.
*/

const DATE_COLUMNS = ["date", "fill_date", "service_date", "travel_date", "trip_date", "log_date", "recorded_at", "created_at"];
const DISTANCE_COLUMNS = ["distance", "distance_km", "distance_travelled", "total_distance", "trip_distance"];
const FUEL_QUANTITY_COLUMNS = ["fuel_quantity", "quantity", "litres", "liters", "volume"];
const FUEL_COST_COLUMNS = ["total_cost", "fuel_cost", "cost", "amount"];
const SERVICE_COST_COLUMNS = ["cost", "amount", "service_cost", "total_cost"];
const EXPENSE_COST_COLUMNS = ["amount", "cost", "total_cost"];
const ODOMETER_COLUMNS = ["reading", "odometer", "odometer_reading"];
const VALUE_COLUMNS = ["market_value", "current_value", "purchase_value", "vehicle_value", "acquisition_cost"];
const DUE_COLUMNS = ["due_date", "expiry_date", "valid_until"];
const NEXT_SERVICE_COLUMNS = ["next_service_date", "next_due_date", "next_service_due"];
const CLOSED_FLAGS = ["is_resolved", "resolved", "dismissed", "is_dismissed", "completed", "is_completed"];

export const MAX_TREND_MONTHS = 36;

export function pick(row: VehicleProfileRow, candidates: readonly string[]): unknown {
  const key = candidates.find((name) => row[name] !== undefined && row[name] !== null && row[name] !== "");
  return key ? row[key] : undefined;
}

export function num(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function isoDate(value: unknown): string {
  if (typeof value !== "string") return "";
  const date = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "";
}

export function todayIso(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function dayNumber(iso: string): number {
  const [year, month, day] = iso.split("-").map(Number);
  return Math.round(Date.UTC(year, month - 1, day) / 86_400_000);
}

function fromDayNumber(days: number): string {
  const date = new Date(days * 86_400_000);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

export function daysBetween(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from);
}

function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

function nextMonth(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function average(values: number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function sum(values: Array<number | null | undefined>): number {
  return values.reduce<number>((total, value) => total + (value ?? 0), 0);
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AnalyticsScope {
  /** Vehicle ids in scope, or null when no vehicle filter is applied. */
  vehicleIds: ReadonlySet<string> | null;
  /** Inclusive ISO dates; empty string means unbounded. */
  start: string;
  end: string;
  today?: string;
}

export interface PeriodTotals {
  fuelCost: number;
  fuelLitres: number;
  serviceCost: number;
  expenseCost: number;
  runningCost: number;
  distanceKm: number;
  fills: number;
  services: number;
}

export interface Delta {
  current: number;
  previous: number;
  /** Percent change, or null when the previous period is zero. */
  percent: number | null;
}

export interface PeriodComparison {
  previousStart: string;
  previousEnd: string;
  days: number;
  previous: PeriodTotals;
  running: Delta;
  fuel: Delta;
  service: Delta;
  expense: Delta;
  distance: Delta;
}

export interface MonthPoint {
  month: string;
  fuelCost: number;
  serviceCost: number;
  expenseCost: number;
  runningCost: number;
  distanceKm: number;
  fuelLitres: number;
  /** Average recorded mileage (km/L) for fills in the month. */
  mileage: number | null;
  /** Fuel cost per litre for the month. */
  pricePerLitre: number | null;
  /** Running cost per km, only when the month has both cost and distance. */
  costPerKm: number | null;
}

export interface VehicleScore {
  id: string;
  name: string;
  type: string;
  distanceKm: number | null;
  distanceSource: "trips" | "odometer" | null;
  fuelLitres: number;
  fuelCost: number;
  serviceCost: number;
  expenseCost: number;
  runningCost: number;
  costPerKm: number | null;
  fuelCostPerKm: number | null;
  mileage: number | null;
  recentMileage: number | null;
  fills: number;
  serviceCount: number;
  lastServiceDate: string;
  daysSinceService: number | null;
  value: number | null;
  /** Running cost in scope as a share of recorded value, or null without a value. */
  costToValue: number | null;
  attention: string[];
}

export type DueBucketId = "overdue" | "week" | "month" | "quarter";

export interface DueItem {
  kind: "Alert" | "Certificate" | "Insurance" | "Service";
  label: string;
  vehicle: string;
  due: string;
  daysAway: number;
}

export interface DueBucket {
  id: DueBucketId;
  label: string;
  items: DueItem[];
}

export type InsightSeverity = "critical" | "warning" | "info";

export interface Insight {
  id: string;
  severity: InsightSeverity;
  title: string;
  detail: string;
  vehicleId?: string;
}

export interface CoverageRow {
  table: VehicleProfileTableName;
  label: string;
  records: number;
  vehiclesCovered: number;
  vehiclesInScope: number;
  truncated: boolean;
}

export interface ExpenseMixItem {
  label: string;
  amount: number;
}

export interface VehicleAnalytics {
  today: string;
  scope: { start: string; end: string; vehicles: number };
  totals: PeriodTotals;
  costPerKm: number | null;
  fuelCostPerKm: number | null;
  mileage: number | null;
  pricePerLitre: number | null;
  comparison: PeriodComparison | null;
  months: MonthPoint[];
  monthsTrimmed: boolean;
  scores: VehicleScore[];
  dueBuckets: DueBucket[];
  expenseMix: ExpenseMixItem[];
  insights: Insight[];
  coverage: CoverageRow[];
  fleetMedianCostPerKm: number | null;
}

// ---------------------------------------------------------------------------
// Internal normalised records
// ---------------------------------------------------------------------------

interface FuelRecord { vehicleId: string; date: string; litres: number | null; cost: number | null; mileage: number | null }
interface CostRecord { vehicleId: string; date: string; cost: number; type?: string }
interface TripRecord { vehicleId: string; date: string; km: number }
interface OdoRecord { vehicleId: string; date: string; reading: number }

const LABELS: Record<string, string> = {
  fuel_consumptions: "Fuel fills",
  services: "Services",
  expenses: "Other expenses",
  travel_logs: "Travel logs",
  odometer_logs: "Odometer readings",
  alerts: "Alerts",
  certificates: "Certificates",
  insurance_policies: "Insurance policies",
};

function rowsOf(data: VehicleProfileData, name: VehicleProfileTableName): VehicleProfileRow[] {
  return data.tables.find((table) => table.name === name)?.rows ?? [];
}

function vehicleKey(row: VehicleProfileRow): string {
  return row.vehicle_id === undefined || row.vehicle_id === null ? "" : String(row.vehicle_id);
}

function inScope(vehicleId: string, scope: AnalyticsScope): boolean {
  return !scope.vehicleIds || (vehicleId !== "" && scope.vehicleIds.has(vehicleId));
}

function inRange(date: string, start: string, end: string): boolean {
  if (!start && !end) return true;
  return Boolean(date) && (!start || date >= start) && (!end || date <= end);
}

function rowDate(row: VehicleProfileRow, first: string): string {
  return isoDate(pick(row, [first, ...DATE_COLUMNS]));
}

function readFuel(data: VehicleProfileData): FuelRecord[] {
  return rowsOf(data, "fuel_consumptions").map((row) => ({
    vehicleId: vehicleKey(row),
    date: rowDate(row, "fill_date"),
    litres: num(pick(row, FUEL_QUANTITY_COLUMNS)),
    cost: num(pick(row, FUEL_COST_COLUMNS)),
    mileage: num(row.mileage),
  }));
}

function readCosts(data: VehicleProfileData, table: "services" | "expenses"): CostRecord[] {
  const columns = table === "services" ? SERVICE_COST_COLUMNS : EXPENSE_COST_COLUMNS;
  return rowsOf(data, table).map((row) => ({
    vehicleId: vehicleKey(row),
    date: rowDate(row, table === "services" ? "service_date" : "date"),
    cost: num(pick(row, columns)) ?? 0,
    type: table === "expenses" ? (() => { const label = fleetCategoryLabel("expenses", "expense_type", row.expense_type); return label && label !== "—" ? label : undefined; })() : undefined,
  }));
}

function readTrips(data: VehicleProfileData): TripRecord[] {
  return rowsOf(data, "travel_logs").map((row) => ({
    vehicleId: vehicleKey(row),
    date: rowDate(row, "travel_date"),
    km: num(pick(row, DISTANCE_COLUMNS)) ?? 0,
  }));
}

function readOdometer(data: VehicleProfileData): OdoRecord[] {
  return rowsOf(data, "odometer_logs").flatMap((row) => {
    const reading = num(pick(row, ODOMETER_COLUMNS));
    return reading === null ? [] : [{ vehicleId: vehicleKey(row), date: rowDate(row, "log_date"), reading }];
  });
}

function totalsFor(
  scope: AnalyticsScope, start: string, end: string,
  fuel: FuelRecord[], services: CostRecord[], expenses: CostRecord[], trips: TripRecord[],
): PeriodTotals {
  const keep = <T extends { vehicleId: string; date: string }>(list: T[]) =>
    list.filter((item) => inScope(item.vehicleId, scope) && inRange(item.date, start, end));
  const fuelRows = keep(fuel);
  const serviceRows = keep(services);
  const expenseRows = keep(expenses);
  const tripRows = keep(trips);
  const fuelCost = sum(fuelRows.map((row) => row.cost));
  const serviceCost = sum(serviceRows.map((row) => row.cost));
  const expenseCost = sum(expenseRows.map((row) => row.cost));
  return {
    fuelCost,
    fuelLitres: sum(fuelRows.map((row) => row.litres)),
    serviceCost,
    expenseCost,
    runningCost: fuelCost + serviceCost + expenseCost,
    distanceKm: sum(tripRows.map((row) => row.km)),
    fills: fuelRows.length,
    services: serviceRows.length,
  };
}

function delta(current: number, previous: number): Delta {
  return { current, previous, percent: previous > 0 ? ((current - previous) / previous) * 100 : null };
}

function buildComparison(
  scope: AnalyticsScope, today: string, current: PeriodTotals,
  fuel: FuelRecord[], services: CostRecord[], expenses: CostRecord[], trips: TripRecord[],
): PeriodComparison | null {
  if (!scope.start) return null;
  const end = scope.end || today;
  const days = daysBetween(scope.start, end) + 1;
  if (days < 1) return null;
  const previousEnd = fromDayNumber(dayNumber(scope.start) - 1);
  const previousStart = fromDayNumber(dayNumber(scope.start) - days);
  const previous = totalsFor(scope, previousStart, previousEnd, fuel, services, expenses, trips);
  return {
    previousStart,
    previousEnd,
    days,
    previous,
    running: delta(current.runningCost, previous.runningCost),
    fuel: delta(current.fuelCost, previous.fuelCost),
    service: delta(current.serviceCost, previous.serviceCost),
    expense: delta(current.expenseCost, previous.expenseCost),
    distance: delta(current.distanceKm, previous.distanceKm),
  };
}

function buildMonths(
  scope: AnalyticsScope, fuel: FuelRecord[], services: CostRecord[], expenses: CostRecord[], trips: TripRecord[],
): { months: MonthPoint[]; trimmed: boolean } {
  const keep = <T extends { vehicleId: string; date: string }>(list: T[]) =>
    list.filter((item) => item.date && inScope(item.vehicleId, scope) && inRange(item.date, scope.start, scope.end));
  const fuelRows = keep(fuel);
  const serviceRows = keep(services);
  const expenseRows = keep(expenses);
  const tripRows = keep(trips);
  const dates = [...fuelRows, ...serviceRows, ...expenseRows, ...tripRows].map((row) => row.date).sort();
  if (!dates.length) return { months: [], trimmed: false };
  const keys: string[] = [];
  for (let key = monthKey(dates[0]); key <= monthKey(dates[dates.length - 1]); key = nextMonth(key)) keys.push(key);
  const trimmed = keys.length > MAX_TREND_MONTHS;
  const visible = trimmed ? keys.slice(-MAX_TREND_MONTHS) : keys;
  const months = visible.map((month): MonthPoint => {
    const monthFuel = fuelRows.filter((row) => monthKey(row.date) === month);
    const fuelCost = sum(monthFuel.map((row) => row.cost));
    const fuelLitres = sum(monthFuel.map((row) => row.litres));
    const serviceCost = sum(serviceRows.filter((row) => monthKey(row.date) === month).map((row) => row.cost));
    const expenseCost = sum(expenseRows.filter((row) => monthKey(row.date) === month).map((row) => row.cost));
    const distanceKm = sum(tripRows.filter((row) => monthKey(row.date) === month).map((row) => row.km));
    const runningCost = fuelCost + serviceCost + expenseCost;
    const pricedFills = monthFuel.filter((row) => row.cost !== null && row.litres !== null && row.litres > 0);
    const pricedLitres = sum(pricedFills.map((row) => row.litres));
    return {
      month, fuelCost, serviceCost, expenseCost, runningCost, distanceKm, fuelLitres,
      mileage: average(monthFuel.map((row) => row.mileage).filter((value): value is number => value !== null && value > 0)),
      pricePerLitre: pricedLitres > 0 ? sum(pricedFills.map((row) => row.cost)) / pricedLitres : null,
      costPerKm: distanceKm > 0 && runningCost > 0 ? runningCost / distanceKm : null,
    };
  });
  return { months, trimmed };
}

function buildScores(
  data: VehicleProfileData, scope: AnalyticsScope, today: string,
  fuel: FuelRecord[], services: CostRecord[], expenses: CostRecord[], trips: TripRecord[], odometer: OdoRecord[],
): VehicleScore[] {
  const vehicles = rowsOf(data, "vehicles").filter((vehicle) => !scope.vehicleIds || scope.vehicleIds.has(String(vehicle.id)));
  const valueColumn = data.tables.find((table) => table.name === "vehicles")?.columns.find((column) => VALUE_COLUMNS.includes(column.name));
  const typeColumn = data.tables.find((table) => table.name === "vehicles")?.columns.find((column) => ["category", "type", "vehicle_type"].includes(column.name) && !isCodedColumnHidden("vehicles", column.name));
  const lastServiceByVehicle = new Map<string, string>();
  for (const service of services) {
    if (!service.date) continue;
    if (service.date > (lastServiceByVehicle.get(service.vehicleId) ?? "")) lastServiceByVehicle.set(service.vehicleId, service.date);
  }
  const scores = vehicles.map((vehicle): VehicleScore => {
    const id = String(vehicle.id);
    const mine = <T extends { vehicleId: string; date: string }>(list: T[]) =>
      list.filter((item) => item.vehicleId === id && inRange(item.date, scope.start, scope.end));
    const myFuel = mine(fuel);
    const myServices = mine(services);
    const myExpenses = mine(expenses);
    const myTrips = mine(trips);
    const myOdometer = mine(odometer).filter((item) => item.date).sort((a, b) => a.date.localeCompare(b.date));
    const tripKm = sum(myTrips.map((row) => row.km));
    const odometerSpan = myOdometer.length >= 2 ? myOdometer[myOdometer.length - 1].reading - myOdometer[0].reading : 0;
    const distanceKm = tripKm > 0 ? tripKm : odometerSpan > 0 ? odometerSpan : null;
    const distanceSource: VehicleScore["distanceSource"] = tripKm > 0 ? "trips" : odometerSpan > 0 ? "odometer" : null;
    const fuelCost = sum(myFuel.map((row) => row.cost));
    const serviceCost = sum(myServices.map((row) => row.cost));
    const expenseCost = sum(myExpenses.map((row) => row.cost));
    const runningCost = fuelCost + serviceCost + expenseCost;
    const mileages = myFuel.filter((row) => row.date && row.mileage !== null && row.mileage > 0)
      .sort((a, b) => a.date.localeCompare(b.date)).map((row) => row.mileage as number);
    const lastServiceDate = lastServiceByVehicle.get(id) ?? "";
    const daysSinceService = lastServiceDate ? daysBetween(lastServiceDate, today) : null;
    const value = valueColumn ? num(vehicle[valueColumn.name]) : null;
    return {
      id,
      name: vehicleDisplayName(vehicle),
      type: typeColumn ? vehicleTypeLabel(vehicle[typeColumn.name]) : "—",
      distanceKm,
      distanceSource,
      fuelLitres: sum(myFuel.map((row) => row.litres)),
      fuelCost,
      serviceCost,
      expenseCost,
      runningCost,
      costPerKm: distanceKm && runningCost > 0 ? runningCost / distanceKm : null,
      fuelCostPerKm: distanceKm && fuelCost > 0 ? fuelCost / distanceKm : null,
      mileage: average(mileages),
      recentMileage: mileages.length >= 3 ? average(mileages.slice(-3)) : null,
      fills: myFuel.length,
      serviceCount: myServices.length,
      lastServiceDate,
      daysSinceService,
      value: value !== null && value > 0 ? value : null,
      costToValue: value !== null && value > 0 && runningCost > 0 ? runningCost / value : null,
      attention: [],
    };
  });
  return scores;
}

function isClosed(row: VehicleProfileRow): boolean {
  return CLOSED_FLAGS.some((flag) => row[flag] === true || row[flag] === "true" || row[flag] === 1);
}

function buildDueBuckets(data: VehicleProfileData, scope: AnalyticsScope, today: string): DueBucket[] {
  const vehicles = rowsOf(data, "vehicles");
  const nameOf = (row: VehicleProfileRow) => {
    const found = vehicles.find((vehicle) => String(vehicle.id) === vehicleKey(row));
    return found ? vehicleDisplayName(found) : "Fleet";
  };
  const items: DueItem[] = [];
  const add = (kind: DueItem["kind"], rows: VehicleProfileRow[], labels: string[], dueColumns: readonly string[]) => {
    for (const row of rows) {
      if (!inScope(vehicleKey(row), scope) || isClosed(row)) continue;
      const due = isoDate(pick(row, dueColumns));
      if (!due) continue;
      const raw = pick(row, labels);
      // Some profiles store only a numeric type code; show it as "Certificate type 1" rather than a bare number.
      const text = raw === undefined ? kind : /^\d+$/.test(String(raw).trim()) ? `${kind} type ${String(raw).trim()}` : String(raw);
      items.push({ kind, label: text, vehicle: nameOf(row), due, daysAway: daysBetween(today, due) });
    }
  };
  add("Alert", rowsOf(data, "alerts"), ["title", "name", "description"], DUE_COLUMNS);
  add("Certificate", rowsOf(data, "certificates"), ["certificate_number", "name", "type", "certificate_type"], DUE_COLUMNS);
  add("Insurance", rowsOf(data, "insurance_policies"), ["provider", "policy_number", "name"], DUE_COLUMNS);
  add("Service", rowsOf(data, "services"), ["description", "service_type", "name"], NEXT_SERVICE_COLUMNS);
  // A scheduled service that was followed by a later service on the same vehicle is no longer outstanding.
  const lastService = new Map<string, string>();
  for (const service of rowsOf(data, "services")) {
    const date = rowDate(service, "service_date");
    if (date > (lastService.get(vehicleKey(service)) ?? "")) lastService.set(vehicleKey(service), date);
  }
  const outstanding = items.filter((item) => {
    if (item.kind !== "Service") return true;
    const vehicleId = vehicles.find((vehicle) => vehicleDisplayName(vehicle) === item.vehicle)?.id;
    const last = lastService.get(String(vehicleId));
    return !last || last < item.due;
  });
  const bucket = (id: DueBucketId, label: string, test: (days: number) => boolean): DueBucket => ({
    id,
    label,
    items: outstanding.filter((item) => test(item.daysAway)).sort((a, b) => a.due.localeCompare(b.due)),
  });
  return [
    bucket("overdue", "Overdue", (days) => days < 0),
    bucket("week", "Next 7 days", (days) => days >= 0 && days <= 7),
    bucket("month", "8 to 30 days", (days) => days > 7 && days <= 30),
    bucket("quarter", "31 to 90 days", (days) => days > 30 && days <= 90),
  ];
}

function buildExpenseMix(expenses: CostRecord[], scope: AnalyticsScope): ExpenseMixItem[] {
  const totals = new Map<string, number>();
  for (const expense of expenses) {
    if (!inScope(expense.vehicleId, scope) || !inRange(expense.date, scope.start, scope.end) || expense.cost <= 0) continue;
    const label = expense.type ?? "Uncategorised";
    totals.set(label, (totals.get(label) ?? 0) + expense.cost);
  }
  return [...totals.entries()].map(([label, amount]) => ({ label, amount })).sort((a, b) => b.amount - a.amount);
}

function buildCoverage(
  data: VehicleProfileData, scope: AnalyticsScope,
  fuel: FuelRecord[], services: CostRecord[], expenses: CostRecord[], trips: TripRecord[], odometer: OdoRecord[],
  vehicleCount: number,
): CoverageRow[] {
  const entries: Array<[VehicleProfileTableName, Array<{ vehicleId: string; date?: string }>]> = [
    ["fuel_consumptions", fuel], ["services", services], ["expenses", expenses], ["travel_logs", trips], ["odometer_logs", odometer],
    ["alerts", rowsOf(data, "alerts").map((row) => ({ vehicleId: vehicleKey(row) }))],
    ["certificates", rowsOf(data, "certificates").map((row) => ({ vehicleId: vehicleKey(row) }))],
    ["insurance_policies", rowsOf(data, "insurance_policies").map((row) => ({ vehicleId: vehicleKey(row) }))],
  ];
  return entries.map(([table, records]) => {
    const scoped = records.filter((record) => inScope(record.vehicleId, scope) && inRange(record.date ?? "", record.date === undefined ? "" : scope.start, record.date === undefined ? "" : scope.end));
    return {
      table,
      label: LABELS[table] ?? table,
      records: scoped.length,
      vehiclesCovered: new Set(scoped.map((record) => record.vehicleId).filter(Boolean)).size,
      vehiclesInScope: vehicleCount,
      truncated: data.tables.find((entry) => entry.name === table)?.truncated ?? false,
    };
  });
}

function buildInsights(
  scores: VehicleScore[], months: MonthPoint[], dueBuckets: DueBucket[], medianCostPerKm: number | null,
  comparison: PeriodComparison | null, coverage: CoverageRow[],
): Insight[] {
  const insights: Insight[] = [];
  const money = (value: number) => `₹${Math.round(value).toLocaleString("en-IN")}`;
  const overdue = dueBuckets.find((bucket) => bucket.id === "overdue")?.items ?? [];
  if (overdue.length) {
    const first = overdue[0];
    insights.push({
      id: "overdue", severity: "critical",
      title: `${overdue.length} overdue ${overdue.length === 1 ? "item" : "items"}`,
      detail: `${first.kind} for ${first.vehicle} was due ${-first.daysAway} day${first.daysAway === -1 ? "" : "s"} ago${overdue.length > 1 ? `, with ${overdue.length - 1} more overdue` : ""}.`,
    });
  }
  const week = dueBuckets.find((bucket) => bucket.id === "week")?.items ?? [];
  if (week.length) {
    insights.push({ id: "due-week", severity: "warning", title: `${week.length} due within 7 days`, detail: `${week[0].kind} for ${week[0].vehicle} is due on ${week[0].due}.` });
  }
  if (medianCostPerKm !== null) {
    for (const score of scores) {
      if (score.costPerKm !== null && score.costPerKm > medianCostPerKm * 1.5) {
        insights.push({
          id: `cost-outlier-${score.id}`, severity: "warning", vehicleId: score.id,
          title: `${score.name} costs more per km`,
          detail: `${money(score.costPerKm)} per km against a fleet median of ${money(medianCostPerKm)}.`,
        });
      }
    }
  }
  for (const score of scores) {
    if (score.mileage !== null && score.recentMileage !== null && score.fills >= 6 && score.recentMileage < score.mileage * 0.85) {
      insights.push({
        id: `mileage-${score.id}`, severity: "warning", vehicleId: score.id,
        title: `${score.name} mileage is falling`,
        detail: `The last 3 fills average ${score.recentMileage.toFixed(1)} km/L against ${score.mileage.toFixed(1)} km/L overall.`,
      });
    }
    if (score.daysSinceService !== null && score.daysSinceService > 180) {
      insights.push({
        id: `service-gap-${score.id}`, severity: "info", vehicleId: score.id,
        title: `${score.name} has no service for ${score.daysSinceService} days`,
        detail: `The last recorded service was on ${score.lastServiceDate}.`,
      });
    }
  }
  if (months.length >= 4) {
    const last = months[months.length - 1];
    // Months with no recorded cost are missing data rather than zero spend, so leave them out of the baseline.
    const earlier = months.slice(0, -1).map((month) => month.runningCost).filter((cost) => cost > 0);
    const baseline = earlier.length >= 3 ? average(earlier) : null;
    if (baseline && baseline > 0 && last.runningCost > baseline * 1.5) {
      insights.push({
        id: "spend-spike", severity: "warning",
        title: "Latest month spend is well above normal",
        detail: `${last.month} cost ${money(last.runningCost)}, against an average of ${money(baseline)} across earlier months with records.`,
      });
    }
    const priced = months.filter((month) => month.pricePerLitre !== null);
    if (priced.length >= 2) {
      const [before, latest] = priced.slice(-2);
      const change = ((latest.pricePerLitre as number) - (before.pricePerLitre as number)) / (before.pricePerLitre as number) * 100;
      if (Math.abs(change) >= 5) {
        insights.push({
          id: "fuel-price", severity: "info",
          title: `Fuel price ${change > 0 ? "rose" : "fell"} ${Math.abs(change).toFixed(1)}%`,
          detail: `Paid ₹${(latest.pricePerLitre as number).toFixed(2)} per litre in ${latest.month} against ₹${(before.pricePerLitre as number).toFixed(2)} in ${before.month}.`,
        });
      }
    }
  }
  if (comparison && comparison.running.percent !== null && Math.abs(comparison.running.percent) >= 20) {
    const up = comparison.running.percent > 0;
    insights.push({
      id: "period-change", severity: up ? "warning" : "info",
      title: `Running cost ${up ? "up" : "down"} ${Math.abs(comparison.running.percent).toFixed(0)}% on the previous period`,
      detail: `${money(comparison.running.current)} now against ${money(comparison.running.previous)} in the ${comparison.days} days before.`,
    });
  }
  const gaps = coverage.filter((row) => ["fuel_consumptions", "services", "travel_logs"].includes(row.table) && row.vehiclesInScope > 0 && row.vehiclesCovered < row.vehiclesInScope);
  if (gaps.length) {
    insights.push({
      id: "coverage", severity: "info",
      title: "Some vehicles have missing records",
      detail: gaps.map((row) => `${row.label}: ${row.vehiclesCovered} of ${row.vehiclesInScope} vehicles`).join("; ") + ". Cost per km is only shown for vehicles with distance recorded.",
    });
  }
  const order: Record<InsightSeverity, number> = { critical: 0, warning: 1, info: 2 };
  return insights.sort((a, b) => order[a.severity] - order[b.severity]);
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

export function computeVehicleAnalytics(data: VehicleProfileData, scope: AnalyticsScope): VehicleAnalytics {
  configureCodeLabels(data);
  const today = scope.today ?? todayIso();
  const fuel = readFuel(data);
  const services = readCosts(data, "services");
  const expenses = readCosts(data, "expenses");
  const trips = readTrips(data);
  const odometer = readOdometer(data);

  const totals = totalsFor(scope, scope.start, scope.end, fuel, services, expenses, trips);
  const comparison = buildComparison(scope, today, totals, fuel, services, expenses, trips);
  const { months, trimmed } = buildMonths(scope, fuel, services, expenses, trips);
  const scores = buildScores(data, scope, today, fuel, services, expenses, trips, odometer);
  const dueBuckets = buildDueBuckets(data, scope, today);
  const coverage = buildCoverage(data, scope, fuel, services, expenses, trips, odometer, scores.length);

  const costPerKmValues = scores.map((score) => score.costPerKm).filter((value): value is number => value !== null);
  const fleetMedianCostPerKm = costPerKmValues.length >= 3 ? median(costPerKmValues) : null;
  for (const score of scores) {
    if (fleetMedianCostPerKm !== null && score.costPerKm !== null && score.costPerKm > fleetMedianCostPerKm * 1.5) score.attention.push("High cost per km");
    if (score.mileage !== null && score.recentMileage !== null && score.fills >= 6 && score.recentMileage < score.mileage * 0.85) score.attention.push("Mileage falling");
    if (score.daysSinceService !== null && score.daysSinceService > 180) score.attention.push("Service gap");
  }

  const scoredDistance = sum(scores.map((score) => score.distanceKm));
  const scoredCost = sum(scores.filter((score) => score.distanceKm).map((score) => score.runningCost));
  const scoredFuel = sum(scores.filter((score) => score.distanceKm).map((score) => score.fuelCost));
  const mileageValues = scores.map((score) => score.mileage).filter((value): value is number => value !== null);
  const pricedFuel = fuel.filter((row) => inScope(row.vehicleId, scope) && inRange(row.date, scope.start, scope.end) && row.cost !== null && row.litres !== null && row.litres > 0);
  const pricedLitres = sum(pricedFuel.map((row) => row.litres));

  return {
    today,
    scope: { start: scope.start, end: scope.end, vehicles: scores.length },
    totals,
    costPerKm: scoredDistance > 0 && scoredCost > 0 ? scoredCost / scoredDistance : null,
    fuelCostPerKm: scoredDistance > 0 && scoredFuel > 0 ? scoredFuel / scoredDistance : null,
    mileage: average(mileageValues),
    pricePerLitre: pricedLitres > 0 ? sum(pricedFuel.map((row) => row.cost)) / pricedLitres : null,
    comparison,
    months,
    monthsTrimmed: trimmed,
    scores,
    dueBuckets,
    expenseMix: buildExpenseMix(expenses, scope),
    insights: buildInsights(scores, months, dueBuckets, fleetMedianCostPerKm, comparison, coverage),
    coverage,
    fleetMedianCostPerKm,
  };
}
