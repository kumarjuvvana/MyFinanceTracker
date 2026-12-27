import { useId, useState } from "react";
import { ChevronDown, ChevronRight, ChevronUp } from "lucide-react";
import type { Page } from "../types";
import type { ModuleViz, VizChart } from "../lib/moduleViz";

const PALETTE = ["#0075ff", "#21d4fd", "#7c5cff", "#2dd4a0", "#ffb454", "#ff6b8b"];
const STORE = "mft-dash-collapsed";
const readCollapsed = (): Record<string, boolean> => { try { return JSON.parse(window.localStorage.getItem(STORE) ?? "{}") as Record<string, boolean>; } catch { return {}; } };
const compact = (value: number) => new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(value);

function Area({ chart, money }: { chart: Extract<VizChart, { kind: "area" }>; money: (value: number) => string }) {
  const id = useId();
  const max = Math.max(1, ...chart.points.map((point) => point.value));
  const n = chart.points.length;
  const x = (i: number) => 3 + (94 / Math.max(1, n - 1)) * i;
  const y = (v: number) => 10 + 78 - (v / max) * 78;
  const pts = chart.points.map((point, i) => [x(i), y(point.value)] as const);
  let line = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i += 1) { const [px, py] = pts[i - 1], [cx, cy] = pts[i], mx = (px + cx) / 2; line += ` C${mx} ${py} ${mx} ${cy} ${cx} ${cy}`; }
  const area = `${line} L${pts[n - 1][0]} 88 L${pts[0][0]} 88 Z`;
  const empty = chart.points.every((point) => point.value === 0);
  const fmt = (value: number) => chart.money ? money(value) : compact(value);
  return <div className="mvz-area" role="img" aria-label={chart.subtitle}>
    <div className="mvz-area-plot">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0075ff" stopOpacity=".55" /><stop offset="100%" stopColor="#0075ff" stopOpacity="0" /></linearGradient><linearGradient id={`${id}l`} x1="0" x2="1"><stop offset="0%" stopColor="#21d4fd" /><stop offset="100%" stopColor="#2d6bff" /></linearGradient></defs>
        {[10, 49, 88].map((gy) => <line key={gy} x1="0" x2="100" y1={gy} y2={gy} className="vz-grid" vectorEffect="non-scaling-stroke" />)}
        <path d={area} fill={`url(#${id}f)`} /><path d={line} className="vz-line" stroke={`url(#${id}l)`} vectorEffect="non-scaling-stroke" />
      </svg>
      {!empty && <span className="mvz-area-max">{fmt(max)}</span>}
      {pts.map(([cx, cy], i) => <i key={chart.points[i].label} className={`mvz-dot${i === n - 1 ? " is-last" : ""}`} style={{ left: `${cx}%`, top: `${cy}%` }} title={`${chart.points[i].label}: ${fmt(chart.points[i].value)}`} />)}
    </div>
    <div className="mvz-area-x">{chart.points.map((point) => <span key={point.label}>{point.label}</span>)}</div>
  </div>;
}

function HBars({ chart }: { chart: Extract<VizChart, { kind: "bars" }> }) {
  const max = Math.max(1, ...chart.items.map((item) => item.value));
  return <ul className="mvz-hbars">{chart.items.map((item, i) => <li key={item.label} title={`${item.label}: ${item.value}`}><span>{item.label}</span><i><b style={{ width: `${Math.max(3, (item.value / max) * 100)}%`, background: `linear-gradient(90deg,${PALETTE[i % PALETTE.length]},${PALETTE[(i + 1) % PALETTE.length]})` }} /></i><em>{compact(item.value)}</em></li>)}</ul>;
}

function Donut({ chart }: { chart: Extract<VizChart, { kind: "donut" }> }) {
  const total = chart.items.reduce((sum, item) => sum + item.value, 0) || 1;
  const radius = 34, circumference = 2 * Math.PI * radius;
  let offset = 0;
  return <div className="mvz-donut"><svg viewBox="0 0 100 100" role="img" aria-label={chart.subtitle}><circle cx="50" cy="50" r={radius} className="mvz-ring-bg" />
    {chart.items.map((item, i) => { const len = (item.value / total) * circumference; const el = <circle key={item.label} cx="50" cy="50" r={radius} fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth="12" strokeDasharray={`${len} ${circumference - len}`} strokeDashoffset={-offset} transform="rotate(-90 50 50)"><title>{`${item.label}: ${item.value}`}</title></circle>; offset += len; return el; })}
    <text x="50" y="54" textAnchor="middle" className="mvz-donut-total">{total}</text></svg>
    <ul>{chart.items.map((item, i) => <li key={item.label}><i style={{ background: PALETTE[i % PALETTE.length] }} />{item.label}<b>{item.value}</b></li>)}</ul></div>;
}

export function ModuleVizSection({ viz, money, onPage, recent, emptyHint }: { viz: ModuleViz; money: (value: number) => string; onPage: (page: Page) => void; recent: { title: string; detail: string }[]; emptyHint?: string }) {
  const [collapsed, setCollapsed] = useState(() => readCollapsed()[viz.id] === true);
  const [showRecent, setShowRecent] = useState(false);
  const toggle = () => setCollapsed((value) => { const next = !value; try { window.localStorage.setItem(STORE, JSON.stringify({ ...readCollapsed(), [viz.id]: next })); } catch { /* storage unavailable */ } return next; });
  return <section className={`mvz vz-card${collapsed ? " is-collapsed" : ""}`} aria-label={viz.title}>
    <header className="mvz-head">
      <button type="button" className="mvz-toggle" aria-expanded={!collapsed} onClick={toggle}>{collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}<h3 className="vz-title">{viz.title}</h3></button>
      <span className="mvz-headline"><b>{viz.headline.value}</b><small>{viz.headline.label}</small></span>
      <button type="button" className="text-link mvz-view" onClick={() => onPage(viz.page)}>View <ChevronRight size={12} /></button>
    </header>
    {!collapsed && <div className="mvz-body">
      <div className="mvz-side">
        <dl className="mvz-kpis">{viz.kpis.map((kpi) => <div key={kpi.label}><dt>{kpi.label}</dt><dd>{kpi.value}</dd></div>)}</dl>
        {recent.length > 0 && <button type="button" className="mvz-recent-toggle" onClick={() => setShowRecent((value) => !value)}>{showRecent ? <ChevronUp size={12} /> : <ChevronDown size={12} />}Recent records</button>}
      </div>
      <div className="mvz-chart">
        {viz.chart ? <><p className="vz-sub">{viz.chart.subtitle}</p>{viz.chart.kind === "area" ? <Area chart={viz.chart} money={money} /> : viz.chart.kind === "bars" ? <HBars chart={viz.chart} /> : <Donut chart={viz.chart} />}</> : <p className="vz-empty">{emptyHint ?? "No data to chart yet."}</p>}
      </div>
      {showRecent && <ul className="mvz-recent">{recent.slice(0, 5).map((entry, i) => <li key={`${entry.title}-${i}`}><b>{entry.title}</b>{entry.detail && <span>{entry.detail}</span>}</li>)}</ul>}
    </div>}
  </section>;
}
