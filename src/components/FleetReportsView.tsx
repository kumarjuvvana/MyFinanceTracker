import { useMemo, useState } from "react";
import { Activity, AlertTriangle, BarChart3, Bell, CalendarClock, Car, FileText, Fuel, Gauge, Layers3, PieChart, Route, ShieldCheck, TrendingUp, Wallet, Wrench } from "lucide-react";
import { Badge, Button, Card, DateInput, EmptyState, Field, FilterDrawer, Select } from "./ui";
import { MultiSelect } from "./MultiSelect";
import { ColumnChart, Heatmap, HBarChart, LineChart, PALETTE, StackedAreaChart, inr } from "./bankAnalyticsCharts";
import { downloadReportCsv, downloadReportPdf, downloadReportWorkbook } from "../lib/reportExport";
import { fleetCategoryLabel, vehicleDisplayName } from "../lib/vehicleProfilePresentation";
import type { VehicleProfileRow } from "../lib/databaseApi";

type CostKind = "Expenses" | "Fuel" | "Services";
type Group = "month" | "quarter" | "year";
type ChartKind = "columns" | "lines" | "area";

const COST_KINDS: CostKind[] = ["Expenses", "Fuel", "Services"];
const KIND_COLOR: Record<CostKind, string> = { Expenses: "#f59e0b", Fuel: "#2563eb", Services: "#7c3aed" };
const DATE_FIELDS = ["date", "travel_date", "trip_date", "log_date", "recorded_at", "created_at"];

interface Cost { kind: CostKind; date: string; amount: number; vehicle: string; category: string; litres: number; mileage: number | null }

const num = (value: unknown): number => { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : 0; };
const day = (value: unknown): string => typeof value === "string" ? value.slice(0, 10) : "";
const text = (value: unknown, fallback = "—"): string => value === null || value === undefined || value === "" ? fallback : String(value);
const money = (value: number) => `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
const money2 = (value: number) => `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pick = (row: VehicleProfileRow, fields: string[]): string => { for (const field of fields) { const value = day(row[field]); if (value) return value; } return ""; };

function periodKey(date: string, group: Group): string {
  if (!/^\d{4}-\d{2}/.test(date)) return "";
  if (group === "year") return date.slice(0, 4);
  if (group === "quarter") return `${date.slice(0, 4)}-Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1}`;
  return date.slice(0, 7);
}

function periodLabel(key: string): string {
  if (/^\d{4}-\d{2}$/.test(key)) return new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
  if (/^\d{4}-Q\d$/.test(key)) return `${key.slice(5)} ${key.slice(2, 4)}`;
  return key;
}

function isoDaysFromToday(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function FleetDonut({ slices, total }: { slices: { label: string; value: number; color: string }[]; total: number }) {
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return <div className="fleet-donut">
    <svg viewBox="0 0 120 120" role="img" aria-label={`Cost mix: ${slices.map((slice) => `${slice.label} ${money(slice.value)}`).join(", ")}`}>
      <circle cx="60" cy="60" r={radius} fill="none" stroke="var(--an-grid, #e4e9e1)" strokeWidth="16" />
      {slices.filter((slice) => slice.value > 0).map((slice) => {
        const length = total > 0 ? (slice.value / total) * circumference : 0;
        const circle = <circle key={slice.label} cx="60" cy="60" r={radius} fill="none" stroke={slice.color} strokeWidth="16" strokeDasharray={`${length} ${circumference - length}`} strokeDashoffset={-offset} transform="rotate(-90 60 60)" />;
        offset += length;
        return circle;
      })}
      <text x="60" y="56" textAnchor="middle" className="fleet-donut-label">Total</text>
      <text x="60" y="72" textAnchor="middle" className="fleet-donut-value">{money(total)}</text>
    </svg>
    <ul className="fleet-donut-legend">{slices.map((slice) => <li key={slice.label}><i style={{ background: slice.color }} /><span>{slice.label}</span><strong>{money(slice.value)}</strong><em>{total > 0 ? `${((slice.value / total) * 100).toFixed(0)}%` : "0%"}</em></li>)}</ul>
  </div>;
}

export function FleetReportsView({ vehicles, expenses, fuel, services, travel, odometer, alerts, certificates, insurance }: {
  vehicles: VehicleProfileRow[]; expenses: VehicleProfileRow[]; fuel: VehicleProfileRow[]; services: VehicleProfileRow[]; travel: VehicleProfileRow[];
  odometer: VehicleProfileRow[]; alerts: VehicleProfileRow[]; certificates: VehicleProfileRow[]; insurance: VehicleProfileRow[];
}) {
  const [vehicleFilter, setVehicleFilter] = useState<string[]>([]);
  const [kindFilter, setKindFilter] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string[]>([]);
  const [period, setPeriod] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [group, setGroup] = useState<Group>("month");
  const [chartKind, setChartKind] = useState<ChartKind>("columns");
  const [dueWindow, setDueWindow] = useState("30");
  const [message, setMessage] = useState("");

  const vehicleNames = useMemo(() => new Map(vehicles.map((vehicle) => [String(vehicle.id), vehicleDisplayName(vehicle)])), [vehicles]);
  const nameOf = (row: VehicleProfileRow) => vehicleNames.get(String(row.vehicle_id)) ?? "Unassigned";

  const costs = useMemo<Cost[]>(() => [
    ...expenses.map((row) => ({ kind: "Expenses" as const, date: pick(row, ["date"]), amount: num(row.amount), vehicle: nameOf(row), category: fleetCategoryLabel("expenses", "expense_type", row.expense_type) ?? text(row.expense_type, "Uncategorised"), litres: 0, mileage: null })),
    ...fuel.map((row) => ({ kind: "Fuel" as const, date: pick(row, ["fill_date", "date"]), amount: num(row.total_cost), vehicle: nameOf(row), category: "Fuel", litres: num(row.fuel_quantity), mileage: row.mileage === null || row.mileage === undefined || row.mileage === "" ? null : num(row.mileage) })),
    ...services.map((row) => ({ kind: "Services" as const, date: pick(row, ["service_date", "date"]), amount: num(row.cost), vehicle: nameOf(row), category: text(row.service_type ?? row.description, "Service"), litres: 0, mileage: null })),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [expenses, fuel, services, vehicleNames]);

  const categoryOptions = useMemo(() => [...new Set(costs.map((cost) => cost.category))].sort((a, b) => a.localeCompare(b)), [costs]);

  function applyPeriod(value: string) {
    setPeriod(value);
    if (value === "all") { setFrom(""); setTo(""); return; }
    if (value === "today") { setFrom(""); setTo(isoDaysFromToday(0)); return; }
    if (value === "ytd") { setFrom(`${new Date().getFullYear()}-01-01`); setTo(""); return; }
    if (value === "custom") return;
    const start = new Date();
    start.setMonth(start.getMonth() - Number(value));
    setFrom(`${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-01`);
    setTo("");
  }

  const data = useMemo(() => {
    const inScope = (name: string, date: string) => (!vehicleFilter.length || vehicleFilter.includes(name)) && (!from || (date !== "" && date >= from)) && (!to || (date !== "" && date <= to));
    const kinds = kindFilter.length ? kindFilter : COST_KINDS;
    const chosen = costs.filter((cost) => kinds.includes(cost.kind) && (!categoryFilter.length || categoryFilter.includes(cost.category)) && inScope(cost.vehicle, cost.date));
    const trips = travel.filter((row) => inScope(nameOf(row), pick(row, DATE_FIELDS))).map((row) => ({ vehicle: nameOf(row), date: pick(row, DATE_FIELDS), km: num(row.distance ?? row.distance_km ?? row.total_distance ?? row.trip_distance) }));
    const keys = [...new Set([...chosen.map((cost) => periodKey(cost.date, group)), ...trips.map((trip) => periodKey(trip.date, group))].filter(Boolean))].sort();
    const perPeriod = (pred: (cost: Cost) => boolean) => keys.map((key) => chosen.filter((cost) => pred(cost) && periodKey(cost.date, group) === key).reduce((sum, cost) => sum + cost.amount, 0));
    const series = COST_KINDS.filter((kind) => kinds.includes(kind)).map((kind) => ({ name: kind, color: KIND_COLOR[kind], values: perPeriod((cost) => cost.kind === kind) }));
    const byKind = COST_KINDS.map((kind) => ({ label: kind, color: KIND_COLOR[kind], value: chosen.filter((cost) => cost.kind === kind).reduce((sum, cost) => sum + cost.amount, 0) }));
    const total = byKind.reduce((sum, slice) => sum + slice.value, 0);
    const fuelRows = chosen.filter((cost) => cost.kind === "Fuel");
    const litres = fuelRows.reduce((sum, cost) => sum + cost.litres, 0);
    const mileageRows = fuelRows.filter((cost) => cost.mileage !== null && cost.mileage > 0);
    const distance = trips.reduce((sum, trip) => sum + trip.km, 0);
    const vehicleList = [...new Set([...vehicleNames.values()])].filter((name) => !vehicleFilter.length || vehicleFilter.includes(name));
    const perVehicle = vehicleList.map((name) => {
      const mine = chosen.filter((cost) => cost.vehicle === name);
      const row = { vehicle: name, expenses: 0, fuel: 0, services: 0, total: 0, distance: trips.filter((trip) => trip.vehicle === name).reduce((sum, trip) => sum + trip.km, 0) };
      mine.forEach((cost) => { if (cost.kind === "Expenses") row.expenses += cost.amount; else if (cost.kind === "Fuel") row.fuel += cost.amount; else row.services += cost.amount; });
      row.total = row.expenses + row.fuel + row.services;
      return row;
    }).sort((a, b) => b.total - a.total);
    const categories = [...chosen.reduce((map, cost) => map.set(cost.category, (map.get(cost.category) ?? 0) + cost.amount), new Map<string, number>()).entries()]
      .map(([label, value]) => ({ label, value })).filter((entry) => entry.value > 0).sort((a, b) => b.value - a.value).slice(0, 8);
    const heatKeys = keys.slice(-12);
    const heat = perVehicle.map((vehicle) => heatKeys.map((key) => chosen.filter((cost) => cost.vehicle === vehicle.vehicle && periodKey(cost.date, group) === key).reduce((sum, cost) => sum + cost.amount, 0)));
    const mileageSeries = keys.map((key) => { const rows = mileageRows.filter((cost) => periodKey(cost.date, group) === key); return rows.length ? rows.reduce((sum, cost) => sum + (cost.mileage ?? 0), 0) / rows.length : 0; });
    const priceSeries = keys.map((key) => { const rows = fuelRows.filter((cost) => periodKey(cost.date, group) === key); const l = rows.reduce((sum, cost) => sum + cost.litres, 0); return l > 0 ? rows.reduce((sum, cost) => sum + cost.amount, 0) / l : 0; });
    const distanceSeries = keys.map((key) => trips.filter((trip) => periodKey(trip.date, group) === key).reduce((sum, trip) => sum + trip.km, 0));
    const latestOdometer = odometer.filter((row) => !vehicleFilter.length || vehicleFilter.includes(nameOf(row))).reduce((max, row) => Math.max(max, num(row.reading)), 0);
    const dueEnd = isoDaysFromToday(Number(dueWindow));
    const dueStart = isoDaysFromToday(-30);
    const today = isoDaysFromToday(0);
    const due = [
      ...alerts.filter((row) => row.is_resolved !== true).map((row) => ({ kind: "Alert", icon: "bell", title: text(row.title, "Alert"), date: day(row.due_date), vehicle: nameOf(row), hasVehicle: row.vehicle_id !== null && row.vehicle_id !== undefined })),
      ...certificates.map((row) => ({ kind: "Certificate", icon: "file", title: text(row.certificate_number, "Certificate"), date: day(row.due_date), vehicle: nameOf(row), hasVehicle: row.vehicle_id !== null && row.vehicle_id !== undefined })),
      ...insurance.map((row) => ({ kind: "Insurance", icon: "shield", title: text(row.provider, "Insurance"), date: day(row.due_date), vehicle: nameOf(row), hasVehicle: row.vehicle_id !== null && row.vehicle_id !== undefined })),
    ].filter((entry) => entry.date && entry.date >= dueStart && entry.date <= dueEnd && (!vehicleFilter.length || !entry.hasVehicle || vehicleFilter.includes(entry.vehicle)))
      .sort((a, b) => a.date.localeCompare(b.date)).map((entry) => ({ ...entry, overdue: entry.date < today, days: Math.round((new Date(entry.date).getTime() - new Date(today).getTime()) / 86400000) }));
    return { keys, series, byKind, total, litres, distance, mileage: mileageRows.length ? mileageRows.reduce((sum, cost) => sum + (cost.mileage ?? 0), 0) / mileageRows.length : 0, perVehicle, categories, heatKeys, heat, mileageSeries, priceSeries, distanceSeries, latestOdometer, due, recordCount: chosen.length, fuelCost: byKind[1].value };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [costs, travel, odometer, alerts, certificates, insurance, vehicleFilter, kindFilter, categoryFilter, from, to, group, dueWindow, vehicleNames]);

  const activeFilters = [vehicleFilter.length > 0, kindFilter.length > 0, categoryFilter.length > 0, period !== "all" || Boolean(from) || Boolean(to), group !== "month", dueWindow !== "30"].filter(Boolean).length;
  const categories = data.keys.map(periodLabel);
  const hasTrend = data.keys.length > 0 && data.series.length > 0 && data.total > 0;
  const costPerKm = data.distance > 0 ? data.total / data.distance : null;
  const summary = `${data.recordCount} cost records across ${data.perVehicle.length} vehicles; ${vehicleFilter.length ? `vehicles: ${vehicleFilter.join(", ")}; ` : ""}${from || to ? `dates ${from || "start"} to ${to || "today"}; ` : ""}expenses, fuel and services are shown separately to avoid double-counting. Source: RiderTracker records.`;

  async function run(kind: "csv" | "xlsx" | "pdf") {
    const vehicleRows = data.perVehicle.map((row) => ({ vehicle: row.vehicle, expenses: row.expenses, fuel: row.fuel, services: row.services, totalCost: row.total, travelDistanceKm: row.distance }));
    const monthRows = data.keys.map((key, index) => Object.fromEntries([["period", periodLabel(key)], ...data.series.map((series) => [series.name, series.values[index]])]));
    const dueRows = data.due.map((entry) => ({ type: entry.kind, item: entry.title, vehicle: entry.hasVehicle ? entry.vehicle : "", dueDate: entry.date, status: entry.overdue ? "Overdue" : entry.days <= 7 ? "Due soon" : "Upcoming" }));
    if (!vehicleRows.length && !monthRows.length) { setMessage("There is no fleet data to export for these filters."); return; }
    setMessage(kind === "csv" ? "Preparing CSV..." : kind === "xlsx" ? "Preparing Excel file..." : "Preparing PDF...");
    try {
      if (kind === "csv") downloadReportCsv("fleet-report", vehicleRows.length ? vehicleRows : monthRows);
      else if (kind === "pdf") await downloadReportPdf("fleet-report", vehicleRows.length ? vehicleRows : monthRows, summary);
      else await downloadReportWorkbook("fleet-report", "Fleet report", [
        { name: "Per vehicle", rows: vehicleRows, note: "Costs and travel by vehicle for the selected filters." },
        { name: "Cost trend", rows: monthRows, note: "Expenses, fuel and services are kept separate to avoid double-counting." },
        { name: "Due dates", rows: dueRows, note: "Alerts, certificates and insurance in the selected window." },
      ].filter((sheet) => sheet.rows.length), summary);
      setMessage(kind === "csv" ? "CSV downloaded." : kind === "xlsx" ? "Excel file downloaded." : "PDF downloaded.");
    } catch (caught) {
      setMessage(caught instanceof Error ? `Export failed: ${caught.message}` : "Export failed.");
    }
  }

  const trendCard = <Card className="bank-an-card fleet-wide-card">
    <div className="card-head"><div><h2 className="section-title">Cost trend</h2><p className="section-description">Expenses, fuel and services by {group}; pick the chart style that reads best.</p></div>
      <div className="fleet-chart-switch" role="group" aria-label="Chart style">
        <Button type="button" size="sm" variant={chartKind === "columns" ? "primary" : "outline"} aria-pressed={chartKind === "columns"} onClick={() => setChartKind("columns")}><BarChart3 size={13} />Columns</Button>
        <Button type="button" size="sm" variant={chartKind === "lines" ? "primary" : "outline"} aria-pressed={chartKind === "lines"} onClick={() => setChartKind("lines")}><TrendingUp size={13} />Lines</Button>
        <Button type="button" size="sm" variant={chartKind === "area" ? "primary" : "outline"} aria-pressed={chartKind === "area"} onClick={() => setChartKind("area")}><Layers3 size={13} />Stacked area</Button>
      </div></div>
    {hasTrend ? <>
      <div className="bank-an-legend">{data.series.map((series) => <span key={series.name}><i className="fleet-dot" style={{ background: series.color }} />{series.name}</span>)}</div>
      {chartKind === "columns" ? <ColumnChart label="Fleet cost trend" height={300} showValues={false} categories={categories} series={data.series} tooltip={(index) => categories[index] ?? ""} />
        : chartKind === "lines" ? <LineChart label="Fleet cost trend" categories={categories} series={data.series} tooltip={(index) => categories[index] ?? ""} />
          : <StackedAreaChart label="Fleet cost trend" categories={categories} series={data.series} tooltip={(index) => categories[index] ?? ""} />}
    </> : <EmptyState icon={<BarChart3 size={18} />} title="No cost history for these filters" description="Change the vehicle, cost type or date range, or add expense, fuel and service records." />}
  </Card>;

  return <div className="bank-an fleet-reports">
    <div className="toolbar filter-toolbar fleet-report-toolbar">
      <Field label="Vehicles"><MultiSelect ariaLabel="Filter fleet report by vehicle" allLabel="All vehicles" options={[...new Set(vehicleNames.values())]} value={vehicleFilter} onChange={setVehicleFilter} /></Field>
      <Field label="Cost type"><MultiSelect ariaLabel="Filter fleet report by cost type" allLabel="All cost types" options={COST_KINDS} value={kindFilter} onChange={setKindFilter} /></Field>
      <Field label="Period"><Select aria-label="Report period" value={period} onChange={(event) => applyPeriod(event.target.value)}>
        <option value="all">All records</option><option value="today">Till date (up to today)</option><option value="3">Last 3 months</option><option value="6">Last 6 months</option><option value="12">Last 12 months</option><option value="ytd">This year</option><option value="custom">Custom dates</option>
      </Select></Field>
      <FilterDrawer label="More filters" activeCount={activeFilters}>
        <Field label="Category / service type"><MultiSelect ariaLabel="Filter by category" allLabel="All categories" options={categoryOptions} value={categoryFilter} onChange={setCategoryFilter} /></Field>
        <Field label="From date"><DateInput aria-label="Fleet report from date" value={from} onValueChange={(value) => { setFrom(value); setPeriod("custom"); }} max={to || undefined} /></Field>
        <Field label="To date"><DateInput aria-label="Fleet report to date" value={to} onValueChange={(value) => { setTo(value); setPeriod("custom"); }} min={from || undefined} /></Field>
        <Field label="Group trend by"><Select aria-label="Group fleet trend" value={group} onChange={(event) => setGroup(event.target.value === "year" ? "year" : event.target.value === "quarter" ? "quarter" : "month")}><option value="month">Month</option><option value="quarter">Quarter</option><option value="year">Year</option></Select></Field>
        <Field label="Due dates window"><Select aria-label="Due dates window" value={dueWindow} onChange={(event) => setDueWindow(event.target.value)}><option value="30">Next 30 days</option><option value="60">Next 60 days</option><option value="90">Next 90 days</option></Select></Field>
        <Button type="button" size="sm" variant="outline" onClick={() => { setVehicleFilter([]); setKindFilter([]); setCategoryFilter([]); setPeriod("all"); setFrom(""); setTo(""); setGroup("month"); setDueWindow("30"); }}>Clear filters</Button>
      </FilterDrawer>
      <Badge>{data.recordCount.toLocaleString()} cost records · {money(data.total)}</Badge>
    </div>
    <div className="report-actions-row"><div className="report-actions">
      <Button type="button" size="sm" variant="outline" onClick={() => void run("csv")}>CSV</Button>
      <Button type="button" size="sm" variant="outline" onClick={() => void run("xlsx")}>Excel</Button>
      <Button type="button" size="sm" variant="outline" onClick={() => void run("pdf")}>PDF</Button>
      {message && <span className="report-action-message" role="status">{message}</span>}
    </div></div>

    <div className="stat-grid reports-hub-stats fleet-compact-stats">
      <Card className="stat-card"><div className="stat-top"><span>Total recorded cost</span><span className="stat-icon icon-green"><Wallet size={16} /></span></div><p className="stat-value">{money(data.total)}</p><div className="stat-foot">{data.recordCount} records · filters applied</div></Card>
      <Card className="stat-card"><div className="stat-top"><span>Fuel spend</span><span className="stat-icon icon-blue"><Fuel size={16} /></span></div><p className="stat-value">{money(data.fuelCost)}</p><div className="stat-foot">{data.litres.toLocaleString("en-IN", { maximumFractionDigits: 1 })} L{data.litres > 0 ? ` · ${money2(data.fuelCost / data.litres)}/L` : ""}</div></Card>
      <Card className="stat-card"><div className="stat-top"><span>Service costs</span><span className="stat-icon icon-purple"><Wrench size={16} /></span></div><p className="stat-value">{money(data.byKind[2].value)}</p><div className="stat-foot">Maintenance and repairs</div></Card>
      <Card className="stat-card"><div className="stat-top"><span>Travel distance</span><span className="stat-icon icon-green"><Route size={16} /></span></div><p className="stat-value">{data.distance.toLocaleString("en-IN")} km</p><div className="stat-foot">{costPerKm === null ? "No travel records" : `${money2(costPerKm)} cost per km`}</div></Card>
      <Card className="stat-card"><div className="stat-top"><span>Average mileage</span><span className="stat-icon icon-peach"><Activity size={16} /></span></div><p className="stat-value">{data.mileage > 0 ? `${data.mileage.toFixed(1)} km/L` : "—"}</p><div className="stat-foot">From fuel records with mileage</div></Card>
      <Card className="stat-card"><div className="stat-top"><span>Latest odometer</span><span className="stat-icon icon-blue"><Gauge size={16} /></span></div><p className="stat-value">{data.latestOdometer.toLocaleString("en-IN")} km</p><div className="stat-foot">Highest recorded reading</div></Card>
    </div>

    {trendCard}

    <div className="report-grid">
      <Card className="bank-an-card"><div className="card-head"><div><h2 className="section-title">Cost mix</h2><p className="section-description">Share of expenses, fuel and services.</p></div><PieChart size={16} /></div>
        {data.total > 0 ? <FleetDonut slices={data.byKind} total={data.total} /> : <EmptyState icon={<PieChart size={18} />} title="Nothing to split yet" description="Costs appear here once records match the filters." />}
      </Card>
      <Card className="bank-an-card"><div className="card-head"><div><h2 className="section-title">Cost by vehicle</h2><p className="section-description">Highest spending vehicles first.</p></div><Car size={16} /></div>
        {data.perVehicle.some((row) => row.total > 0) ? <HBarChart label="Cost by vehicle" color="#2f6b4a" total={data.total} items={data.perVehicle.filter((row) => row.total > 0).slice(0, 10).map((row) => ({ label: row.vehicle, value: row.total }))} /> : <EmptyState icon={<Car size={18} />} title="No vehicle costs" description="No costs match the current filters." />}
      </Card>
      <Card className="bank-an-card"><div className="card-head"><div><h2 className="section-title">Top categories</h2><p className="section-description">Expense categories, service types and fuel.</p></div><Layers3 size={16} /></div>
        {data.categories.length ? <HBarChart label="Cost by category" color="#f59e0b" total={data.total} items={data.categories} /> : <EmptyState icon={<Layers3 size={18} />} title="No categories" description="No costs match the current filters." />}
      </Card>
      <Card className="bank-an-card"><div className="card-head"><div><h2 className="section-title">Distance travelled</h2><p className="section-description">Kilometres from travel records by {group}.</p></div><Route size={16} /></div>
        {data.distanceSeries.some((value) => value > 0) ? <ColumnChart label="Distance travelled" height={260} showValues={false} symbol="" categories={categories} series={[{ name: "Distance (km)", color: PALETTE[2], values: data.distanceSeries }]} tooltip={(index) => categories[index] ?? ""} /> : <EmptyState icon={<Route size={18} />} title="No travel records" description="Distance appears when travel logs are recorded." />}
      </Card>
      <Card className="bank-an-card"><div className="card-head"><div><h2 className="section-title">Fuel efficiency</h2><p className="section-description">Average km/L per {group}.</p></div><Activity size={16} /></div>
        {data.mileageSeries.some((value) => value > 0) ? <LineChart label="Average mileage" symbol="" categories={categories} series={[{ name: "km/L", color: PALETTE[0], values: data.mileageSeries }]} tooltip={(index) => categories[index] ?? ""} /> : <EmptyState icon={<Activity size={18} />} title="No mileage recorded" description="Add mileage to fuel records to see efficiency." />}
      </Card>
      <Card className="bank-an-card"><div className="card-head"><div><h2 className="section-title">Fuel price per litre</h2><p className="section-description">Average price paid per {group}.</p></div><Fuel size={16} /></div>
        {data.priceSeries.some((value) => value > 0) ? <LineChart label="Fuel price per litre" categories={categories} series={[{ name: "₹ per litre", color: PALETTE[1], values: data.priceSeries }]} tooltip={(index) => categories[index] ?? ""} /> : <EmptyState icon={<Fuel size={18} />} title="No fuel quantity recorded" description="Price per litre needs litres on fuel records." />}
      </Card>
    </div>

    <Card className="bank-an-card"><div className="card-head"><div><h2 className="section-title">Spend heatmap</h2><p className="section-description">Total cost per vehicle across the latest {Math.min(12, data.keys.length || 12)} {group === "year" ? "years" : group === "quarter" ? "quarters" : "months"}.</p></div><Layers3 size={16} /></div>
      {data.heat.length && data.heatKeys.length && data.total > 0 ? <Heatmap label="Cost per vehicle by period" rowLabels={data.perVehicle.map((row) => row.vehicle)} colLabels={data.heatKeys.map(periodLabel)} values={data.heat} /> : <EmptyState icon={<Layers3 size={18} />} title="No heatmap yet" description="Costs by vehicle and period appear here." />}
    </Card>

    <Card className="bank-an-card"><div className="card-head"><div><h2 className="section-title">Due dates</h2><p className="section-description">Alerts, certificates and insurance from 30 days ago to the next {dueWindow} days.</p></div><CalendarClock size={16} /></div>
      {data.due.length ? <div className="fleet-due-list">{data.due.map((entry, index) => <div className="fleet-due-row" key={`${entry.kind}-${index}`}>
        <span className="fleet-due-icon">{entry.icon === "bell" ? <Bell size={15} /> : entry.icon === "shield" ? <ShieldCheck size={15} /> : <FileText size={15} />}</span>
        <div className="fleet-due-main"><strong>{entry.title}</strong><span>{entry.kind}{entry.hasVehicle ? ` · ${entry.vehicle}` : ""} · {new Date(entry.date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</span></div>
        <Badge tone={entry.overdue ? "amber" : entry.days <= 7 ? "amber" : "blue"}>{entry.overdue ? `Overdue ${Math.abs(entry.days)}d` : entry.days === 0 ? "Today" : `In ${entry.days}d`}</Badge>
      </div>)}</div> : <EmptyState icon={<ShieldCheck size={18} />} title="No due dates in this window" description="No alert, certificate or insurance dates match the filters." />}
    </Card>

    <Card className="table-card"><div className="card-head"><div><h2 className="section-title">Per-vehicle summary</h2><p className="section-description">Costs and travel for the selected filters; totals are below the table.</p></div><AlertTriangle size={16} /></div>
      {data.perVehicle.length ? <table className="data-table mobile-card-table"><thead><tr><th>Vehicle</th><th style={{ textAlign: "right" }}>Expenses</th><th style={{ textAlign: "right" }}>Fuel</th><th style={{ textAlign: "right" }}>Services</th><th style={{ textAlign: "right" }}>Total</th><th style={{ textAlign: "right" }}>Distance</th><th style={{ textAlign: "right" }}>Cost / km</th></tr></thead>
        <tbody>{data.perVehicle.map((row) => <tr key={row.vehicle}><td data-label="Vehicle"><span className="table-primary">{row.vehicle}</span></td><td data-label="Expenses" style={{ textAlign: "right" }}>{inr(row.expenses)}</td><td data-label="Fuel" style={{ textAlign: "right" }}>{inr(row.fuel)}</td><td data-label="Services" style={{ textAlign: "right" }}>{inr(row.services)}</td><td data-label="Total" style={{ textAlign: "right" }}><strong>{inr(row.total)}</strong></td><td data-label="Distance" style={{ textAlign: "right" }}>{row.distance.toLocaleString("en-IN")} km</td><td data-label="Cost / km" style={{ textAlign: "right" }}>{row.distance > 0 ? money2(row.total / row.distance) : "—"}</td></tr>)}</tbody>
        <tfoot><tr><td><strong>Total</strong></td><td style={{ textAlign: "right" }}><strong>{inr(data.byKind[0].value)}</strong></td><td style={{ textAlign: "right" }}><strong>{inr(data.byKind[1].value)}</strong></td><td style={{ textAlign: "right" }}><strong>{inr(data.byKind[2].value)}</strong></td><td style={{ textAlign: "right" }}><strong>{inr(data.total)}</strong></td><td style={{ textAlign: "right" }}><strong>{data.distance.toLocaleString("en-IN")} km</strong></td><td style={{ textAlign: "right" }}><strong>{costPerKm === null ? "—" : money2(costPerKm)}</strong></td></tr></tfoot></table>
        : <EmptyState icon={<Car size={18} />} title="No vehicles" description="Add a vehicle record to start the fleet report." />}
    </Card>
  </div>;
}
