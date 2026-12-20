import { useState, type ReactNode } from "react";

export const inr = (value: number, symbol = "₹") => `${value < 0 ? "-" : ""}${symbol}${Math.round(Math.abs(value)).toLocaleString("en-IN")}`;

export function shortAmount(value: number, symbol = "₹"): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  const trim = (n: number) => n.toFixed(n >= 10 ? 0 : 1).replace(/\.0$/, "");
  if (abs >= 1e7) return `${sign}${symbol}${trim(abs / 1e7)}Cr`;
  if (abs >= 1e5) return `${sign}${symbol}${trim(abs / 1e5)}L`;
  if (abs >= 1e3) return `${sign}${symbol}${trim(abs / 1e3)}K`;
  return `${sign}${symbol}${Math.round(abs)}`;
}

export const PALETTE = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#9aa0a6"];

export interface ChartSeries { name: string; color: string; values: number[] }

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


interface TipRow { color: string; name: string; value: string }

function ChartFrame({ tip, children }: { tip: ReactNode | null; children: ReactNode }) {
  const [pos, setPos] = useState<{ x: number; y: number; flip: boolean; up: boolean }>({ x: 0, y: 0, flip: false, up: false });
  return <div className="an-chart-wrap"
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

function TipBody({ title, rows, footer }: { title: string; rows: TipRow[]; footer?: { text: string; tone: "up" | "down" | "flat" } }) {
  return <>
    <div className="an-tip-title">{title}</div>
    {rows.map((row) => <div className="an-tip-row" key={row.name}><i style={{ background: row.color }} /><span>{row.name}</span><strong>{row.value}</strong></div>)}
    {footer && <div className={`an-tip-foot is-${footer.tone}`}>{footer.text}</div>}
  </>;
}

function seriesTip(categories: string[], series: ChartSeries[], index: number, symbol: string) {
  const rows = series.map((entry) => ({ color: entry.color, name: entry.name, value: inr(entry.values[index] ?? 0, symbol) }));
  let footer: { text: string; tone: "up" | "down" | "flat" } | undefined;
  if (series.length === 2) {
    const base = series[0].values[index] ?? 0;
    const diff = (series[1].values[index] ?? 0) - base;
    const pct = base !== 0 ? ` (${diff >= 0 ? "+" : ""}${((diff / Math.abs(base)) * 100).toFixed(1)}%)` : "";
    footer = { text: `${series[1].name} vs ${series[0].name}: ${diff >= 0 ? "+" : "-"}${inr(Math.abs(diff), symbol)}${pct}`, tone: diff > 0 ? "up" : diff < 0 ? "down" : "flat" };
  } else if (index > 0 && series.length === 1) {
    const prev = series[0].values[index - 1] ?? 0;
    const diff = (series[0].values[index] ?? 0) - prev;
    footer = { text: `vs previous: ${diff >= 0 ? "+" : "-"}${inr(Math.abs(diff), symbol)}${prev !== 0 ? ` (${diff >= 0 ? "+" : ""}${((diff / Math.abs(prev)) * 100).toFixed(1)}%)` : ""}`, tone: diff > 0 ? "up" : diff < 0 ? "down" : "flat" };
  }
  return <TipBody title={categories[index]} rows={rows} footer={footer} />;
}

const W = 760;
const trunc = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);

function labelEvery(count: number, plotWidth: number, longest: number): number {
  return Math.max(1, Math.ceil((longest * 6.4 + 10) / (plotWidth / Math.max(count, 1))));
}

export function ColumnChart({ categories, series, showValues, label, tooltip, height = 340, symbol = "₹" }: {
  categories: string[]; series: ChartSeries[]; showValues: boolean; label: string; tooltip: (index: number) => string; height?: number; symbol?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const all = series.flatMap((entry) => entry.values);
  const scale = niceRange(Math.min(...all, 0), Math.max(...all, 0));
  const m = { top: 20, right: 16, bottom: 34, left: 64 };
  const pw = W - m.left - m.right;
  const ph = height - m.top - m.bottom;
  const y = (value: number) => m.top + ph - ((value - scale.min) / (scale.max - scale.min)) * ph;
  const band = pw / categories.length;
  const group = Math.min(band * 0.72, 40 * series.length + 12);
  const barWidth = Math.max(4, group / series.length - 3);
  const every = labelEvery(categories.length, pw, Math.max(...categories.map((c) => c.length), 1));
  return <ChartFrame tip={hover !== null ? seriesTip(categories, series, hover, symbol) : null}><svg className="bank-an-chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label}>
    {scale.ticks.map((tick) => <g key={tick}><line className="bank-an-grid" x1={m.left} x2={W - m.right} y1={y(tick)} y2={y(tick)} /><text className="bank-an-tick" x={m.left - 8} y={y(tick) + 4} textAnchor="end">{shortAmount(tick, symbol)}</text></g>)}
    {categories.map((category, index) => {
      const center = m.left + band * index + band / 2;
      const start = center - group / 2;
      return <g key={`${category}-${index}`} tabIndex={0} role="group" aria-label={tooltip(index).replace(/\n/g, ", ")} onMouseEnter={() => setHover(index)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(index)} onBlur={() => setHover(null)}>
        <rect className={`bank-an-hit${hover === index ? " is-active" : ""}`} x={m.left + band * index} y={m.top} width={band} height={ph} />
        {series.map((entry, si) => {
          const value = entry.values[index] ?? 0;
          const top = Math.min(y(value), y(0));
          const barHeight = Math.max(value !== 0 ? 1 : 0, Math.abs(y(value) - y(0)));
          const x = start + si * (barWidth + 3);
          return <g key={entry.name}>
            <rect x={x} y={top} width={barWidth} height={barHeight} rx={Math.min(5, barWidth / 2)} fill={entry.color} />
            {showValues && barWidth >= 14 && <text className="bank-an-value" x={x + barWidth / 2} y={value >= 0 ? top - 5 : top + barHeight + 12} textAnchor="middle">{shortAmount(value, symbol)}</text>}
          </g>;
        })}
        {index % every === 0 && <text className="bank-an-tick" x={center} y={height - 12} textAnchor="middle">{trunc(category, 12)}</text>}
      </g>;
    })}
    <line className="bank-an-axis" x1={m.left} x2={W - m.right} y1={y(0)} y2={y(0)} />
  </svg></ChartFrame>;
}

export function LineChart({ categories, series, label, tooltip, symbol = "₹" }: { categories: string[]; series: ChartSeries[]; label: string; tooltip: (index: number) => string; symbol?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const height = 340;
  const all = series.flatMap((entry) => entry.values);
  const scale = niceRange(Math.min(...all, 0), Math.max(...all, 0));
  const m = { top: 20, right: 20, bottom: 34, left: 64 };
  const pw = W - m.left - m.right;
  const ph = height - m.top - m.bottom;
  const y = (value: number) => m.top + ph - ((value - scale.min) / (scale.max - scale.min)) * ph;
  const x = (index: number) => m.left + (categories.length === 1 ? pw / 2 : (pw * index) / (categories.length - 1));
  const every = labelEvery(categories.length, pw, Math.max(...categories.map((c) => c.length), 1));
  const step = pw / Math.max(categories.length - 1, 1);
  return <ChartFrame tip={hover !== null ? seriesTip(categories, series, hover, symbol) : null}><svg className="bank-an-chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label}>
    {scale.ticks.map((tick) => <g key={tick}><line className="bank-an-grid" x1={m.left} x2={W - m.right} y1={y(tick)} y2={y(tick)} /><text className="bank-an-tick" x={m.left - 8} y={y(tick) + 4} textAnchor="end">{shortAmount(tick, symbol)}</text></g>)}
    {series.map((entry) => <g key={entry.name}>
      <path d={entry.values.map((value, index) => `${index ? "L" : "M"}${x(index)} ${y(value)}`).join("")} fill="none" stroke={entry.color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      {categories.length <= 36 && entry.values.map((value, index) => <circle key={index} cx={x(index)} cy={y(value)} r={hover === index ? 5 : 3} fill={entry.color} />)}
    </g>)}
    {categories.map((category, index) => <g key={`${category}-${index}`} tabIndex={0} role="group" aria-label={tooltip(index).replace(/\n/g, ", ")} onMouseEnter={() => setHover(index)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(index)} onBlur={() => setHover(null)}>
      <rect className={`bank-an-hit${hover === index ? " is-active" : ""}`} x={x(index) - step / 2} y={m.top} width={Math.max(step, 6)} height={ph} />
      {index % every === 0 && <text className="bank-an-tick" x={x(index)} y={height - 12} textAnchor="middle">{category}</text>}
    </g>)}
    <line className="bank-an-axis" x1={m.left} x2={W - m.right} y1={y(0)} y2={y(0)} />
  </svg></ChartFrame>;
}

export function HBarChart({ items, color, label, total, symbol = "₹" }: { items: { label: string; value: number }[]; color: string; label: string; total: number; symbol?: string }) {
  const rowHeight = 30;
  const left = 210;
  const right = 120;
  const height = items.length * rowHeight + 16;
  const max = Math.max(...items.map((item) => item.value), 1);
  const [hover, setHover] = useState<number | null>(null);
  const hovered = hover !== null ? items[hover] : null;
  const share = hovered && total > 0 ? (hovered.value / total) * 100 : 0;
  return <ChartFrame tip={hovered ? <><TipBody title={hovered.label} rows={[{ color, name: "Value", value: inr(hovered.value, symbol) }, { color, name: "Share of total", value: `${share.toFixed(1)}%` }, ...(hover !== null && hover > 0 ? [{ color: "#9aa0a6", name: "vs previous row", value: `${((hovered.value / Math.max(items[hover - 1].value, 1)) * 100).toFixed(0)}%` }] : [])]} /><div className="an-tip-meter"><i style={{ width: `${Math.min(100, (hovered.value / max) * 100)}%`, background: color }} /></div></> : null}><svg className="bank-an-chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label}>
    {items.map((item, index) => {
      const yPos = 8 + index * rowHeight;
      const width = Math.max(2, ((W - left - right) * item.value) / max);
      return <g key={`${item.label}-${index}`} onMouseEnter={() => setHover(index)} onMouseLeave={() => setHover(null)}>
        <rect x={0} y={yPos} width={W} height={rowHeight} fill={hover === index ? "currentColor" : "transparent"} opacity={hover === index ? 0.07 : 1} />
        <text className="bank-an-tick" x={left - 10} y={yPos + 16} textAnchor="end">{trunc(item.label, 30)}</text>
        <rect x={left} y={yPos + 3} width={width} height={rowHeight - 10} rx={5} fill={color} />
        <text className="bank-an-value" x={left + width + 6} y={yPos + 17}>{shortAmount(item.value, symbol)}</text>
      </g>;
    })}
  </svg></ChartFrame>;
}

export function StackedAreaChart({ categories, series, label, tooltip }: { categories: string[]; series: ChartSeries[]; label: string; tooltip: (index: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const height = 340;
  const totals = categories.map((_, index) => series.reduce((sum, entry) => sum + Math.max(entry.values[index] ?? 0, 0), 0));
  const scale = niceRange(0, Math.max(...totals, 0));
  const m = { top: 20, right: 20, bottom: 34, left: 64 };
  const pw = W - m.left - m.right;
  const ph = height - m.top - m.bottom;
  const y = (value: number) => m.top + ph - (value / scale.max) * ph;
  const x = (index: number) => m.left + (pw * index) / Math.max(categories.length - 1, 1);
  const base = categories.map(() => 0);
  const layers = series.map((entry) => {
    const lower = [...base];
    entry.values.forEach((value, index) => { base[index] += Math.max(value, 0); });
    const upper = [...base];
    const top = upper.map((value, index) => `${index ? "L" : "M"}${x(index)} ${y(value)}`).join("");
    const bottom = lower.map((_, index) => `L${x(categories.length - 1 - index)} ${y(lower[categories.length - 1 - index])}`).join("");
    return { entry, d: `${top}${bottom}Z` };
  });
  const every = labelEvery(categories.length, pw, Math.max(...categories.map((c) => c.length), 1));
  const step = pw / Math.max(categories.length - 1, 1);
  return <svg className="bank-an-chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label}>
    {scale.ticks.map((tick) => <g key={tick}><line className="bank-an-grid" x1={m.left} x2={W - m.right} y1={y(tick)} y2={y(tick)} /><text className="bank-an-tick" x={m.left - 8} y={y(tick) + 4} textAnchor="end">{shortAmount(tick)}</text></g>)}
    {layers.map(({ entry, d }) => <path key={entry.name} d={d} fill={entry.color} fillOpacity={0.82} stroke={entry.color} strokeWidth={1}><title>{entry.name}</title></path>)}
    {categories.map((category, index) => <g key={`${category}-${index}`} tabIndex={0} role="group" aria-label={tooltip(index).replace(/\n/g, ", ")} onMouseEnter={() => setHover(index)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(index)} onBlur={() => setHover(null)}>
      <rect className={`bank-an-hit${hover === index ? " is-active" : ""}`} x={x(index) - step / 2} y={m.top} width={Math.max(step, 6)} height={ph} />
      {index % every === 0 && <text className="bank-an-tick" x={x(index)} y={height - 12} textAnchor="middle">{category}</text>}
    </g>)}
    <line className="bank-an-axis" x1={m.left} x2={W - m.right} y1={y(0)} y2={y(0)} />
  </svg>;
}

export function Heatmap({ rowLabels, colLabels, values, label }: { rowLabels: string[]; colLabels: string[]; values: number[][]; label: string }) {
  const left = 130;
  const top = 30;
  const cellHeight = 30;
  const cellWidth = (W - left - 10) / colLabels.length;
  const height = top + rowLabels.length * cellHeight + 10;
  const max = Math.max(...values.flat(), 1);
  return <svg className="bank-an-chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label}>
    {colLabels.map((column, ci) => <text key={column} className="bank-an-tick" x={left + cellWidth * ci + cellWidth / 2} y={top - 10} textAnchor="middle">{column}</text>)}
    {rowLabels.map((row, ri) => <g key={`${row}-${ri}`}>
      <text className="bank-an-tick" x={left - 10} y={top + ri * cellHeight + 19} textAnchor="end">{trunc(row, 20)}</text>
      {colLabels.map((column, ci) => {
        const value = values[ri]?.[ci] ?? 0;
        const strength = value > 0 ? 0.1 + 0.85 * (value / max) : 0;
        return <g key={column}>
          <title>{`${row} · ${column}: ${inr(value)}`}</title>
          <rect x={left + cellWidth * ci + 1} y={top + ri * cellHeight + 1} width={cellWidth - 2} height={cellHeight - 2} rx={4} className="bank-an-cell" />
          {value > 0 && <rect x={left + cellWidth * ci + 1} y={top + ri * cellHeight + 1} width={cellWidth - 2} height={cellHeight - 2} rx={4} className="bank-an-cell-fill" fillOpacity={strength} />}
          {value > 0 && cellWidth > 46 && <text className={`bank-an-cell-text${strength > 0.55 ? " is-light" : ""}`} x={left + cellWidth * ci + cellWidth / 2} y={top + ri * cellHeight + 19} textAnchor="middle">{shortAmount(value)}</text>}
        </g>;
      })}
    </g>)}
  </svg>;
}
