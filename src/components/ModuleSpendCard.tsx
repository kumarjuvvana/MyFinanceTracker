import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, ChevronDown, ChevronRight, ExternalLink, Wallet } from "lucide-react";
import type { Page } from "../types";
import type { SpendRow } from "../lib/moduleSpend";

interface Props {
  title: string; subtitle: string; format: (value: number) => string; onPage: (page: Page) => void;
  lead: SpendRow; rows: SpendRow[]; initialVisible?: number;
}

/** Compact "money across modules" card: top rows visible, the rest and each row's detail expand on click. */
export function ModuleSpendCard({ title, subtitle, format, onPage, lead, rows, initialVisible = 4 }: Props) {
  const all = [lead, ...rows].sort((a, b) => b.month - a.month);
  const total = all.reduce((sum, entry) => sum + entry.month, 0);
  const priorTotal = all.reduce((sum, entry) => sum + entry.prior, 0);
  const max = Math.max(1, ...all.map((entry) => entry.month));
  const trend = (lead.series ?? []).map((_, index) => all.reduce((sum, entry) => sum + (entry.series?.[index] ?? 0), 0));
  const trendMax = Math.max(1, ...trend);
  const labels = Array.from({ length: trend.length }, (_, index) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - (trend.length - 1 - index)); return d.toLocaleDateString(undefined, { month: "short" }); });
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [showAll, setShowAll] = useState(false);
  const withData = all.filter((entry) => entry.month > 0 || entry.prior > 0);
  const shown = showAll ? all : withData.slice(0, initialVisible);
  const hidden = all.length - shown.length;
  const change = priorTotal > 0 ? ((total - priorTotal) / priorTotal) * 100 : null;
  return <section className="msc vz-card" aria-label={title}>
    <header className="msc-head">
      <span className="msc-icon"><Wallet size={16} /></span>
      <div><h3 className="vz-title">{title}</h3><p className="vz-sub">{subtitle}</p></div>
      <div className="msc-total"><b>{format(total)}</b>{change !== null && <em className={change > 0 ? "up" : "down"}>{change > 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}{Math.abs(change).toFixed(0)}% vs last month</em>}</div>
    </header>
    {trend.length > 1 && <div className="msc-trend" role="img" aria-label={`Total spending, last ${trend.length} months: ${trend.map((value, index) => `${labels[index]} ${format(value)}`).join(", ")}`}>{trend.map((value, index) => <div key={labels[index] + index} title={`${labels[index]}: ${format(value)}`}><i style={{ height: `${Math.max(4, (value / trendMax) * 100)}%` }} className={index === trend.length - 1 ? "is-now" : ""} /><span>{labels[index]}</span></div>)}</div>}
    <ul className="msc-list">
      {shown.map((entry) => {
        const expanded = open[entry.id] === true;
        const delta = entry.prior > 0 ? ((entry.month - entry.prior) / entry.prior) * 100 : null;
        return <li key={entry.id} className={expanded ? "is-open" : ""}>
          <button type="button" className="msc-row" aria-expanded={expanded} onClick={() => setOpen((current) => ({ ...current, [entry.id]: !expanded }))}>
            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <span className="msc-name">{entry.title}<small>{entry.count ? `${entry.count} ${entry.count === 1 ? "entry" : "entries"}` : "Nothing this month"}</small></span>
            <span className="msc-bar"><i style={{ width: `${Math.max(entry.month > 0 ? 4 : 0, (entry.month / max) * 100)}%` }} /></span>
            <span className="msc-amount">{format(entry.month)}{delta !== null && <small className={delta > 0 ? "up" : "down"}>{delta > 0 ? "▲" : "▼"} {Math.abs(delta).toFixed(0)}%</small>}</span>
          </button>
          {expanded && <div className="msc-detail">
            {entry.note && <p>{entry.note}</p>}
            {entry.details.length ? <ul>{entry.details.map((detail, index) => <li key={`${detail.label}-${index}`}><span>{detail.label}</span><em>{detail.date}</em><b>{format(detail.amount)}</b></li>)}</ul> : <p className="msc-none">No entries this month{entry.prior > 0 ? ` · last month ${format(entry.prior)}` : ""}.</p>}
            <button type="button" className="msc-open" onClick={() => onPage(entry.page)}>Open {entry.page}<ExternalLink size={12} /></button>
          </div>}
        </li>;
      })}
    </ul>
    {(hidden > 0 || showAll) && <button type="button" className="msc-more" onClick={() => setShowAll((value) => !value)}>{showAll ? "Show fewer" : `Show ${hidden} more module${hidden === 1 ? "" : "s"}`}</button>}
  </section>;
}
