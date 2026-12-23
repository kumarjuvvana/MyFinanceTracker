import type { CSSProperties, ReactNode } from "react";
import { Bell, Car, CircleDollarSign, FileCheck2, Fuel, Gauge, Receipt, Route, ShieldCheck, Target, Wrench } from "lucide-react";

interface NamedColumn {
  name: string;
}

export interface FleetCardField {
  label: string;
  value: string;
}

export interface FleetRecordCardModel {
  date: string;
  vehicle: string;
  amount: string;
  status: string;
  chips: FleetCardField[];
  tiles: FleetCardField[];
  more: FleetCardField[];
  technical: FleetCardField[];
}

const MAX_TILES = 6;
const EMPTY = "—";

const TABLE_STYLE: Record<string, { icon: ReactNode; accent: string }> = {
  odometer_logs: { icon: <Gauge size={18} />, accent: "#0f9d8f" },
  travel_logs: { icon: <Route size={18} />, accent: "#0284c7" },
  services: { icon: <Wrench size={18} />, accent: "#2563eb" },
  fuel_consumptions: { icon: <Fuel size={18} />, accent: "#ea580c" },
  expenses: { icon: <Receipt size={18} />, accent: "#d97706" },
  insurance_policies: { icon: <ShieldCheck size={18} />, accent: "#16a34a" },
  certificates: { icon: <FileCheck2 size={18} />, accent: "#7c3aed" },
  alerts: { icon: <Bell size={18} />, accent: "#dc2626" },
  monthly_targets: { icon: <Target size={18} />, accent: "#4f46e5" },
};
const DEFAULT_STYLE = { icon: <Car size={18} />, accent: "#0f9d8f" };

// Money columns in priority order, so a total cost wins over a per-litre price.
const AMOUNT_PATTERNS = [/(^|_)(total_)?(amount|cost)$/i, /(amount|cost)/i, /premium|fee|charge|spend|expense/i, /price/i];
const NOT_PRIMARY_DATE = /expir|due|end|valid|renew|next|until/i;

function present(value: string): boolean {
  return value.trim() !== "" && value !== EMPTY;
}

function formatMoney(value: string): string {
  const numeric = Number(value.replace(/[₹,\s]/g, ""));
  if (!value.trim() || Number.isNaN(numeric)) return value;
  return `₹${numeric.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(numeric) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

export function buildFleetRecordCard<C extends NamedColumn>(
  columns: C[],
  format: (column: C) => string,
  label: (name: string) => string,
  technicalColumns: C[] = [],
): FleetRecordCardModel {
  const values = new Map<string, string>(columns.map((column) => [column.name, format(column)]));
  const used = new Set<string>();
  const pick = (include: RegExp, exclude?: RegExp): C | undefined => {
    const found = columns.find((column) => !used.has(column.name) && include.test(column.name) &&
      !(exclude && exclude.test(column.name)) && present(values.get(column.name) ?? EMPTY));
    if (found) used.add(found.name);
    return found;
  };
  const valueOf = (column?: C) => (column ? values.get(column.name) ?? "" : "");

  const status = valueOf(pick(/(^|_)(status|state)$/i));
  const vehicle = valueOf(pick(/^vehicle(_id|_name)?$/i));
  const date = valueOf(pick(/(^|_)(date|month)$/i, NOT_PRIMARY_DATE) ?? pick(/date|month/i));
  let amountColumn: C | undefined;
  for (const pattern of AMOUNT_PATTERNS) {
    amountColumn = pick(pattern);
    if (amountColumn) break;
  }
  const amount = amountColumn ? formatMoney(valueOf(amountColumn)) : "";
  const chips: FleetCardField[] = [];
  for (let count = 0; count < 2; count += 1) {
    const chip = pick(/(^|_)(type|category|kind|method|mode)$/i);
    if (chip) chips.push({ label: label(chip.name), value: valueOf(chip) });
  }

  const rest = columns
    .filter((column) => !used.has(column.name) && present(values.get(column.name) ?? EMPTY))
    .map((column) => ({ label: label(column.name), value: values.get(column.name) ?? EMPTY }));
  const technical = technicalColumns
    .map((column) => ({ label: label(column.name), value: format(column) }))
    .filter((field) => present(field.value));

  return { date, vehicle, amount, status, chips, tiles: rest.slice(0, MAX_TILES), more: rest.slice(MAX_TILES), technical };
}

function statusTone(status: string): string {
  const value = status.toLocaleLowerCase();
  if (/(paid|active|complete|done|valid|resolved|renewed|achieved|ok|good|in service)/.test(value)) return "status-active";
  if (/(pending|due|upcoming|expiring|scheduled|open|partial|maintenance|warning|soon)/.test(value)) return "status-maintenance";
  if (/(overdue|expired|cancel|inactive|fail|lapsed|critical|retired|missed)/.test(value)) return "status-inactive";
  return "status-neutral";
}

function FieldList({ fields }: { fields: FleetCardField[] }) {
  return <dl className="fleet-record-tiles">{fields.map((field) => <div key={field.label}><dt>{field.label}</dt><dd title={field.value}>{field.value}</dd></div>)}</dl>;
}

export function FleetRecordCard({ table, title, model, actions }: { table: string; title: string; model: FleetRecordCardModel; actions: ReactNode }) {
  const style = TABLE_STYLE[table] ?? DEFAULT_STYLE;
  const subtitle = [model.date, model.vehicle].filter(Boolean).join(" · ");
  return <article className="fleet-record-card" data-table={table} style={{ "--fleet-accent": style.accent } as CSSProperties}>
    <div className="fleet-record-head">
      <span className="fleet-record-mark" aria-hidden="true">{style.icon}</span>
      <div className="fleet-record-title"><h3 title={title}>{title}</h3>{subtitle && <span>{subtitle}</span>}</div>
      {model.amount && <strong className="fleet-record-amount"><CircleDollarSign size={13} aria-hidden="true" />{model.amount}</strong>}
    </div>
    {(model.status || model.chips.length > 0) && <div className="fleet-record-chips">
      {model.status && <span className={`rider-fleet-status ${statusTone(model.status)}`}>{model.status}</span>}
      {model.chips.map((chip) => <span className="fleet-record-chip" key={chip.label} title={chip.label}>{chip.value}</span>)}
    </div>}
    {model.tiles.length > 0 && <FieldList fields={model.tiles} />}
    {model.more.length > 0 && <details className="fleet-record-more"><summary>{model.more.length} more {model.more.length === 1 ? "field" : "fields"}</summary><FieldList fields={model.more} /></details>}
    {model.technical.length > 0 && <details className="fleet-technical-details"><summary>Technical details</summary><div>{model.technical.map((field) => <p key={field.label}><span>{field.label}</span><strong>{field.value}</strong></p>)}</div></details>}
    <div className="fleet-record-footer">{actions}</div>
  </article>;
}
