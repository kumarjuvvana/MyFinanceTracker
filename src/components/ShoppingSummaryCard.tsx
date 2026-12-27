import { useState, type ReactNode } from "react";
import { ChevronRight, ShoppingBag, ShoppingCart } from "lucide-react";
import type { Page } from "../types";

export interface SummaryRow { id: string; title: string; meta: string; amount: string }
interface Props {
  title: string; status?: ReactNode; controls?: ReactNode;
  kpis: { label: string; value: string; note: string }[];
  payments: SummaryRow[]; items: SummaryRow[]; onPage: (page: Page) => void;
}

/** One compact shopping card: headline figures plus a tabbed list (paid payments / planned list). */
export function ShoppingSummaryCard({ title, status, controls, kpis, payments, items, onPage }: Props) {
  const [tab, setTab] = useState<"payments" | "list">("payments");
  const rows = tab === "payments" ? payments : items;
  return <section className="ssc vz-card" aria-label={title}>
    <header className="ssc-head">
      <span className="msc-icon"><ShoppingBag size={16} /></span>
      <div><h3 className="vz-title">{title}</h3><p className="vz-sub">Paid transactions and the pending list · shared MyFinanceTracker database</p></div>
      {controls}
    </header>
    {status}
    <dl className="ssc-kpis">{kpis.map((kpi) => <div key={kpi.label}><dt>{kpi.label}</dt><dd>{kpi.value}</dd><small>{kpi.note}</small></div>)}</dl>
    <div className="ssc-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={tab === "payments"} className={tab === "payments" ? "is-active" : ""} onClick={() => setTab("payments")}><ShoppingBag size={12} />Recent payments</button>
      <button type="button" role="tab" aria-selected={tab === "list"} className={tab === "list" ? "is-active" : ""} onClick={() => setTab("list")}><ShoppingCart size={12} />Shopping list</button>
      <button type="button" className="text-link ssc-open" onClick={() => onPage(tab === "payments" ? "Reports & Analytics" : "Shopping list")}>{tab === "payments" ? "Open reports" : "Open list"} <ChevronRight size={12} /></button>
    </div>
    {rows.length ? <ul className="ssc-rows">{rows.slice(0, 5).map((row) => <li key={row.id}><span><b>{row.title}</b><small>{row.meta}</small></span><em>{row.amount}</em></li>)}</ul> : <p className="vz-empty">{tab === "payments" ? "No paid transactions this period." : "No pending list items."}</p>}
  </section>;
}
