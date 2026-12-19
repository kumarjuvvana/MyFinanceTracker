import { useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, BarChart3, Download, Fuel, Gauge, IndianRupee, Route, ShieldCheck, Wrench } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "./ui";
import { ColumnChart, HBarChart } from "./bankAnalyticsCharts";
import type { VehicleProfileData } from "../lib/databaseApi";
import {
  computeVehicleAnalytics,
  type Delta,
  type DueBucket,
  type Insight,
  type MonthPoint,
  type VehicleAnalytics,
  type VehicleScore,
} from "../lib/vehicleAnalytics";

const FUEL = "#2563eb";
const SERVICE = "#7c3aed";
const OTHER = "#0d9488";

type TabId = "overview" | "trends" | "scorecard" | "costs" | "compliance" | "coverage";

const TABS: Array<{ id: TabId; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "trends", label: "Trends" },
  { id: "scorecard", label: "Vehicle scorecard" },
  { id: "costs", label: "Costs" },
  { id: "compliance", label: "Due dates" },
  { id: "coverage", label: "Data coverage" },
];

const number = (value: number, digits = 1) => value.toLocaleString("en-IN", { maximumFractionDigits: digits });
const money = (value: number) => `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
const perKm = (value: number | null) => value === null ? "—" : `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function monthLabel(month: string): string {
  const [year, number_] = month.split("-").map(Number);
  return new Date(year, number_ - 1, 1).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
}

function dateLabel(iso: string): string {
  if (!iso) return "—";
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | null>>) {
  const cell = (value: string | number | null) => `"${String(value ?? "").replace(/"/g, "\"\"")}"`;
  const content = [headers, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function VehicleAnalyticsViews({ data, vehicleIds, start, end, onSelectVehicle }: {
  data: VehicleProfileData;
  /** Vehicles in scope, or null when no vehicle filter is applied. */
  vehicleIds: ReadonlySet<string> | null;
  start: string;
  end: string;
  onSelectVehicle: (vehicleId: string) => void;
}) {
  const [tab, setTab] = useState<TabId>("overview");
  // The parent rebuilds its id set on every render, so key the memo on the ids themselves.
  const idKey = vehicleIds ? [...vehicleIds].sort().join("|") : "*";
  const analytics = useMemo(
    () => computeVehicleAnalytics(data, { vehicleIds, start, end }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, idKey, start, end],
  );

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = TABS[(index + step + TABS.length) % TABS.length];
    setTab(next.id);
    document.getElementById(`va-tab-${next.id}`)?.focus();
  }

  const overdueCount = analytics.dueBuckets.find((bucket) => bucket.id === "overdue")?.items.length ?? 0;

  return <section className="va" aria-label="Vehicle analytics">
    <div className="va-head">
      <div><h3>Analytics</h3><p>Cost, usage and due dates for the vehicles and period selected above. Figures use recorded data only.</p></div>
    </div>
    <div className="va-tabs" role="tablist" aria-label="Analytics views">
      {TABS.map((entry, index) => <button
        key={entry.id}
        id={`va-tab-${entry.id}`}
        type="button"
        role="tab"
        aria-selected={tab === entry.id}
        aria-controls={`va-panel-${entry.id}`}
        tabIndex={tab === entry.id ? 0 : -1}
        className={tab === entry.id ? "is-active" : ""}
        onClick={() => setTab(entry.id)}
        onKeyDown={(event) => onTabKeyDown(event, index)}
      >{entry.label}{entry.id === "compliance" && overdueCount > 0 && <span className="va-tab-count">{overdueCount}</span>}</button>)}
    </div>
    <div id={`va-panel-${tab}`} role="tabpanel" aria-labelledby={`va-tab-${tab}`} className="va-panel">
      {tab === "overview" && <OverviewView analytics={analytics} onSelectVehicle={onSelectVehicle} />}
      {tab === "trends" && <TrendsView analytics={analytics} />}
      {tab === "scorecard" && <ScorecardView analytics={analytics} onSelectVehicle={onSelectVehicle} />}
      {tab === "costs" && <CostsView analytics={analytics} />}
      {tab === "compliance" && <DueView buckets={analytics.dueBuckets} />}
      {tab === "coverage" && <CoverageView analytics={analytics} />}
    </div>
  </section>;
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

function DeltaChip({ delta, goodWhen }: { delta: Delta | undefined; goodWhen: "down" | "neutral" }) {
  if (!delta) return null;
  if (delta.percent === null) return <small className="va-delta va-delta-flat">{delta.current > 0 ? "No earlier data" : "No change"}</small>;
  const up = delta.percent > 0;
  const flat = Math.abs(delta.percent) < 0.5;
  const tone = flat || goodWhen === "neutral" ? "flat" : up ? "bad" : "good";
  return <small className={`va-delta va-delta-${tone}`}>
    {flat ? "No change" : <>{up ? <ArrowUp size={11} aria-hidden="true" /> : <ArrowDown size={11} aria-hidden="true" />}{Math.abs(delta.percent).toFixed(0)}%</>}
    <span className="va-sr"> {up ? "higher" : "lower"} than the previous period</span>
  </small>;
}

function Tile({ icon, label, value, note, delta, goodWhen = "down", color }: {
  icon: ReactNode; label: string; value: string; note?: string; delta?: Delta; goodWhen?: "down" | "neutral"; color: string;
}) {
  return <div className="va-tile">
    <span className="va-tile-icon" style={{ color, background: `${color}14` }}>{icon}</span>
    <span className="va-tile-label">{label}</span>
    <strong>{value}</strong>
    <div className="va-tile-foot"><DeltaChip delta={delta} goodWhen={goodWhen} />{note && <small>{note}</small>}</div>
  </div>;
}

function OverviewView({ analytics, onSelectVehicle }: { analytics: VehicleAnalytics; onSelectVehicle: (id: string) => void }) {
  const { totals, comparison } = analytics;
  const hasAnyData = totals.runningCost > 0 || totals.distanceKm > 0;
  return <>
    <div className="va-tiles">
      <Tile icon={<IndianRupee size={16} />} label="Running cost" value={money(totals.runningCost)} note="Fuel, service and other" delta={comparison?.running} color={FUEL} />
      <Tile icon={<Fuel size={16} />} label="Fuel" value={money(totals.fuelCost)} note={totals.fuelLitres > 0 ? `${number(totals.fuelLitres)} L in ${totals.fills} fills` : `${totals.fills} fills`} delta={comparison?.fuel} color={FUEL} />
      <Tile icon={<Wrench size={16} />} label="Maintenance" value={money(totals.serviceCost)} note={`${totals.services} services`} delta={comparison?.service} color={SERVICE} />
      <Tile icon={<BarChart3 size={16} />} label="Other expenses" value={money(totals.expenseCost)} delta={comparison?.expense} color={OTHER} />
      <Tile icon={<Route size={16} />} label="Distance" value={totals.distanceKm > 0 ? `${number(totals.distanceKm, 0)} km` : "—"} note="From travel logs" delta={comparison?.distance} goodWhen="neutral" color={OTHER} />
      <Tile icon={<Gauge size={16} />} label="Cost per km" value={perKm(analytics.costPerKm)} note={analytics.fuelCostPerKm === null ? "Needs distance and cost" : `Fuel alone ${perKm(analytics.fuelCostPerKm)}`} color={SERVICE} />
      <Tile icon={<Gauge size={16} />} label="Average mileage" value={analytics.mileage === null ? "—" : `${number(analytics.mileage, 1)} km/L`} note="Average across vehicles" color={OTHER} />
      <Tile icon={<Fuel size={16} />} label="Fuel price paid" value={analytics.pricePerLitre === null ? "—" : `₹${number(analytics.pricePerLitre, 2)}/L`} note="Weighted by litres" color={FUEL} />
    </div>
    <p className="va-note">{comparison
      ? <>Changes compare {dateLabel(analytics.scope.start)} to {dateLabel(analytics.scope.end || analytics.today)} with the {comparison.days} days before it ({dateLabel(comparison.previousStart)} to {dateLabel(comparison.previousEnd)}).</>
      : "Choose a period or a From date in the filters to see how this period compares with the one before it."}</p>
    <Card className="va-card">
      <div className="va-card-head"><h4>What needs attention</h4><p>Rules run on the records in scope. Each item shows the figures behind it.</p></div>
      {analytics.insights.length
        ? <ul className="va-insights">{analytics.insights.map((insight) => <InsightRow key={insight.id} insight={insight} onSelectVehicle={onSelectVehicle} />)}</ul>
        : <EmptyState icon={<ShieldCheck size={18} />} title={hasAnyData ? "Nothing needs attention" : "No records in this selection"} description={hasAnyData ? "No overdue items, cost outliers, falling mileage or spend spikes were found." : "Widen the period or vehicle filters, or add fuel, service and travel records."} />}
    </Card>
  </>;
}

function InsightRow({ insight, onSelectVehicle }: { insight: Insight; onSelectVehicle: (id: string) => void }) {
  const label = insight.severity === "critical" ? "Act now" : insight.severity === "warning" ? "Review" : "Note";
  return <li className={`va-insight va-sev-${insight.severity}`}>
    <span className="va-sev">{label}</span>
    <div><strong>{insight.title}</strong><span>{insight.detail}</span></div>
    {insight.vehicleId && <Button type="button" size="sm" variant="outline" onClick={() => onSelectVehicle(insight.vehicleId as string)}>Show vehicle</Button>}
  </li>;
}

// ---------------------------------------------------------------------------
// Trends
// ---------------------------------------------------------------------------

function MiniTrend({ title, subtitle, months: allMonths, pick, format, color }: {
  title: string; subtitle: string; months: MonthPoint[]; pick: (month: MonthPoint) => number | null; format: (value: number) => string; color: string;
}) {
  // Plot only from the first to the last month that has a value, so empty months do not squash the line.
  const firstWithData = allMonths.findIndex((month) => pick(month) !== null);
  const lastWithData = allMonths.length - 1 - [...allMonths].reverse().findIndex((month) => pick(month) !== null);
  const months = firstWithData === -1 ? [] : allMonths.slice(firstWithData, lastWithData + 1);
  const values = months.map(pick);
  const present = values.filter((value): value is number => value !== null);
  const W = 360;
  const H = 120;
  const pad = { top: 12, right: 10, bottom: 22, left: 10 };
  if (present.length < 2) {
    return <Card className="va-card va-mini"><div className="va-card-head"><h4>{title}</h4><p>{subtitle}</p></div>
      <p className="va-empty-line">{present.length === 1 ? `Only one month has data (${format(present[0])}). A trend needs at least two.` : "No months have the data needed for this trend."}</p></Card>;
  }
  const lo = Math.min(...present);
  const hi = Math.max(...present);
  const span = hi - lo || Math.max(Math.abs(hi), 1);
  const x = (index: number) => pad.left + (months.length === 1 ? 0 : ((W - pad.left - pad.right) * index) / (months.length - 1));
  const y = (value: number) => pad.top + (H - pad.top - pad.bottom) * (1 - (value - lo) / span);
  const segments: string[] = [];
  let current = "";
  values.forEach((value, index) => {
    if (value === null) { if (current) segments.push(current); current = ""; return; }
    current += `${current ? "L" : "M"}${x(index).toFixed(1)} ${y(value).toFixed(1)}`;
  });
  if (current) segments.push(current);
  const lastIndex = values.map((value) => value !== null).lastIndexOf(true);
  const last = values[lastIndex] as number;
  const first = present[0];
  const change = first ? ((last - first) / first) * 100 : null;
  return <Card className="va-card va-mini">
    <div className="va-card-head"><h4>{title}</h4><p>{subtitle}</p></div>
    <div className="va-mini-value"><strong>{format(last)}</strong><small>{monthLabel(months[lastIndex].month)}{change !== null && Math.abs(change) >= 0.5 ? ` · ${change > 0 ? "+" : ""}${change.toFixed(0)}% since ${monthLabel(months[0].month)}` : ""}</small></div>
    <svg viewBox={`0 0 ${W} ${H}`} className="va-mini-svg" role="img" aria-label={`${title}, ${format(lo)} to ${format(hi)} across ${months.length} months, latest ${format(last)}`}>
      {segments.map((path) => <path key={path} d={path} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />)}
      {values.map((value, index) => value === null ? null : <circle key={months[index].month} cx={x(index)} cy={y(value)} r={3} fill={color}><title>{`${monthLabel(months[index].month)}: ${format(value)}`}</title></circle>)}
      <text className="va-axis" x={pad.left} y={H - 5}>{monthLabel(months[0].month)}</text>
      <text className="va-axis" x={W - pad.right} y={H - 5} textAnchor="end">{monthLabel(months[months.length - 1].month)}</text>
    </svg>
    <div className="va-mini-range"><span>Low {format(lo)}</span><span>High {format(hi)}</span></div>
  </Card>;
}

function TrendsView({ analytics }: { analytics: VehicleAnalytics }) {
  const { months } = analytics;
  if (!months.length) {
    return <EmptyState icon={<BarChart3 size={18} />} title="No dated records in this selection" description="Monthly trends need fuel, service, expense or travel records with dates inside the chosen period." />;
  }
  const categories = months.map((month) => monthLabel(month.month));
  return <>
    <Card className="va-card">
      <div className="va-card-head"><h4>Monthly running cost</h4><p>Fuel, maintenance and other expenses by month.{analytics.monthsTrimmed ? " Showing the latest 36 months." : ""}</p></div>
      <Legend items={[["Fuel", FUEL], ["Maintenance", SERVICE], ["Other expenses", OTHER]]} />
      <ColumnChart
        categories={categories}
        series={[
          { name: "Fuel", color: FUEL, values: months.map((month) => month.fuelCost) },
          { name: "Maintenance", color: SERVICE, values: months.map((month) => month.serviceCost) },
          { name: "Other expenses", color: OTHER, values: months.map((month) => month.expenseCost) },
        ]}
        showValues={months.length <= 8}
        label="Monthly running cost by category"
        tooltip={(index) => `${categories[index]}\nFuel ${money(months[index].fuelCost)}\nMaintenance ${money(months[index].serviceCost)}\nOther ${money(months[index].expenseCost)}\nTotal ${money(months[index].runningCost)}`}
        height={300}
      />
    </Card>
    <div className="va-mini-grid">
      <MiniTrend title="Cost per km" subtitle="Months with both cost and distance" months={months} pick={(month) => month.costPerKm} format={(value) => `₹${number(value, 2)}`} color={SERVICE} />
      <MiniTrend title="Mileage" subtitle="Average recorded km/L" months={months} pick={(month) => month.mileage} format={(value) => `${number(value, 1)} km/L`} color={OTHER} />
      <MiniTrend title="Fuel price paid" subtitle="Cost per litre across fills" months={months} pick={(month) => month.pricePerLitre} format={(value) => `₹${number(value, 2)}`} color={FUEL} />
      <MiniTrend title="Distance" subtitle="Kilometres from travel logs" months={months} pick={(month) => month.distanceKm > 0 ? month.distanceKm : null} format={(value) => `${number(value, 0)} km`} color={OTHER} />
    </div>
  </>;
}

function Legend({ items }: { items: Array<[string, string]> }) {
  return <ul className="va-legend">{items.map(([label, color]) => <li key={label}><span style={{ background: color }} />{label}</li>)}</ul>;
}

// ---------------------------------------------------------------------------
// Scorecard
// ---------------------------------------------------------------------------

type SortKey = "name" | "distanceKm" | "runningCost" | "costPerKm" | "fuelCost" | "serviceCost" | "expenseCost" | "mileage" | "daysSinceService" | "value";

const SCORE_COLUMNS: Array<{ key: SortKey; label: string; numeric: boolean }> = [
  { key: "name", label: "Vehicle", numeric: false },
  { key: "distanceKm", label: "Distance", numeric: true },
  { key: "runningCost", label: "Running cost", numeric: true },
  { key: "costPerKm", label: "Cost per km", numeric: true },
  { key: "fuelCost", label: "Fuel", numeric: true },
  { key: "serviceCost", label: "Maintenance", numeric: true },
  { key: "expenseCost", label: "Other", numeric: true },
  { key: "mileage", label: "Mileage", numeric: true },
  { key: "daysSinceService", label: "Since service", numeric: true },
  { key: "value", label: "Recorded value", numeric: true },
];

function ScorecardView({ analytics, onSelectVehicle }: { analytics: VehicleAnalytics; onSelectVehicle: (id: string) => void }) {
  const [sortKey, setSortKey] = useState<SortKey>("runningCost");
  const [direction, setDirection] = useState<"asc" | "desc">("desc");
  const rows = useMemo(() => {
    const sorted = [...analytics.scores].sort((left, right) => {
      if (sortKey === "name") return left.name.localeCompare(right.name, undefined, { sensitivity: "base" });
      const a = left[sortKey] as number | null;
      const b = right[sortKey] as number | null;
      if (a === null && b === null) return 0;
      if (a === null) return 1;
      if (b === null) return -1;
      return a - b;
    });
    return direction === "asc" ? sorted : sorted.reverse();
  }, [analytics.scores, sortKey, direction]);

  if (!analytics.scores.length) {
    return <EmptyState icon={<BarChart3 size={18} />} title="No vehicles in this selection" description="Reset the vehicle filters to see the scorecard." />;
  }
  const costs = analytics.scores.map((score) => score.costPerKm).filter((value): value is number => value !== null);
  const bestCost = costs.length >= 3 ? Math.min(...costs) : null;
  const worstCost = costs.length >= 3 ? Math.max(...costs) : null;
  const maxCost = Math.max(...costs, 0);

  function sortBy(key: SortKey) {
    if (key === sortKey) setDirection(direction === "asc" ? "desc" : "asc");
    else { setSortKey(key); setDirection(key === "name" ? "asc" : "desc"); }
  }

  function exportCsv() {
    downloadCsv(`vehicle-scorecard-${analytics.today}.csv`,
      ["Vehicle", "Type", "Distance km", "Distance source", "Fuel litres", "Fuel cost", "Maintenance cost", "Other expenses", "Running cost", "Cost per km", "Mileage km/L", "Last service", "Days since service", "Recorded value", "Flags"],
      analytics.scores.map((score) => [score.name, score.type, score.distanceKm, score.distanceSource ?? "", score.fuelLitres, score.fuelCost, score.serviceCost, score.expenseCost, score.runningCost, score.costPerKm === null ? null : Number(score.costPerKm.toFixed(2)), score.mileage === null ? null : Number(score.mileage.toFixed(2)), score.lastServiceDate, score.daysSinceService, score.value, score.attention.join("; ")]));
  }

  return <Card className="va-card">
    <div className="va-card-head va-card-head-row">
      <div><h4>Vehicle scorecard</h4><p>Compare vehicles side by side. Select a column to sort, or a vehicle name to filter the whole report to it.</p></div>
      <Button type="button" variant="outline" size="sm" onClick={exportCsv}><Download size={14} />Download CSV</Button>
    </div>
    <div className="va-table-wrap">
      <table className="va-table">
        <thead><tr>{SCORE_COLUMNS.map((column) => <th key={column.key} className={column.numeric ? "is-num" : ""} aria-sort={sortKey === column.key ? (direction === "asc" ? "ascending" : "descending") : "none"}>
          <button type="button" onClick={() => sortBy(column.key)}>{column.label}{sortKey === column.key ? (direction === "asc" ? " ↑" : " ↓") : ""}</button>
        </th>)}<th>Flags</th></tr></thead>
        <tbody>{rows.map((score) => <ScoreRow key={score.id} score={score} maxCost={maxCost} isBest={bestCost !== null && score.costPerKm === bestCost} isWorst={worstCost !== null && score.costPerKm === worstCost && worstCost !== bestCost} onSelect={() => onSelectVehicle(score.id)} />)}</tbody>
      </table>
    </div>
    <p className="va-note">Distance comes from travel logs. Where a vehicle has none, the span between its first and last odometer readings is used and marked with *. Cost per km is blank without distance. Best and highest cost per km are marked once at least three vehicles have one. {analytics.fleetMedianCostPerKm !== null && <>Fleet median: {perKm(analytics.fleetMedianCostPerKm)} per km.</>}</p>
  </Card>;
}

function ScoreRow({ score, maxCost, isBest, isWorst, onSelect }: { score: VehicleScore; maxCost: number; isBest: boolean; isWorst: boolean; onSelect: () => void }) {
  const trend = score.mileage !== null && score.recentMileage !== null ? score.recentMileage - score.mileage : null;
  return <tr>
    <th scope="row" className="va-vehicle"><button type="button" onClick={onSelect}>{score.name}</button>{score.type !== "—" && <small>{score.type}</small>}</th>
    <td className="is-num">{score.distanceKm === null ? "—" : `${number(score.distanceKm, 0)} km${score.distanceSource === "odometer" ? "*" : ""}`}</td>
    <td className="is-num">{score.runningCost > 0 ? money(score.runningCost) : "—"}</td>
    <td className="is-num va-cpk">
      <span>{perKm(score.costPerKm)}</span>
      {score.costPerKm !== null && maxCost > 0 && <i style={{ width: `${Math.max(4, (score.costPerKm / maxCost) * 100)}%` }} aria-hidden="true" />}
      {isBest && <Badge tone="green">Lowest</Badge>}{isWorst && <Badge tone="amber">Highest</Badge>}
    </td>
    <td className="is-num">{score.fuelCost > 0 ? money(score.fuelCost) : "—"}</td>
    <td className="is-num">{score.serviceCost > 0 ? money(score.serviceCost) : "—"}</td>
    <td className="is-num">{score.expenseCost > 0 ? money(score.expenseCost) : "—"}</td>
    <td className="is-num">{score.mileage === null ? "—" : <>{number(score.mileage, 1)} km/L{trend !== null && Math.abs(trend) >= 0.3 && <span className={trend < 0 ? "va-down" : "va-up"} title={`Last 3 fills: ${number(score.recentMileage as number, 1)} km/L`}>{trend < 0 ? " ↓" : " ↑"}</span>}</>}</td>
    <td className="is-num">{score.daysSinceService === null ? "—" : `${score.daysSinceService} d`}</td>
    <td className="is-num">{score.value === null ? "—" : money(score.value)}</td>
    <td>{score.attention.length ? score.attention.map((flag) => <Badge key={flag} tone="amber">{flag}</Badge>) : <span className="va-muted">—</span>}</td>
  </tr>;
}

// ---------------------------------------------------------------------------
// Costs
// ---------------------------------------------------------------------------

function CostsView({ analytics }: { analytics: VehicleAnalytics }) {
  const { totals } = analytics;
  if (totals.runningCost <= 0) {
    return <EmptyState icon={<IndianRupee size={18} />} title="No costs recorded in this selection" description="Fuel, service and expense amounts appear here once records with costs fall inside the chosen period." />;
  }
  const parts: Array<[string, number, string]> = [["Fuel", totals.fuelCost, FUEL], ["Maintenance", totals.serviceCost, SERVICE], ["Other expenses", totals.expenseCost, OTHER]];
  const perVehicle = [...analytics.scores].filter((score) => score.runningCost > 0).sort((a, b) => b.runningCost - a.runningCost);
  const maxVehicle = Math.max(...perVehicle.map((score) => score.runningCost), 1);
  return <>
    <Card className="va-card">
      <div className="va-card-head"><h4>Where the money goes</h4><p>Share of {money(totals.runningCost)} recorded running cost.</p></div>
      <div className="va-split" role="img" aria-label={parts.map(([label, value]) => `${label} ${((value / totals.runningCost) * 100).toFixed(0)} percent`).join(", ")}>
        {parts.filter(([, value]) => value > 0).map(([label, value, color]) => <span key={label} style={{ width: `${(value / totals.runningCost) * 100}%`, background: color }} title={`${label}: ${money(value)}`} />)}
      </div>
      <ul className="va-split-legend">{parts.map(([label, value, color]) => <li key={label}><span style={{ background: color }} /><strong>{label}</strong><em>{money(value)}</em><small>{((value / totals.runningCost) * 100).toFixed(0)}%</small></li>)}</ul>
    </Card>
    <Card className="va-card">
      <div className="va-card-head"><h4>Cost by vehicle</h4><p>Each bar is split into fuel, maintenance and other expenses.</p></div>
      <Legend items={[["Fuel", FUEL], ["Maintenance", SERVICE], ["Other expenses", OTHER]]} />
      <ul className="va-stack-list">{perVehicle.map((score) => <li key={score.id}>
        <span className="va-stack-name" title={score.name}>{score.name}</span>
        <span className="va-stack-bar" style={{ width: `${(score.runningCost / maxVehicle) * 100}%` }} role="img" aria-label={`${score.name}: fuel ${money(score.fuelCost)}, maintenance ${money(score.serviceCost)}, other ${money(score.expenseCost)}`}>
          {[[score.fuelCost, FUEL], [score.serviceCost, SERVICE], [score.expenseCost, OTHER]].map(([value, color]) => (value as number) > 0 ? <i key={color as string} style={{ width: `${((value as number) / score.runningCost) * 100}%`, background: color as string }} /> : null)}
        </span>
        <strong>{money(score.runningCost)}</strong>
      </li>)}</ul>
    </Card>
    {analytics.expenseMix.length > 0 && <Card className="va-card">
      <div className="va-card-head"><h4>Other expenses by type</h4><p>Types appear as recorded; the profile stores codes without names for some of them.</p></div>
      <HBarChart items={analytics.expenseMix.slice(0, 10).map((item) => ({ label: item.label, value: item.amount }))} color={OTHER} label="Other expenses by type" total={analytics.expenseMix.reduce((sum, item) => sum + item.amount, 0)} />
    </Card>}
  </>;
}

// ---------------------------------------------------------------------------
// Due dates
// ---------------------------------------------------------------------------

function DueView({ buckets }: { buckets: DueBucket[] }) {
  const total = buckets.reduce((sum, bucket) => sum + bucket.items.length, 0);
  if (!total) {
    return <EmptyState icon={<ShieldCheck size={18} />} title="No open due dates in the next 90 days" description="Alerts, certificates, insurance policies and scheduled services with a due date appear here. Resolved alerts and services already followed up are left out." />;
  }
  return <div className="va-due-grid">{buckets.map((bucket) => <Card className={`va-card va-due va-due-${bucket.id}`} key={bucket.id}>
    <div className="va-card-head"><h4>{bucket.label}</h4><Badge tone={bucket.id === "overdue" && bucket.items.length ? "amber" : "neutral"}>{bucket.items.length}</Badge></div>
    {bucket.items.length
      ? <ul className="va-due-list">{bucket.items.slice(0, 12).map((item, index) => <li key={`${item.kind}-${item.due}-${index}`}>
        <div><strong>{item.label}</strong><small>{item.kind} · {item.vehicle}</small></div>
        <span>{dateLabel(item.due)}<small>{item.daysAway < 0 ? `${-item.daysAway} d overdue` : item.daysAway === 0 ? "Today" : `In ${item.daysAway} d`}</small></span>
      </li>)}</ul>
      : <p className="va-empty-line">Nothing here.</p>}
    {bucket.items.length > 12 && <p className="va-note">Showing 12 of {bucket.items.length}.</p>}
  </Card>)}</div>;
}

// ---------------------------------------------------------------------------
// Coverage
// ---------------------------------------------------------------------------

function CoverageView({ analytics }: { analytics: VehicleAnalytics }) {
  return <Card className="va-card">
    <div className="va-card-head"><h4>Data coverage</h4><p>How much of the selection each analysis rests on. Gaps here explain blank cells in the scorecard.</p></div>
    <div className="va-table-wrap">
      <table className="va-table">
        <thead><tr><th>Records</th><th className="is-num">In scope</th><th className="is-num">Vehicles covered</th><th>Coverage</th></tr></thead>
        <tbody>{analytics.coverage.map((row) => {
          const percent = row.vehiclesInScope ? Math.round((row.vehiclesCovered / row.vehiclesInScope) * 100) : 0;
          return <tr key={row.table}>
            <th scope="row">{row.label}{row.truncated && <Badge tone="amber">First 1,000 loaded</Badge>}</th>
            <td className="is-num">{row.records.toLocaleString("en-IN")}</td>
            <td className="is-num">{row.vehiclesCovered} of {row.vehiclesInScope}</td>
            <td><span className="va-cover"><i style={{ width: `${percent}%` }} /></span><small className="va-cover-pct">{percent}%</small></td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <p className="va-note"><AlertTriangle size={12} aria-hidden="true" /> Totals only include rows loaded from the profile. Where a table shows "First 1,000 loaded", older records are not counted. Fleet value, depreciation and profit are not calculated because the profile has no verified history for them.</p>
  </Card>;
}

