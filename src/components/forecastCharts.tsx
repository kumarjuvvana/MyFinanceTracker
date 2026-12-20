import { useState, type ReactNode } from "react";
import { periodShortLabel, type ChangeBucket, type TimelineStep } from "../lib/forecastReport";
import { shortAmount } from "./bankAnalyticsCharts";
import "./forecastCharts.css";

const W = 760;
const UP = "#16a34a";
const DOWN = "#dc3c3d";
const FLAT = "#9aa0a6";

export const FORECAST_COLORS = { up: UP, down: DOWN, flat: FLAT };

export function formatPercent(value: number, digits = 1): string {
  const rounded = Number(value.toFixed(digits));
  return `${rounded > 0 ? "+" : ""}${rounded.toFixed(digits)}%`;
}

function niceRange(min: number, max: number, ticks = 5) {
  const lo = Math.min(0, min);
  const hi = Math.max(0, max);
  if (hi === lo) return { min: 0, max: 1, ticks: [0, 1] };
  const raw = (hi - lo) / ticks;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const ratio = raw / magnitude;
  const step = (ratio <= 1 ? 1 : ratio <= 2 ? 2 : ratio <= 2.5 ? 2.5 : ratio <= 5 ? 5 : 10) * magnitude;
  const start = Math.floor(lo / step) * step;
  const end = Math.ceil(hi / step) * step;
  const values: number[] = [];
  for (let value = start; value <= end + step / 2; value += step) values.push(Math.abs(value) < step * 1e-9 ? 0 : value);
  return { min: start, max: end, ticks: values };
}

const trunc = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);
const tickText = (value: number) => `${Number(value.toFixed(2))}%`;

function Frame({ tip, children }: { tip: ReactNode | null; children: ReactNode }) {
  const [pos, setPos] = useState({ x: 0, y: 0, flip: false, up: false });
  return <div className="an-chart-wrap bank-an"
    onMouseMove={(event) => {
      const rect = event.currentTarget.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      setPos({ x, y, flip: x > rect.width * 0.6, up: y > rect.height * 0.65 });
    }}>
    {children}
    {tip && <div className="an-tip" role="tooltip" style={{ left: pos.x + (pos.flip ? -14 : 14), top: pos.y + (pos.up ? -10 : 14), transform: `translate(${pos.flip ? "-100%" : "0"}, ${pos.up ? "-100%" : "0"})` }}>{tip}</div>}
  </div>;
}

export interface PercentSeries { name: string; color: string; values: number[] }

/** Lines of percent change over time; zero is drawn as the baseline. */
export function PercentLineChart({ categories, series, label, height = 300 }: {
  categories: string[]; series: PercentSeries[]; label: string; height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const all = series.flatMap((entry) => entry.values);
  const scale = niceRange(Math.min(...all, 0), Math.max(...all, 0));
  const m = { top: 18, right: 20, bottom: 32, left: 56 };
  const pw = W - m.left - m.right;
  const ph = height - m.top - m.bottom;
  const y = (value: number) => m.top + ph - ((value - scale.min) / (scale.max - scale.min)) * ph;
  const x = (index: number) => m.left + (categories.length === 1 ? pw / 2 : (pw * index) / (categories.length - 1));
  const every = Math.max(1, Math.ceil(60 / (pw / Math.max(categories.length, 1))));
  const step = pw / Math.max(categories.length - 1, 1);
  const latest = categories.length - 1;
  const tip = hover === null ? null : <>
    <div className="an-tip-title">{categories[hover]}</div>
    {series.map((entry) => <div className="an-tip-row" key={entry.name}><i style={{ background: entry.color }} /><span>{entry.name}</span><strong>{formatPercent(entry.values[hover] ?? 0, 2)}</strong></div>)}
  </>;
  return <div className="bank-an">
    <div className="fc-legend">{series.map((entry) => <span key={entry.name}><i style={{ background: entry.color }} />{entry.name}<strong>{formatPercent(entry.values[latest] ?? 0, 2)}</strong></span>)}</div>
    <Frame tip={tip}><svg className="bank-an-chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label}>
      {scale.ticks.map((tick) => <g key={tick}><line className="bank-an-grid" x1={m.left} x2={W - m.right} y1={y(tick)} y2={y(tick)} /><text className="bank-an-tick" x={m.left - 8} y={y(tick) + 4} textAnchor="end">{tickText(tick)}</text></g>)}
      {series.map((entry) => <g key={entry.name}>
        <path d={`${entry.values.map((value, index) => `${index ? "L" : "M"}${x(index)} ${y(value)}`).join("")}L${x(entry.values.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z`} fill={entry.color} fillOpacity={0.07} />
        <path d={entry.values.map((value, index) => `${index ? "L" : "M"}${x(index)} ${y(value)}`).join("")} fill="none" stroke={entry.color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        {hover !== null && <circle cx={x(hover)} cy={y(entry.values[hover] ?? 0)} r={5} fill={entry.color} />}
      </g>)}
      <line className="bank-an-axis" x1={m.left} x2={W - m.right} y1={y(0)} y2={y(0)} />
      {categories.map((category, index) => <g key={`${category}-${index}`} tabIndex={0} role="group" aria-label={`${category}: ${series.map((entry) => `${entry.name} ${formatPercent(entry.values[index] ?? 0, 2)}`).join(", ")}`} onMouseEnter={() => setHover(index)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(index)} onBlur={() => setHover(null)}>
        <rect className={`bank-an-hit${hover === index ? " is-active" : ""}`} x={x(index) - step / 2} y={m.top} width={Math.max(step, 6)} height={ph} />
        {index % every === 0 && <text className="bank-an-tick" x={x(index)} y={height - 10} textAnchor="middle">{category}</text>}
      </g>)}
    </svg></Frame>
  </div>;
}

export interface DivergingItem { label: string; value: number; detail?: string; sublabel?: string }

/** Horizontal bars growing left (negative, red) or right (positive, green) from zero. */
export function DivergingBarChart({ items, label, formatValue = (value: number) => formatPercent(value), formatTick = tickText, valueLabel = "Change" }: {
  items: DivergingItem[]; label: string; formatValue?: (value: number) => string; formatTick?: (value: number) => string; valueLabel?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const rowHeight = 28;
  const left = 176;
  const plotLeft = left + 54;
  const plotRight = W - 64;
  const axisHeight = 26;
  const height = items.length * rowHeight + axisHeight + 8;
  const scale = niceRange(Math.min(...items.map((item) => item.value), 0), Math.max(...items.map((item) => item.value), 0), 4);
  const x = (value: number) => plotLeft + ((value - scale.min) / (scale.max - scale.min)) * (plotRight - plotLeft);
  const zero = x(0);
  const hovered = hover === null ? null : items[hover];
  const tip = hovered ? <>
    <div className="an-tip-title">{hovered.label}</div>
    <div className="an-tip-row"><i style={{ background: hovered.value >= 0 ? UP : DOWN }} /><span>{valueLabel}</span><strong>{formatValue(hovered.value)}</strong></div>
    {hovered.sublabel && <div className="an-tip-row"><i style={{ background: FLAT }} /><span>Type</span><strong>{hovered.sublabel}</strong></div>}
    {hovered.detail && <div className="an-tip-foot is-flat">{hovered.detail}</div>}
  </> : null;
  return <Frame tip={tip}><svg className="bank-an-chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label}>
    {scale.ticks.map((tick) => <g key={tick}>
      <line className="bank-an-grid" x1={x(tick)} x2={x(tick)} y1={4} y2={height - axisHeight} />
      <text className="bank-an-tick" x={x(tick)} y={height - 8} textAnchor="middle">{formatTick(tick)}</text>
    </g>)}
    {items.map((item, index) => {
      const yPos = 6 + index * rowHeight;
      const end = x(item.value);
      const color = item.value >= 0 ? UP : DOWN;
      return <g key={`${item.label}-${index}`} onMouseEnter={() => setHover(index)} onMouseLeave={() => setHover(null)}>
        <rect x={0} y={yPos} width={W} height={rowHeight} fill={hover === index ? "currentColor" : "transparent"} opacity={hover === index ? 0.07 : 1} />
        <text className="bank-an-tick" x={left} y={yPos + 18} textAnchor="end">{trunc(item.label, 24)}</text>
        <rect x={Math.min(zero, end)} y={yPos + 4} width={Math.max(2, Math.abs(end - zero))} height={rowHeight - 9} rx={4} fill={color} />
        <text className="bank-an-value" x={item.value >= 0 ? end + 6 : end - 6} y={yPos + 18} textAnchor={item.value >= 0 ? "start" : "end"}>{formatValue(item.value)}</text>
      </g>;
    })}
    <line className="bank-an-axis" x1={zero} x2={zero} y1={4} y2={height - axisHeight} />
  </svg></Frame>;
}

/** Counts per percent-change band, coloured by direction. */
export function HistogramChart({ buckets, label, unit = "instruments", height = 260 }: { buckets: ChangeBucket[]; label: string; unit?: string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...buckets.map((bucket) => bucket.count), 1);
  const step = Math.max(1, Math.ceil(max / 4));
  const scale = { max: step * 4, ticks: [0, 1, 2, 3, 4].map((n) => n * step) };
  const m = { top: 22, right: 16, bottom: 34, left: 40 };
  const pw = W - m.left - m.right;
  const ph = height - m.top - m.bottom;
  const y = (value: number) => m.top + ph - (value / scale.max) * ph;
  const band = pw / buckets.length;
  const colorOf = (tone: ChangeBucket["tone"]) => (tone === "up" ? UP : tone === "down" ? DOWN : FLAT);
  const hovered = hover === null ? null : buckets[hover];
  const tip = hovered ? <>
    <div className="an-tip-title">{hovered.label}</div>
    <div className="an-tip-row"><i style={{ background: colorOf(hovered.tone) }} /><span>{unit}</span><strong>{hovered.count}</strong></div>
  </> : null;
  return <Frame tip={tip}><svg className="bank-an-chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label}>
    {scale.ticks.map((tick) => <g key={tick}><line className="bank-an-grid" x1={m.left} x2={W - m.right} y1={y(tick)} y2={y(tick)} /><text className="bank-an-tick" x={m.left - 8} y={y(tick) + 4} textAnchor="end">{Math.round(tick)}</text></g>)}
    {buckets.map((bucket, index) => {
      const barWidth = Math.min(band * 0.7, 52);
      const cx = m.left + band * index + band / 2;
      const top = y(bucket.count);
      return <g key={bucket.label} tabIndex={0} role="group" aria-label={`${bucket.label}: ${bucket.count} ${unit}`} onMouseEnter={() => setHover(index)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(index)} onBlur={() => setHover(null)}>
        <rect className={`bank-an-hit${hover === index ? " is-active" : ""}`} x={m.left + band * index} y={m.top} width={band} height={ph} />
        <rect x={cx - barWidth / 2} y={top} width={barWidth} height={Math.max(bucket.count > 0 ? 2 : 0, y(0) - top)} rx={5} fill={colorOf(bucket.tone)} />
        {bucket.count > 0 && <text className="bank-an-value" x={cx} y={top - 5} textAnchor="middle">{bucket.count}</text>}
        <text className="bank-an-tick" x={cx} y={height - 12} textAnchor="middle">{bucket.label.replace("Below ", "< ").replace("Above ", "> ")}</text>
      </g>;
    })}
    <line className="bank-an-axis" x1={m.left} x2={W - m.right} y1={y(0)} y2={y(0)} />
  </svg></Frame>;
}

const STEP_ICON: Record<TimelineStep["state"], string> = { recorded: "✓", current: "●", upcoming: "○", unlock: "★" };

/** Months from now to the first month a projection can appear. */
export function ReadinessTimeline({ steps, label, recordedCaption, upcomingCaption }: {
  steps: TimelineStep[]; label: string; recordedCaption: string; upcomingCaption: string;
}) {
  const captions: Record<TimelineStep["state"], string> = {
    recorded: recordedCaption,
    current: "In progress",
    upcoming: upcomingCaption,
    unlock: "First projection",
  };
  return <ol className="fc-timeline" aria-label={label}>
    {steps.map((step) => <li key={step.period} className={`fc-step is-${step.state}`}>
      <span className="fc-step-dot" aria-hidden="true">{STEP_ICON[step.state]}</span>
      <strong>{periodShortLabel(step.period)}</strong>
      <small>{captions[step.state]}</small>
    </li>)}
  </ol>;
}

/** A few filled segments out of a total, e.g. completed months out of the three needed. */
export function SegmentMeter({ value, max, tone = "green", label }: { value: number; max: number; tone?: "green" | "amber" | "neutral"; label: string }) {
  const filled = Math.max(0, Math.min(max, value));
  return <span className={`fc-meter is-${tone}`} role="img" aria-label={label}>
    {Array.from({ length: max }, (_, index) => <i key={index} className={index < filled ? "is-on" : ""} />)}
    <small>{filled} of {max}</small>
  </span>;
}

export function ProgressMeter({ value, max, label, caption }: { value: number; max: number; label: string; caption: string }) {
  const share = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return <div className="fc-progress" role="img" aria-label={`${label}: ${Math.round(share * 100)}%`}>
    <div className="fc-progress-track"><i style={{ width: `${share * 100}%` }} /></div>
    <div className="fc-progress-caption"><span>{caption}</span><strong>{Math.round(share * 100)}%</strong></div>
  </div>;
}

/** Month-to-date spend, the straight-line month-end pace, and the budget as a marker. */
export function PaceBar({ spent, projected, budget, symbol }: { spent: number; projected: number; budget?: number; symbol: string }) {
  const top = Math.max(spent, projected, budget ?? 0, 1) * 1.1;
  const pct = (value: number) => `${Math.min(100, Math.max(0, (value / top) * 100))}%`;
  const over = budget !== undefined && projected > budget;
  return <div className="fc-pace">
    <div className="fc-pace-track" role="img" aria-label={`Spent ${shortAmount(spent, symbol)}, projected ${shortAmount(projected, symbol)}${budget !== undefined ? `, budget ${shortAmount(budget, symbol)}` : ""}`}>
      <i className={`fc-pace-projected${over ? " is-over" : ""}`} style={{ width: pct(projected) }} />
      <i className="fc-pace-spent" style={{ width: pct(spent) }} />
      {budget !== undefined && <b className="fc-pace-budget" style={{ left: pct(budget) }}><span>Budget</span></b>}
    </div>
    <div className="fc-legend">
      <span><i style={{ background: "var(--an-credit)" }} />Spent so far<strong>{shortAmount(spent, symbol)}</strong></span>
      <span><i style={{ background: over ? DOWN : "#f2a600" }} />Month-end pace<strong>{shortAmount(projected, symbol)}</strong></span>
      {budget !== undefined && <span><i style={{ background: "currentColor" }} />Budget<strong>{shortAmount(budget, symbol)}</strong></span>}
    </div>
  </div>;
}

export interface ProjectionPoint { label: string; value: number }

/** Recorded months as a solid line, the projection dashed, with the planning range shaded. */
export function TrendProjectionChart({ observed, projected, band, symbol, label, height = 280 }: {
  observed: ProjectionPoint[]; projected: ProjectionPoint[]; band: number; symbol: string; label: string; height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const categories = [...observed, ...projected].map((point) => point.label);
  const lowers = projected.map((point) => Math.max(0, point.value - band));
  const uppers = projected.map((point) => point.value + band);
  const scale = niceRange(0, Math.max(...observed.map((point) => point.value), ...uppers, 1));
  const m = { top: 18, right: 20, bottom: 32, left: 64 };
  const pw = W - m.left - m.right;
  const ph = height - m.top - m.bottom;
  const y = (value: number) => m.top + ph - ((value - scale.min) / (scale.max - scale.min)) * ph;
  const x = (index: number) => m.left + (categories.length === 1 ? pw / 2 : (pw * index) / (categories.length - 1));
  const step = pw / Math.max(categories.length - 1, 1);
  const offset = observed.length;
  const joined = [observed[observed.length - 1], ...projected].filter(Boolean);
  const tip = hover === null ? null : (() => {
    const isProjected = hover >= offset;
    const point = isProjected ? projected[hover - offset] : observed[hover];
    return <>
      <div className="an-tip-title">{categories[hover]}</div>
      <div className="an-tip-row"><i style={{ background: isProjected ? "#f2a600" : "var(--an-credit)" }} /><span>{isProjected ? "Scenario" : "Recorded"}</span><strong>{shortAmount(point.value, symbol)}</strong></div>
      {isProjected && <div className="an-tip-foot is-flat">Planning range {shortAmount(lowers[hover - offset], symbol)} to {shortAmount(uppers[hover - offset], symbol)}</div>}
    </>;
  })();
  return <div className="bank-an">
    <div className="fc-legend"><span><i style={{ background: "var(--an-credit)" }} />Recorded</span><span><i style={{ background: "#f2a600" }} />Scenario</span><span><i className="fc-swatch-band" />Planning range</span></div>
    <Frame tip={tip}><svg className="bank-an-chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label}>
      {scale.ticks.map((tick) => <g key={tick}><line className="bank-an-grid" x1={m.left} x2={W - m.right} y1={y(tick)} y2={y(tick)} /><text className="bank-an-tick" x={m.left - 8} y={y(tick) + 4} textAnchor="end">{shortAmount(tick, symbol)}</text></g>)}
      {projected.length > 0 && <path d={`${projected.map((_, index) => `${index ? "L" : "M"}${x(offset + index)} ${y(uppers[index])}`).join("")}${projected.map((_, index) => { const reverse = projected.length - 1 - index; return `L${x(offset + reverse)} ${y(lowers[reverse])}`; }).join("")}Z`} fill="#f2a600" fillOpacity={0.16} />}
      <path d={observed.map((point, index) => `${index ? "L" : "M"}${x(index)} ${y(point.value)}`).join("")} fill="none" stroke="var(--an-credit)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      {joined.length > 1 && <path d={joined.map((point, index) => `${index ? "L" : "M"}${x(offset - 1 + index)} ${y(point.value)}`).join("")} fill="none" stroke="#f2a600" strokeWidth={2.5} strokeDasharray="6 5" strokeLinecap="round" />}
      {[...observed, ...projected].map((point, index) => <circle key={index} cx={x(index)} cy={y(point.value)} r={hover === index ? 5 : 3.5} fill={index < offset ? "var(--an-credit)" : "#f2a600"} />)}
      <line className="bank-an-axis" x1={m.left} x2={W - m.right} y1={y(0)} y2={y(0)} />
      {categories.map((category, index) => <g key={`${category}-${index}`} tabIndex={0} role="group" aria-label={category} onMouseEnter={() => setHover(index)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(index)} onBlur={() => setHover(null)}>
        <rect className={`bank-an-hit${hover === index ? " is-active" : ""}`} x={x(index) - step / 2} y={m.top} width={Math.max(step, 6)} height={ph} />
        <text className="bank-an-tick" x={x(index)} y={height - 10} textAnchor="middle">{category}</text>
      </g>)}
    </svg></Frame>
  </div>;
}
