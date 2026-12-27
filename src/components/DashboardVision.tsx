import { useId, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";

/** Visual building blocks for the dashboard: a hero card, gauge, segmented ring, area chart and bar chart. */

export type VisionHeroTone = "morning" | "day" | "evening";

export function VisionHero({ eyebrow, title, text, actionLabel, onAction, tone = "day" }: { eyebrow: string; title: string; text: string; actionLabel: string; onAction: () => void; tone?: VisionHeroTone }) {
  const id = useId();
  return <section className={`vz-card vz-hero vz-hero-${tone}`} aria-label={title}>
    <svg className="vz-hero-art" viewBox="0 0 420 240" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-sun`} cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#fff" stopOpacity=".95" /><stop offset="45%" stopColor="var(--hero-sun)" stopOpacity=".85" /><stop offset="100%" stopColor="var(--hero-sun)" stopOpacity="0" /></radialGradient>
        <linearGradient id={`${id}-w1`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--hero-wave-a)" stopOpacity=".75" /><stop offset="100%" stopColor="var(--hero-wave-a)" stopOpacity="0" /></linearGradient>
        <linearGradient id={`${id}-w2`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--hero-wave-b)" stopOpacity=".7" /><stop offset="100%" stopColor="var(--hero-wave-b)" stopOpacity="0" /></linearGradient>
      </defs>
      <circle cx="318" cy="78" r="74" fill={`url(#${id}-sun)`} />
      <circle cx="318" cy="78" r="26" className="vz-hero-disc" />
      <path d="M0 176 C60 150 110 196 180 170 S300 128 420 160 V240 H0Z" fill={`url(#${id}-w1)`} />
      <path d="M0 204 C70 184 130 226 210 200 S340 170 420 196 V240 H0Z" fill={`url(#${id}-w2)`} />
      <path d="M0 176 C60 150 110 196 180 170 S300 128 420 160" className="vz-hero-crest" />
      <g className="vz-hero-stars"><circle cx="232" cy="34" r="1.6" /><circle cx="262" cy="112" r="1.2" /><circle cx="380" cy="30" r="1.8" /><circle cx="400" cy="120" r="1.2" /><circle cx="196" cy="86" r="1.1" /><circle cx="360" cy="150" r="1.3" /></g>
    </svg>
    <div className="vz-hero-copy">
      <p className="vz-eyebrow">{eyebrow}</p>
      <h2>{title}</h2>
      <p>{text}</p>
      <button type="button" className="vz-hero-link" onClick={onAction}>{actionLabel}<ArrowRight size={13} /></button>
    </div>
  </section>;
}

function arcPath(cx: number, cy: number, r: number, from: number, to: number) {
  const point = (angle: number) => [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
  const [x1, y1] = point(from);
  const [x2, y2] = point(to);
  return `M${x1.toFixed(2)} ${y1.toFixed(2)} A${r} ${r} 0 ${to - from > Math.PI ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export function VisionGauge({ title, subtitle, percent, caption, footnote, icon }: { title: string; subtitle: string; percent: number; caption: string; footnote: string; icon: ReactNode }) {
  const gradientId = useId();
  const clamped = Math.max(0, Math.min(100, percent));
  const start = Math.PI * 0.85;
  const end = Math.PI * 2.15;
  const sweep = start + (end - start) * (clamped / 100);
  const over = percent > 100;
  return <section className="vz-card vz-gauge" aria-label={title}>
    <h3 className="vz-title">{title}</h3>
    <p className="vz-sub">{subtitle}</p>
    <div className="vz-gauge-dial">
      <svg viewBox="0 0 200 130" role="img" aria-label={`${Math.round(percent)} percent. ${caption}`}>
        <defs><linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor={over ? "#ffb547" : "#0075ff"} /><stop offset="100%" stopColor={over ? "#ff6a55" : "#21d4fd"} /></linearGradient></defs>
        <path d={arcPath(100, 100, 78, start, end)} className="vz-gauge-track" />
        {clamped > 0 && <path d={arcPath(100, 100, 78, start, sweep)} stroke={`url(#${gradientId})`} className="vz-gauge-fill" />}
      </svg>
      <span className="vz-gauge-badge" aria-hidden="true">{icon}</span>
    </div>
    <div className="vz-gauge-reading">
      <span>0%</span>
      <div><strong>{Math.round(percent)}%</strong><small>{caption}</small></div>
      <span>100%</span>
    </div>
    <p className="vz-foot">{footnote}</p>
  </section>;
}

export interface RingSegment { label: string; value: number; color: string }

export function VisionAttention({ title, tiles, segments, total, totalLabel, actionLabel, onAction }: { title: string; tiles: Array<{ label: string; value: string }>; segments: RingSegment[]; total: number; totalLabel: string; actionLabel: string; onAction: () => void }) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const sum = segments.reduce((value, segment) => value + segment.value, 0);
  let offset = 0;
  return <section className="vz-card vz-attention" aria-label={title}>
    <div className="vz-attention-head"><h3 className="vz-title">{title}</h3><button type="button" className="vz-chip" onClick={onAction}>{actionLabel}</button></div>
    <div className="vz-attention-body">
      <div className="vz-attention-tiles">{tiles.map((tile) => <div className="vz-tile" key={tile.label}><span>{tile.label}</span><strong>{tile.value}</strong></div>)}</div>
      <div className="vz-ring">
        <svg viewBox="0 0 140 140" role="img" aria-label={`${total} ${totalLabel}`}>
          <circle cx="70" cy="70" r={radius} className="vz-ring-track" />
          {sum > 0 && segments.filter((segment) => segment.value > 0).map((segment) => {
            const length = (segment.value / sum) * circumference;
            const gap = segments.filter((item) => item.value > 0).length > 1 ? 4 : 0;
            const node = <circle key={segment.label} cx="70" cy="70" r={radius} className="vz-ring-seg" stroke={segment.color} strokeDasharray={`${Math.max(length - gap, 1)} ${circumference}`} strokeDashoffset={-offset} />;
            offset += length;
            return node;
          })}
        </svg>
        <div className="vz-ring-center"><small>Due soon</small><strong>{total}</strong><small>{totalLabel}</small></div>
      </div>
    </div>
    <ul className="vz-legend">{segments.map((segment) => <li key={segment.label}><i style={{ background: segment.color }} />{segment.label}<b>{segment.value}</b></li>)}</ul>
  </section>;
}

function smoothPath(points: Array<[number, number]>) {
  if (points.length < 2) return "";
  let path = `M${points[0][0]} ${points[0][1]}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[index - 1] ?? points[index];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[index + 2] ?? p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    path += ` C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2[0]} ${p2[1]}`;
  }
  return path;
}

function niceMax(value: number) {
  if (value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((candidate) => normalized <= candidate) ?? 10;
  return step * magnitude;
}

export function VisionAreaChart({ title, subtitle, points, format, action }: { title: string; subtitle: string; points: Array<{ label: string; value: number }>; format: (value: number) => string; action?: ReactNode }) {
  const id = useId();
  const width = 640;
  const height = 250;
  const left = 8;
  const right = 12;
  const top = 14;
  const bottom = 28;
  const max = niceMax(Math.max(...points.map((point) => point.value), 0));
  const innerWidth = width - left - right;
  const innerHeight = height - top - bottom;
  const x = (index: number) => left + (points.length === 1 ? innerWidth / 2 : (innerWidth / (points.length - 1)) * index);
  const y = (value: number) => top + innerHeight - (value / max) * innerHeight;
  const coords = points.map((point, index) => [Number(x(index).toFixed(1)), Number(y(point.value).toFixed(1))] as [number, number]);
  const line = smoothPath(coords);
  const area = coords.length > 1 ? `${line} L${coords[coords.length - 1][0]} ${top + innerHeight} L${coords[0][0]} ${top + innerHeight} Z` : "";
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return <section className="vz-card vz-area" aria-label={title}>
    <div className="vz-card-head"><div><h3 className="vz-title">{title}</h3><p className="vz-sub">{subtitle}</p></div>{action}</div>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${title}: ${points.map((point) => `${point.label} ${format(point.value)}`).join(", ")}`}>
      <defs>
        <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0075ff" stopOpacity=".62" /><stop offset="100%" stopColor="#0075ff" stopOpacity="0" /></linearGradient>
        <linearGradient id={`${id}-line`} x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor="#21d4fd" /><stop offset="100%" stopColor="#2d6bff" /></linearGradient>
      </defs>
      {ticks.map((tick) => <g key={tick}><line x1={left} x2={width - right} y1={y(max * tick)} y2={y(max * tick)} className="vz-grid" /><text x={left + 2} y={y(max * tick) - 4} className="vz-axis">{tick === 0 ? "" : format(max * tick)}</text></g>)}
      {area && <path d={area} fill={`url(#${id}-fill)`} />}
      {line && <path d={line} className="vz-line" stroke={`url(#${id}-line)`} />}
      {coords.map(([cx, cy], index) => <g key={points[index].label}><circle cx={cx} cy={cy} r="4" className="vz-dot"><title>{`${points[index].label}: ${format(points[index].value)}`}</title></circle><text x={cx} y={height - 8} textAnchor={index === 0 ? "start" : index === coords.length - 1 ? "end" : "middle"} className="vz-axis vz-axis-x">{points[index].label}</text></g>)}
    </svg>
  </section>;
}

export function VisionBars({ title, subtitle, items, format, metrics, action }: { title: string; subtitle: string; items: Array<{ label: string; value: number }>; format: (value: number) => string; metrics: Array<{ label: string; value: string; icon: ReactNode; ratio: number }>; action?: ReactNode }) {
  const max = niceMax(Math.max(...items.map((item) => item.value), 0));
  const ticks = [1, 0.75, 0.5, 0.25, 0];
  return <section className="vz-card vz-bars" aria-label={title}>
    <div className="vz-card-head"><div><h3 className="vz-title">{title}</h3><p className="vz-sub">{subtitle}</p></div>{action}</div>
    <div className="vz-bars-panel">
      <div className="vz-bars-axis" aria-hidden="true">{ticks.map((tick) => <span key={tick}>{format(max * tick)}</span>)}</div>
      <div className="vz-bars-plot" role="list">{items.map((item) => <div className="vz-bar-col" role="listitem" key={item.label} title={`${item.label}: ${format(item.value)}`}>
        <div className="vz-bar-track"><i style={{ height: `${Math.max(2, (item.value / max) * 100)}%` }} /></div>
        <span>{item.label}</span>
      </div>)}</div>
    </div>
    <div className="vz-metrics">{metrics.map((metric) => <div className="vz-metric" key={metric.label}>
      <span className="vz-metric-label"><b aria-hidden="true">{metric.icon}</b>{metric.label}</span>
      <strong>{metric.value}</strong>
      <i style={{ ["--ratio" as string]: `${Math.round(Math.max(0, Math.min(1, metric.ratio)) * 100)}%` }} />
    </div>)}</div>
  </section>;
}
