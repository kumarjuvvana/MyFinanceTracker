import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BarChart3, Database, Lock, LoaderCircle, RotateCcw, Save, Trash2 } from "lucide-react";
import { Badge, Button, Card, DateInput, EmptyState, Field, Input } from "./ui";
import { reportDateKey } from "../lib/reportAnalytics";
import { loadSavedProfileBankAnalytics, type BankScannerAnalytics } from "../lib/databaseApi";
import { ColumnChart, Heatmap, HBarChart, LineChart, PALETTE, StackedAreaChart, inr, shortAmount } from "./bankAnalyticsCharts";
import type { BankAccount } from "../types";
import { forgetMasterKeyOnDevice, readMasterKey, saveMasterKey } from "../lib/masterKey";

interface AnalyticsRow {
  accountId: string;
  account: string;
  bank: string;
  date: string;
  direction: "debit" | "credit";
  amount: number;
  description: string;
  count: number;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const CREDIT = "#257de0";
const SPEND = "#f47230";

function isoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const prettyKind = (text: string) => text.replace(/[_-]+/g, " ").trim().replace(/^./, (c) => c.toUpperCase());

function uniqueLabels(entries: { id: string; label: string }[]): Map<string, string> {
  const counts = new Map<string, number>();
  entries.forEach((entry) => counts.set(entry.label, (counts.get(entry.label) ?? 0) + 1));
  const seen = new Map<string, number>();
  return new Map(entries.map((entry) => {
    if ((counts.get(entry.label) ?? 0) < 2) return [entry.id, entry.label] as [string, string];
    const index = (seen.get(entry.label) ?? 0) + 1;
    seen.set(entry.label, index);
    return [entry.id, `${entry.label} #${index}`] as [string, string];
  }));
}

function channelOf(description: string): string {
  const text = description.toUpperCase();
  if (/^SELF|BIL\/INFT/.test(text)) return "Self / net-banking transfer";
  if (/CARD TRANSACTION ALERT/.test(text)) return "Card alert";
  if (/ALERT/.test(text)) return "Bank alert";
  if (/UPI/.test(text)) return "UPI";
  if (/ACH|NACH|ECS/.test(text)) return "ACH / NACH / ECS";
  if (/VISA|VPS|VSI/.test(text)) return "Debit card";
  if (/ATM|NFS/.test(text)) return "ATM / cash";
  if (/INT\.PD|INTEREST/.test(text)) return "Interest";
  if (/NEFT|IMPS|IFT|MBB|MOB|IBB|MMT|CLG/.test(text)) return "NEFT / IMPS / transfer";
  return description.trim() ? "Other" : "Unknown";
}

function payeeOf(description: string): string {
  const parts = description.split(/\s*[/|]\s*/);
  const first = parts[0] ?? "";
  if ((first === "UPI" || /TFR UPI$/.test(first)) && parts[3] && parts[3] !== "###") return parts[3].replace(/\s+/g, " ").trim().slice(0, 28);
  return (first || "Unknown").trim().slice(0, 30) || "Unknown";
}

function weekdayIndex(date: string): number {
  return (new Date(`${date}T00:00:00`).getDay() + 6) % 7;
}

const monthLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`;

const QUICK_RANGES: { id: string; label: string; range: () => [string, string] }[] = [
  { id: "mtd", label: "This month", range: () => { const now = new Date(); return [isoDate(new Date(now.getFullYear(), now.getMonth(), 1)), isoDate(now)]; } },
  { id: "3", label: "Last 3 months", range: () => { const now = new Date(); return [isoDate(new Date(now.getFullYear(), now.getMonth() - 3, now.getDate())), isoDate(now)]; } },
  { id: "6", label: "Last 6 months", range: () => { const now = new Date(); return [isoDate(new Date(now.getFullYear(), now.getMonth() - 6, now.getDate())), isoDate(now)]; } },
  { id: "12", label: "Last 12 months", range: () => { const now = new Date(); return [isoDate(new Date(now.getFullYear() - 1, now.getMonth(), now.getDate())), isoDate(now)]; } },
  { id: "ytd", label: "This year", range: () => { const now = new Date(); return [`${now.getFullYear()}-01-01`, isoDate(now)]; } },
  { id: "ly", label: "Last year", range: () => { const year = new Date().getFullYear() - 1; return [`${year}-01-01`, `${year}-12-31`]; } },
  { id: "all", label: "All time", range: () => ["", ""] },
];

/** Quick reports, in the same order as the Bank accounts dashboard. `tx` reports need individual transactions. */
const PRESETS: { id: string; label: string; ready: boolean; tx?: boolean }[] = [
  { id: "credits-vs-spending-year", label: "Credits vs spending by year", ready: true },
  { id: "monthly-trend", label: "Monthly trend, last 24 months", ready: true },
  { id: "spending-share-bank", label: "Spending share by bank", ready: true },
  { id: "net-savings-year", label: "Net savings by year", ready: true },
  { id: "spending-by-account", label: "Spending by account", ready: true },
  { id: "spending-bank-time", label: "Spending by bank over time", ready: true },
  { id: "seasonality", label: "Spending seasonality", ready: true },
  { id: "top-payees", label: "Top 10 payees", ready: true, tx: true },
  { id: "weekday", label: "Spending by weekday", ready: true, tx: true },
  { id: "channel-mix", label: "Payment channel mix", ready: true, tx: true },
  { id: "weekday-bank-heatmap", label: "Weekday by bank heatmap", ready: true, tx: true },
];

interface ShareSlice { name: string; value: number; color: string }

function ShareDonut({ slices, total, label }: { slices: ShareSlice[]; total: number; label: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const size = 260;
  const center = size / 2;
  const outer = 118;
  const inner = 72;
  let angle = -Math.PI / 2;
  const point = (radius: number, theta: number) => `${center + radius * Math.cos(theta)} ${center + radius * Math.sin(theta)}`;
  const paths = slices.map((slice) => {
    const sweep = Math.min((slice.value / total) * Math.PI * 2, Math.PI * 2 - 0.0001);
    const start = angle;
    const end = angle + sweep;
    angle = end;
    const large = sweep > Math.PI ? 1 : 0;
    return { slice, d: `M${point(outer, start)}A${outer} ${outer} 0 ${large} 1 ${point(outer, end)}L${point(inner, end)}A${inner} ${inner} 0 ${large} 0 ${point(inner, start)}Z` };
  });
  const active = slices.find((slice) => slice.name === hover);
  return <div className="bank-an-share">
    <svg className="bank-an-donut" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
      {paths.map(({ slice, d }) => <path key={slice.name} d={d} fill={slice.color} className={`bank-an-slice${hover && hover !== slice.name ? " is-dim" : ""}`} onMouseEnter={() => setHover(slice.name)} onMouseLeave={() => setHover(null)}><title>{`${slice.name}: ${inr(slice.value)} (${((slice.value / total) * 100).toFixed(1)}%)`}</title></path>)}
      <text className="bank-an-donut-label" x={center} y={center - 4} textAnchor="middle">{active ? active.name : "Total spending"}</text>
      <text className="bank-an-donut-value" x={center} y={center + 18} textAnchor="middle">{shortAmount(active ? active.value : total)}</text>
    </svg>
    <ul className="bank-an-share-list">{slices.map((slice) => <li key={slice.name} className={hover === slice.name ? "is-active" : ""} onMouseEnter={() => setHover(slice.name)} onMouseLeave={() => setHover(null)}>
      <i className="bank-an-dot" style={{ background: slice.color }} /><span className="bank-an-share-name">{slice.name}</span><span className="bank-an-share-pct">{((slice.value / total) * 100).toFixed(1)}%</span><strong>{inr(slice.value)}</strong>
    </li>)}</ul>
  </div>;
}

interface ReportView {
  title: string;
  hint: string;
  legend: { name: string; color: string }[];
  chart: ReactNode | null;
  empty?: string;
  table: { headers: string[]; rows: string[][] };
}

function sumBy(rows: AnalyticsRow[], key: (row: AnalyticsRow) => string): Map<string, number> {
  const map = new Map<string, number>();
  rows.forEach((row) => map.set(key(row), (map.get(key(row)) ?? 0) + row.amount));
  return map;
}

function topSlices(map: Map<string, number>, limit: number): ShareSlice[] {
  const sorted = [...map.entries()].filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]);
  const rest = sorted.slice(limit).reduce((sum, [, value]) => sum + value, 0);
  return [...sorted.slice(0, limit), ...(rest > 0 ? [["Other", rest] as [string, number]] : [])]
    .map(([name, value], index) => ({ name, value, color: name === "Other" ? "#9aa0a6" : PALETTE[index % 7] }));
}

function buildReport(id: string, rows: AnalyticsRow[], showValues: boolean): ReportView {
  const debits = rows.filter((row) => row.direction === "debit");
  const two = [{ name: "Credits", color: CREDIT }, { name: "Spending", color: SPEND }];
  const spendOnly = [{ name: "Spending", color: SPEND }];
  const none: ReportView["table"] = { headers: [], rows: [] };
  const byPeriod = (key: (row: AnalyticsRow) => string) => {
    const credits = sumBy(rows.filter((row) => row.direction === "credit"), key);
    const spending = sumBy(debits, key);
    const keys = [...new Set([...credits.keys(), ...spending.keys()])].sort();
    return { keys, credits, spending };
  };
  switch (id) {
    case "credits-vs-spending-year": {
      const { keys, credits, spending } = byPeriod((row) => row.date.slice(0, 4));
      const cr = keys.map((k) => credits.get(k) ?? 0);
      const sp = keys.map((k) => spending.get(k) ?? 0);
      return {
        title: "Credits vs spending by year", hint: "Money in against money out for each calendar year. Hover or focus a year for the exact figures.", legend: two,
        chart: keys.length ? <ColumnChart categories={keys} series={[{ ...two[0], values: cr }, { ...two[1], values: sp }]} showValues={showValues} label="Credits versus spending by year" tooltip={(i) => `${keys[i]}\nCredits ${inr(cr[i])}\nSpending ${inr(sp[i])}\nNet ${inr(cr[i] - sp[i])}`} /> : null,
        table: { headers: ["Year", "Credits", "Spending", "Net"], rows: keys.map((k, i) => [k, inr(cr[i]), inr(sp[i]), inr(cr[i] - sp[i])]) },
      };
    }
    case "monthly-trend": {
      const { keys, credits, spending } = byPeriod((row) => row.date.slice(0, 7));
      const last = keys[keys.length - 1];
      const months: string[] = [];
      if (last) {
        let year = Number(last.slice(0, 4));
        let month = Number(last.slice(5, 7));
        for (let i = 0; i < 24; i += 1) {
          months.unshift(`${year}-${String(month).padStart(2, "0")}`);
          month -= 1;
          if (month === 0) { month = 12; year -= 1; }
        }
      }
      const cr = months.map((k) => credits.get(k) ?? 0);
      const sp = months.map((k) => spending.get(k) ?? 0);
      return {
        title: "Monthly trend, last 24 months", hint: "Credits and spending for the 24 months ending with the latest month in your data.", legend: two,
        chart: months.length ? <LineChart categories={months.map(monthLabel)} series={[{ ...two[0], values: cr }, { ...two[1], values: sp }]} label="Monthly credits and spending, last 24 months" tooltip={(i) => `${monthLabel(months[i])}\nCredits ${inr(cr[i])}\nSpending ${inr(sp[i])}`} /> : null,
        table: { headers: ["Month", "Credits", "Spending"], rows: months.map((k, i) => [monthLabel(k), inr(cr[i]), inr(sp[i])]) },
      };
    }
    case "spending-share-bank": {
      const slices = topSlices(sumBy(debits, (row) => row.bank), 7);
      const total = slices.reduce((sum, slice) => sum + slice.value, 0);
      return {
        title: "Spending share by bank", hint: "How your total spending (debits) is split across banks. Hover a slice or a row to highlight it.", legend: [],
        chart: slices.length ? <ShareDonut slices={slices} total={total} label="Spending share by bank, donut chart" /> : null,
        empty: "No spending matches these filters",
        table: { headers: ["Bank", "Spending", "Share"], rows: slices.map((slice) => [slice.name, inr(slice.value), `${((slice.value / total) * 100).toFixed(1)}%`]) },
      };
    }
    case "net-savings-year": {
      const { keys, credits, spending } = byPeriod((row) => row.date.slice(0, 4));
      const net = keys.map((k) => (credits.get(k) ?? 0) - (spending.get(k) ?? 0));
      return {
        title: "Net savings by year", hint: "Credits minus spending for each calendar year. Bars below the line mean you spent more than came in.", legend: [{ name: "Net (credits minus spending)", color: CREDIT }],
        chart: keys.length ? <ColumnChart categories={keys} series={[{ name: "Net", color: CREDIT, values: net }]} showValues={showValues} label="Net savings by year" tooltip={(i) => `${keys[i]}\nNet ${inr(net[i])}\nCredits ${inr(credits.get(keys[i]) ?? 0)}\nSpending ${inr(spending.get(keys[i]) ?? 0)}`} /> : null,
        table: { headers: ["Year", "Credits", "Spending", "Net"], rows: keys.map((k, i) => [k, inr(credits.get(k) ?? 0), inr(spending.get(k) ?? 0), inr(net[i])]) },
      };
    }
    case "spending-by-account": {
      const totals = [...sumBy(debits, (row) => row.account).entries()].filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]).slice(0, 15);
      const total = totals.reduce((sum, [, value]) => sum + value, 0);
      return {
        title: "Spending by account", hint: "Total spending for each account, highest first (top 15).", legend: [],
        chart: totals.length ? <HBarChart items={totals.map(([label, value]) => ({ label, value }))} color={SPEND} total={total} label="Spending by account" /> : null,
        empty: "No spending matches these filters",
        table: { headers: ["Account", "Spending"], rows: totals.map(([label, value]) => [label, inr(value)]) },
      };
    }
    case "spending-bank-time": {
      const years = [...new Set(debits.map((row) => row.date.slice(0, 4)))].sort();
      const slices = topSlices(sumBy(debits, (row) => row.bank), 7);
      const names = new Set(slices.map((slice) => slice.name));
      const series = slices.map((slice) => ({
        name: slice.name, color: slice.color,
        values: years.map((year) => debits.filter((row) => row.date.startsWith(year) && (slice.name === "Other" ? !names.has(row.bank) : row.bank === slice.name)).reduce((sum, row) => sum + row.amount, 0)),
      }));
      return {
        title: "Spending by bank over time", hint: "Yearly spending stacked by bank (top 7 banks, the rest grouped as Other).", legend: slices.map((slice) => ({ name: slice.name, color: slice.color })),
        chart: years.length >= 2 ? <StackedAreaChart categories={years} series={series} label="Spending by bank over time, stacked area" tooltip={(i) => `${years[i]}\n${series.map((entry) => `${entry.name} ${inr(entry.values[i])}`).join("\n")}`} /> : null,
        empty: "This report needs spending in at least two different years",
        table: { headers: ["Year", ...series.map((entry) => entry.name)], rows: years.map((year, i) => [year, ...series.map((entry) => inr(entry.values[i]))]) },
      };
    }
    case "seasonality": {
      const years = [...new Set(debits.map((row) => row.date.slice(0, 4)))].sort();
      const grid = years.map((year) => MONTHS.map((_, month) => debits.filter((row) => row.date.startsWith(`${year}-${String(month + 1).padStart(2, "0")}`)).reduce((sum, row) => sum + row.amount, 0)));
      return {
        title: "Spending seasonality", hint: "Spending for each month of each year. Darker cells mean more spending.", legend: [],
        chart: years.length ? <Heatmap rowLabels={years} colLabels={MONTHS} values={grid} label="Spending seasonality heatmap, years by month" /> : null,
        empty: "No spending matches these filters",
        table: { headers: ["Year", ...MONTHS], rows: years.map((year, i) => [year, ...grid[i].map((value) => (value ? shortAmount(value) : "–"))]) },
      };
    }
    case "top-payees": {
      const totals = [...sumBy(debits, (row) => payeeOf(row.description)).entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
      const total = totals.reduce((sum, [, value]) => sum + value, 0);
      return {
        title: "Top 10 payees", hint: "Where the most money went, by payee read from each transaction description.", legend: [],
        chart: totals.length ? <HBarChart items={totals.map(([label, value]) => ({ label, value }))} color={SPEND} total={total} label="Top 10 payees by spending" /> : null,
        empty: "No spending matches these filters",
        table: { headers: ["Payee", "Spending"], rows: totals.map(([label, value]) => [label, inr(value)]) },
      };
    }
    case "weekday": {
      const totals = WEEKDAYS.map((_, index) => debits.filter((row) => weekdayIndex(row.date) === index).reduce((sum, row) => sum + row.amount, 0));
      return {
        title: "Spending by weekday", hint: "Total spending on each day of the week.", legend: spendOnly,
        chart: debits.length ? <ColumnChart categories={WEEKDAYS} series={[{ ...spendOnly[0], values: totals }]} showValues={showValues} label="Spending by weekday" tooltip={(i) => `${WEEKDAYS[i]}\nSpending ${inr(totals[i])}`} /> : null,
        empty: "No spending matches these filters",
        table: { headers: ["Weekday", "Spending"], rows: WEEKDAYS.map((day, i) => [day, inr(totals[i])]) },
      };
    }
    case "channel-mix": {
      const slices = topSlices(sumBy(debits, (row) => channelOf(row.description)), 7);
      const total = slices.reduce((sum, slice) => sum + slice.value, 0);
      return {
        title: "Payment channel mix", hint: "How spending splits across UPI, cards, transfers and other channels, guessed from each transaction description.", legend: [],
        chart: slices.length ? <ShareDonut slices={slices} total={total} label="Payment channel mix, donut chart" /> : null,
        empty: "No spending matches these filters",
        table: { headers: ["Channel", "Spending", "Share"], rows: slices.map((slice) => [slice.name, inr(slice.value), `${((slice.value / total) * 100).toFixed(1)}%`]) },
      };
    }
    case "weekday-bank-heatmap": {
      const bankNames = [...new Set(debits.map((row) => row.bank))].sort();
      const grid = bankNames.map((bank) => WEEKDAYS.map((_, index) => debits.filter((row) => row.bank === bank && weekdayIndex(row.date) === index).reduce((sum, row) => sum + row.amount, 0)));
      return {
        title: "Weekday by bank heatmap", hint: "Spending for each bank on each day of the week. Darker cells mean more spending.", legend: [],
        chart: bankNames.length ? <Heatmap rowLabels={bankNames} colLabels={WEEKDAYS} values={grid} label="Weekday by bank spending heatmap" /> : null,
        empty: "No spending matches these filters",
        table: { headers: ["Bank", ...WEEKDAYS], rows: bankNames.map((bank, i) => [bank, ...grid[i].map((value) => (value ? shortAmount(value) : "–"))]) },
      };
    }
    default:
      return { title: "Report", hint: "", legend: [], chart: null, table: none };
  }
}

interface AnalyticsConfig {
  source: "app" | "scanner"; preset: string; from: string; to: string; minAmount: string; maxAmount: string; search: string;
  banks: string[]; kinds: ("credit" | "debit")[]; showValues: boolean; showTable: boolean;
}
interface AnalyticsStore { defaultConfig?: AnalyticsConfig; lockSource: boolean; saved: { id: string; name: string; config: AnalyticsConfig }[] }

const STORE_KEY = "mft.bankAnalytics.v1";
const readPass = () => readMasterKey().value ?? "";
/** Scanner data stays loaded while the app is open, so switching screens does not ask for the passphrase again. */
let scannerSessionCache: BankScannerAnalytics | null = null;

function readStore(): AnalyticsStore {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORE_KEY) ?? "null") as Partial<AnalyticsStore> | null;
    if (parsed && typeof parsed === "object") return { defaultConfig: parsed.defaultConfig, lockSource: Boolean(parsed.lockSource), saved: Array.isArray(parsed.saved) ? parsed.saved : [] };
  } catch { /* storage unavailable or corrupt */ }
  return { lockSource: false, saved: [] };
}
function writeStore(store: AnalyticsStore) {
  try { window.localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch { /* ignore */ }
}

export function BankAnalytics({ accounts }: { accounts: BankAccount[] }) {
  const [store, setStore] = useState<AnalyticsStore>(readStore);
  const start = store.defaultConfig;
  const [preset, setPreset] = useState(start?.preset ?? "credits-vs-spending-year");
  const [from, setFrom] = useState(start?.from ?? "");
  const [to, setTo] = useState(start?.to ?? "");
  const [minAmount, setMinAmount] = useState(start?.minAmount ?? "");
  const [maxAmount, setMaxAmount] = useState(start?.maxAmount ?? "");
  const [search, setSearch] = useState(start?.search ?? "");
  const [banks, setBanks] = useState<Set<string>>(new Set(start?.banks ?? []));
  const [kinds, setKinds] = useState<Set<"credit" | "debit">>(new Set(start?.kinds ?? []));
  const [showValues, setShowValues] = useState(start?.showValues ?? true);
  const [showTable, setShowTable] = useState(start?.showTable ?? false);
  const [source, setSourceState] = useState<"app" | "scanner">(start?.source ?? "scanner");
  const [viewName, setViewName] = useState("");
  const [viewMessage, setViewMessage] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [scanner, setScannerState] = useState<BankScannerAnalytics | null>(scannerSessionCache);
  const setScanner = (value: BankScannerAnalytics | null) => { scannerSessionCache = value; setScannerState(value); };
  const setSource = (value: "app" | "scanner") => { if (!store.lockSource) setSourceState(value); };
  const currentConfig = (): AnalyticsConfig => ({ source, preset, from, to, minAmount, maxAmount, search, banks: [...banks], kinds: [...kinds], showValues, showTable });
  function applyConfig(config: AnalyticsConfig) {
    setSourceState(config.source); setPreset(config.preset); setFrom(config.from); setTo(config.to); setMinAmount(config.minAmount); setMaxAmount(config.maxAmount);
    setSearch(config.search); setBanks(new Set(config.banks)); setKinds(new Set(config.kinds)); setShowValues(config.showValues); setShowTable(config.showTable);
  }
  function commit(next: AnalyticsStore, message: string) { setStore(next); writeStore(next); setViewMessage(message); }
  const [scannerBusy, setScannerBusy] = useState(false);
  const [scannerError, setScannerError] = useState("");

  const appRows = useMemo<AnalyticsRow[]>(() => {
    const labels = uniqueLabels(accounts.map((account) => ({ id: account.id, label: [account.bankName, prettyKind(account.accountType ?? "")].filter(Boolean).join(" · ") })));
    return accounts.flatMap((account) => (account.importedTransactions ?? []).flatMap((transaction) => {
      const date = reportDateKey(transaction.transactionDate);
      if (!date || !Number.isFinite(transaction.amount)) return [];
      return [{ accountId: account.id, account: labels.get(account.id) ?? account.bankName, bank: account.bankName, date, direction: transaction.direction, amount: Math.abs(transaction.amount), description: transaction.description ?? "", count: 1 }];
    }));
  }, [accounts]);
  /** Scanner data arrives as monthly totals: INR only; card bill payments are left out so card spend is not counted twice. */
  const scannerRows = useMemo<AnalyticsRow[]>(() => {
    const labels = uniqueLabels((scanner?.accounts ?? []).map((account) => ({ id: account.id, label: [account.bank, prettyKind(account.kind ?? "")].filter(Boolean).join(" · ") })));
    return (scanner?.cube ?? []).flatMap((entry) => {
      const amount = Number(entry.total);
      if (entry.currency !== "INR" || entry.kind === "card_payment" || !Number.isFinite(amount) || !/^\d{4}-\d{2}$/.test(entry.month)) return [];
      return [{ accountId: entry.accountId, account: labels.get(entry.accountId) ?? entry.bank, bank: entry.bank, date: `${entry.month}-01`, direction: entry.kind === "credit" ? "credit" as const : "debit" as const, amount: Math.abs(amount), description: "", count: entry.count }];
    });
  }, [scanner]);
  const monthlyOnly = source === "scanner";
  const rows = monthlyOnly ? scannerRows : appRows;
  const [rememberPass, setRememberPass] = useState(() => readMasterKey().remembered);
  const autoTried = useRef(false);
  async function loadScanner(secret = passphrase) {
    setScannerBusy(true);
    setScannerError("");
    try {
      setScanner(await loadSavedProfileBankAnalytics(secret));
      saveMasterKey(secret, rememberPass);
      setPassphrase("");
    } catch (caught) {
      setScannerError(caught instanceof Error ? caught.message : "Could not load the Gmail-BanksAccounts-Scanner data.");
    } finally {
      setScannerBusy(false);
    }
  }
  useEffect(() => {
    if (autoTried.current || source !== "scanner" || scanner) return;
    const saved = readPass();
    if (saved.length < 16) return;
    autoTried.current = true;
    void loadScanner(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, scanner]);
  const bankOptions = useMemo(() => {
    const byId = new Map<string, string>();
    rows.forEach((row) => byId.set(row.accountId, row.account));
    return [...byId.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [rows]);

  const min = minAmount === "" ? null : Number(minAmount);
  const max = maxAmount === "" ? null : Number(maxAmount);
  const needle = search.trim().toLowerCase();
  const filtered = rows.filter((row) =>
    (!from || row.date >= from) && (!to || row.date <= to) &&
    (!banks.size || banks.has(row.accountId)) && (!kinds.size || kinds.has(row.direction)) &&
    (monthlyOnly || ((min === null || row.amount >= min) && (max === null || row.amount <= max) &&
    (!needle || `${row.description} ${row.bank}`.toLowerCase().includes(needle)))));

  const totals = filtered.reduce((sum, row) => ({
    credits: sum.credits + (row.direction === "credit" ? row.amount : 0),
    spending: sum.spending + (row.direction === "debit" ? row.amount : 0),
    count: sum.count + row.count,
  }), { credits: 0, spending: 0, count: 0 });
  // Savings accounts only: totals per account from the rows currently in scope (same date / bank filters as the tiles above).
  const accountKinds = useMemo(() => new Map<string, string>(source === "scanner"
    ? (scanner?.accounts ?? []).map((account) => [account.id, account.kind ?? ""] as [string, string])
    : accounts.map((account) => [account.id, account.accountType ?? ""] as [string, string])), [source, scanner, accounts]);
  const savingsTotals = useMemo(() => {
    const byAccount = new Map<string, { id: string; name: string; count: number; credits: number; debits: number }>();
    for (const row of filtered) {
      if (!/saving/i.test(accountKinds.get(row.accountId) ?? "")) continue;
      const entry = byAccount.get(row.accountId) ?? { id: row.accountId, name: row.account, count: 0, credits: 0, debits: 0 };
      entry.count += row.count;
      if (row.direction === "credit") entry.credits += row.amount; else entry.debits += row.amount;
      byAccount.set(row.accountId, entry);
    }
    return [...byAccount.values()].sort((first, second) => first.name.localeCompare(second.name));
  }, [filtered, accountKinds]);
  const savingsSum = savingsTotals.reduce((sum, entry) => ({ count: sum.count + entry.count, credits: sum.credits + entry.credits, debits: sum.debits + entry.debits }), { count: 0, credits: 0, debits: 0 });
  const knownKinds = [...new Set([...accountKinds.values()].filter(Boolean).map(prettyKind))];
  const activePreset = PRESETS.find((entry) => entry.id === preset) ?? PRESETS[0];
  const report = useMemo(() => buildReport(preset, filtered, showValues), [preset, filtered, showValues]);
  const blocked = activePreset.tx && monthlyOnly;

  const activeFilters = [from && `from ${from}`, to && `to ${to}`, !monthlyOnly && min !== null && `min ${inr(min)}`, !monthlyOnly && max !== null && `max ${inr(max)}`, !monthlyOnly && needle && `search “${search.trim()}”`, banks.size && `${banks.size} ${banks.size === 1 ? "bank" : "banks"}`, kinds.size && [...kinds].map((kind) => kind === "credit" ? "credits" : "debits").join(" + ")].filter(Boolean) as string[];
  const toggle = <T,>(set: Set<T>, value: T, apply: (next: Set<T>) => void) => { const next = new Set(set); if (next.has(value)) next.delete(value); else next.add(value); apply(next); };
  function reset() { setFrom(""); setTo(""); setMinAmount(""); setMaxAmount(""); setSearch(""); setBanks(new Set()); setKinds(new Set()); }

  return <div className="bank-an">
    <Card className="bank-an-card">
      <h2 className="bank-an-title">Analytics</h2>
      <p className="bank-an-hint">Build any chart from your imported bank transactions. Start from a quick report, then change the filters.</p>
      <div className="bank-an-chips" role="group" aria-label="Quick reports">{PRESETS.map((entry) => <button key={entry.id} type="button" className={`bank-an-chip${preset === entry.id ? " is-active" : ""}`} aria-pressed={preset === entry.id} title={entry.tx ? `${entry.label} (needs individual transactions)` : entry.label} onClick={() => setPreset(entry.id)}>{entry.label}</button>)}</div>
      <p className="bank-an-hint bank-an-note">Payee, channel and weekday reports need individual transactions, so they use “This app: imported transactions”.</p>
    </Card>

    <Card className="bank-an-card">
      <h2 className="bank-an-title">Data and filters</h2>
      <div className="bank-an-seg" role="group" aria-label="Data source">
        <button type="button" disabled={store.lockSource && source !== "app"} className={source === "app" ? "is-active" : ""} aria-pressed={source === "app"} onClick={() => setSource("app")}>This app: imported transactions</button>
        <button type="button" disabled={store.lockSource && source !== "scanner"} className={source === "scanner" ? "is-active" : ""} aria-pressed={source === "scanner"} onClick={() => setSource("scanner")}><Database size={13} />Gmail-BanksAccounts-Scanner</button>
      </div>
      {source === "app" ? <p className="bank-an-hint">Uses the transactions imported from Gmail on each bank account. Credits are money in; spending is debits.</p> : <>
        <p className="bank-an-hint">Read-only monthly totals from the saved <strong>Gmail-BanksAccounts-Scanner</strong> database profile (INR only; card bill payments are left out so card spend is not counted twice). Amount and search filters need individual transactions, so they are off here.</p>
        {scanner ? <div className="bank-an-source-ok"><Badge tone="green">Connected</Badge><span>{scanner.profileName} · {scanner.cube.reduce((sum, entry) => sum + entry.count, 0).toLocaleString("en-IN")} transactions · loaded {new Date(scanner.loadedAt).toLocaleString()}</span><Button type="button" size="sm" variant="outline" onClick={() => setScanner(null)}>Reload</Button>{rememberPass && <Button type="button" size="sm" variant="ghost" onClick={() => { setRememberPass(false); forgetMasterKeyOnDevice(); }}>Forget on this device</Button>}</div> :
          <form className="bank-an-unlock" onSubmit={(event) => { event.preventDefault(); void loadScanner(); }}>
            <Field label="Master key (database vault passphrase)"><Input type="password" autoComplete="current-password" minLength={16} maxLength={256} required placeholder="Same passphrase as Database connections" value={passphrase} onChange={(event) => setPassphrase(event.target.value)} /></Field>
            <label className="bank-an-lock"><input type="checkbox" checked={rememberPass} onChange={(event) => { setRememberPass(event.target.checked); if (!event.target.checked) forgetMasterKeyOnDevice(); }} /> Keep me connected on this device (one master key for all modules)</label>
            <Button type="submit" disabled={scannerBusy || passphrase.length < 16}>{scannerBusy ? <LoaderCircle size={14} className="spin" /> : <Database size={14} />}{scannerBusy ? "Loading…" : "Load from Scanner"}</Button>
          </form>}
        {scannerError && <div className="alert alert-error" role="alert">{scannerError}</div>}
      </>}
      <div className="bank-an-saved" role="group" aria-label="Saved configurations">
        <label className="bank-an-lock"><input type="checkbox" checked={store.lockSource} onChange={(event) => commit({ ...store, lockSource: event.target.checked, defaultConfig: event.target.checked ? { ...(store.defaultConfig ?? currentConfig()), source } : store.defaultConfig }, event.target.checked ? `Data source locked to ${source === "scanner" ? "Gmail-BanksAccounts-Scanner" : "this app"}.` : "Data source unlocked.")} /><Lock size={12} /> Lock data source</label>
        <Button type="button" size="sm" variant="outline" onClick={() => commit({ ...store, defaultConfig: currentConfig() }, "Saved as your default view; it opens automatically.")}><Save size={13} /> Set as default</Button>
        <select className="bank-an-select" aria-label="Saved views" value="" onChange={(event) => { const found = store.saved.find((entry) => entry.id === event.target.value); if (found) { applyConfig(store.lockSource ? { ...found.config, source } : found.config); setViewMessage(`Applied “${found.name}”.`); } }}>
          <option value="">{store.saved.length ? "Apply a saved view…" : "No saved views yet"}</option>
          {store.saved.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
        <input className="bank-an-name" placeholder="Name this view" maxLength={60} aria-label="Saved view name" value={viewName} onChange={(event) => setViewName(event.target.value)} />
        <Button type="button" size="sm" variant="outline" disabled={!viewName.trim()} onClick={() => { const name = viewName.trim(); const others = store.saved.filter((entry) => entry.name.toLowerCase() !== name.toLowerCase()); commit({ ...store, saved: [...others, { id: `${Date.now()}`, name, config: currentConfig() }] }, `Saved “${name}”.`); setViewName(""); }}><Save size={13} /> Save view</Button>
        {store.saved.length > 0 && <select className="bank-an-select" aria-label="Delete a saved view" value="" onChange={(event) => { const found = store.saved.find((entry) => entry.id === event.target.value); if (found) commit({ ...store, saved: store.saved.filter((entry) => entry.id !== found.id) }, `Deleted “${found.name}”.`); }}>
          <option value="">Delete a view…</option>
          {store.saved.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>}
        {store.defaultConfig && <Button type="button" size="sm" variant="ghost" onClick={() => commit({ ...store, defaultConfig: undefined, lockSource: false }, "Default view cleared; Scanner is the starting source.")}><Trash2 size={13} /> Clear default</Button>}
        {viewMessage && <span className="bank-an-hint" role="status">{viewMessage}</span>}
      </div>
      <div className="bank-an-fgrid">
        <Field label="From"><DateInput className="filter-date" aria-label="Analytics from date" value={from} onValueChange={setFrom} max={to || undefined} /></Field>
        <Field label="To"><DateInput className="filter-date" aria-label="Analytics to date" value={to} onValueChange={setTo} min={from || undefined} /></Field>
        <Field label="Min amount"><Input type="number" min="0" step="any" inputMode="decimal" placeholder="0" aria-label="Minimum amount" disabled={monthlyOnly} value={minAmount} onChange={(event) => setMinAmount(event.target.value)} /></Field>
        <Field label="Max amount"><Input type="number" min="0" step="any" inputMode="decimal" placeholder="no limit" aria-label="Maximum amount" disabled={monthlyOnly} value={maxAmount} onChange={(event) => setMaxAmount(event.target.value)} /></Field>
        <Field className="bank-an-wide" label="Search"><Input type="search" placeholder="payee, UPI, Netflix, ICICI…" aria-label="Search transactions" disabled={monthlyOnly} value={search} onChange={(event) => setSearch(event.target.value)} /></Field>
      </div>
      <div className="bank-an-row"><span className="bank-an-lab">Quick range</span>{QUICK_RANGES.map((entry) => <button key={entry.id} type="button" className="bank-an-chip is-small" onClick={() => { const [start, end] = entry.range(); setFrom(start); setTo(end); }}>{entry.label}</button>)}</div>
      {bankOptions.length > 0 && <div className="bank-an-row"><span className="bank-an-lab">Bank</span>{bankOptions.map((option) => <button key={option.id} type="button" className={`bank-an-chip is-small${banks.has(option.id) ? " is-active" : ""}`} aria-pressed={banks.has(option.id)} onClick={() => toggle(banks, option.id, setBanks)}>{option.name}</button>)}</div>}
      <div className="bank-an-row"><span className="bank-an-lab">Type</span>{([["credit", "Credits"], ["debit", "Debits"]] as const).map(([id, label]) => <button key={id} type="button" className={`bank-an-chip is-small${kinds.has(id) ? " is-active" : ""}`} aria-pressed={kinds.has(id)} onClick={() => toggle(kinds, id, setKinds)}>{label}</button>)}
        <Button type="button" size="sm" variant="outline" className="bank-an-reset" onClick={reset} disabled={!activeFilters.length}><RotateCcw size={13} />Reset all</Button></div>
      <p className="bank-an-active">{activeFilters.length ? `Filters: ${activeFilters.join(" · ")}` : "No filters: every imported transaction is included."}</p>
    </Card>

    <div className="bank-an-tiles">
      <Card className="bank-an-tile"><span>Credits (money in)</span><strong className="bank-an-credit-text">{inr(totals.credits)}</strong></Card>
      <Card className="bank-an-tile"><span>Spending (money out)</span><strong className="bank-an-spend-text">{inr(totals.spending)}</strong></Card>
      <Card className="bank-an-tile"><span>Net</span><strong className={totals.credits - totals.spending < 0 ? "bank-an-negative" : ""}>{inr(totals.credits - totals.spending)}</strong></Card>
      <Card className="bank-an-tile"><span>Transactions</span><strong>{totals.count.toLocaleString("en-IN")}</strong></Card>
    </div>

    <Card className="bank-an-card bank-an-savings">
      <h2 className="bank-an-title">Savings accounts · totals per account</h2>
      <p className="bank-an-hint">Only accounts whose type is Savings. Money in is credits, money out is debits; the date, bank and type filters above apply.{source === "scanner" ? " Card bill payments are left out." : ""}</p>
      {savingsTotals.length === 0
        ? <p className="bank-an-hint" role="status">{source === "scanner" && !scanner ? "Load the Scanner data above to see savings totals." : `No savings account transactions in this selection.${knownKinds.length ? ` Account types found: ${knownKinds.join(", ")}.` : ""}`}</p>
        : <div className="bank-an-table-wrap"><table className="bank-an-table">
          <thead><tr><th scope="col">Bank account</th><th scope="col" className="num">Transactions</th><th scope="col" className="num">Money in</th><th scope="col" className="num">Money out</th><th scope="col" className="num">Net</th></tr></thead>
          <tbody>{savingsTotals.map((entry) => <tr key={entry.id}><th scope="row">{entry.name}</th><td className="num">{entry.count.toLocaleString("en-IN")}</td><td className="num bank-an-credit-text">{inr(entry.credits)}</td><td className="num bank-an-spend-text">{inr(entry.debits)}</td><td className={`num${entry.credits - entry.debits < 0 ? " bank-an-negative" : ""}`}>{inr(entry.credits - entry.debits)}</td></tr>)}</tbody>
          <tfoot><tr><th scope="row">All savings accounts</th><td className="num">{savingsSum.count.toLocaleString("en-IN")}</td><td className="num bank-an-credit-text">{inr(savingsSum.credits)}</td><td className="num bank-an-spend-text">{inr(savingsSum.debits)}</td><td className={`num${savingsSum.credits - savingsSum.debits < 0 ? " bank-an-negative" : ""}`}>{inr(savingsSum.credits - savingsSum.debits)}</td></tr></tfoot>
        </table></div>}
    </Card>

    <Card className="bank-an-card">
      <div className="bank-an-chart-head">
        <div><h2 className="bank-an-title">{report.title}</h2><p className="bank-an-hint">{report.hint}</p></div>
        <div className="bank-an-toggles">
          <label className="bank-an-check"><input type="checkbox" checked={showValues} onChange={(event) => setShowValues(event.target.checked)} />Show values</label>
          <label className="bank-an-check"><input type="checkbox" checked={showTable} onChange={(event) => setShowTable(event.target.checked)} />Data table</label>
        </div>
      </div>
      {report.legend.length > 0 && !blocked && <div className="bank-an-legend">{report.legend.map((entry) => <span key={entry.name}><i className="bank-an-dot" style={{ background: entry.color }} />{entry.name}</span>)}</div>}
      {blocked ? <EmptyState icon={<BarChart3 size={18} />} title="This report needs individual transactions" description="The Gmail-BanksAccounts-Scanner source only has monthly totals. Switch the source to “This app: imported transactions”." />
        : report.chart ? <>
          {report.chart}
          {showTable && <div className="bank-an-table-wrap"><table className="data-table"><thead><tr>{report.table.headers.map((header, index) => <th key={header} className={index ? "bank-an-num" : ""}>{header}</th>)}</tr></thead>
            <tbody>{report.table.rows.map((row, ri) => <tr key={ri}>{row.map((cell, ci) => <td key={ci} className={ci ? "bank-an-num" : ""}>{cell}</td>)}</tr>)}</tbody></table></div>}
        </> : <EmptyState icon={<BarChart3 size={18} />} title={rows.length ? (report.empty || "No transactions match these filters") : "No imported transactions yet"} description={rows.length ? "Widen the date range or clear a filter." : "Sync Gmail bank transactions into a bank account and they will show up here."} />}
      <p className="bank-an-hint bank-an-note">{monthlyOnly ? "Source: Gmail-BanksAccounts-Scanner (INR, monthly totals). " : ""}Amounts are shown in ₹ as imported. Imports may be partial, so credits and spending are not verified income and expenses.</p>
    </Card>
  </div>;
}
