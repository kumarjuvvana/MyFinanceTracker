import { useMemo, useState } from "react";
import { BarChart3, Database, LoaderCircle, RotateCcw } from "lucide-react";
import { Badge, Button, Card, DateInput, EmptyState, Field, Input } from "./ui";
import { reportDateKey } from "../lib/reportAnalytics";
import { loadSavedProfileBankAnalytics, type BankScannerAnalytics } from "../lib/databaseApi";
import type { BankAccount } from "../types";

interface AnalyticsRow {
  accountId: string;
  bank: string;
  date: string;
  direction: "debit" | "credit";
  amount: number;
  description: string;
  count: number;
}

interface YearTotals {
  year: string;
  credits: number;
  spending: number;
  count: number;
}

const inr = (value: number) => `${value < 0 ? "-" : ""}₹${Math.round(Math.abs(value)).toLocaleString("en-IN")}`;

function shortAmount(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  const trim = (n: number) => n.toFixed(n >= 10 ? 0 : 1).replace(/\.0$/, "");
  if (abs >= 1e7) return `${sign}₹${trim(abs / 1e7)}Cr`;
  if (abs >= 1e5) return `${sign}₹${trim(abs / 1e5)}L`;
  if (abs >= 1e3) return `${sign}₹${trim(abs / 1e3)}K`;
  return `${sign}₹${Math.round(abs)}`;
}

function niceScale(max: number, ticks = 5) {
  if (max <= 0) return { max: 1, ticks: [0, 1] };
  const raw = max / ticks;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const ratio = raw / magnitude;
  const step = (ratio <= 1 ? 1 : ratio <= 2 ? 2 : ratio <= 2.5 ? 2.5 : ratio <= 5 ? 5 : 10) * magnitude;
  const top = Math.ceil(max / step) * step;
  const values: number[] = [];
  for (let value = 0; value <= top + step / 2; value += step) values.push(value);
  return { max: top, ticks: values };
}

function isoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const QUICK_RANGES: { id: string; label: string; range: () => [string, string] }[] = [
  { id: "mtd", label: "This month", range: () => { const now = new Date(); return [isoDate(new Date(now.getFullYear(), now.getMonth(), 1)), isoDate(now)]; } },
  { id: "3", label: "Last 3 months", range: () => { const now = new Date(); return [isoDate(new Date(now.getFullYear(), now.getMonth() - 3, now.getDate())), isoDate(now)]; } },
  { id: "6", label: "Last 6 months", range: () => { const now = new Date(); return [isoDate(new Date(now.getFullYear(), now.getMonth() - 6, now.getDate())), isoDate(now)]; } },
  { id: "12", label: "Last 12 months", range: () => { const now = new Date(); return [isoDate(new Date(now.getFullYear() - 1, now.getMonth(), now.getDate())), isoDate(now)]; } },
  { id: "ytd", label: "This year", range: () => { const now = new Date(); return [`${now.getFullYear()}-01-01`, isoDate(now)]; } },
  { id: "ly", label: "Last year", range: () => { const year = new Date().getFullYear() - 1; return [`${year}-01-01`, `${year}-12-31`]; } },
  { id: "all", label: "All time", range: () => ["", ""] },
];

/** Quick reports, in the same order as the Bank accounts dashboard. The first two are built so far. */
const PRESETS: { id: string; label: string; ready: boolean }[] = [
  { id: "credits-vs-spending-year", label: "Credits vs spending by year", ready: true },
  { id: "monthly-trend", label: "Monthly trend, last 24 months", ready: false },
  { id: "spending-share-bank", label: "Spending share by bank", ready: true },
  { id: "net-savings-year", label: "Net savings by year", ready: false },
  { id: "spending-by-account", label: "Spending by account", ready: false },
  { id: "spending-bank-time", label: "Spending by bank over time", ready: false },
  { id: "seasonality", label: "Spending seasonality", ready: false },
  { id: "top-payees", label: "Top 10 payees", ready: false },
  { id: "weekday", label: "Spending by weekday", ready: false },
  { id: "channel-mix", label: "Payment channel mix", ready: false },
  { id: "weekday-bank-heatmap", label: "Weekday by bank heatmap", ready: false },
];

function CreditsVsSpendingChart({ data, showValues }: { data: YearTotals[]; showValues: boolean }) {
  const [hover, setHover] = useState<string | null>(null);
  const width = 760;
  const height = 340;
  const margin = { top: 18, right: 16, bottom: 34, left: 64 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const scale = niceScale(Math.max(...data.flatMap((entry) => [entry.credits, entry.spending]), 0));
  const y = (value: number) => margin.top + plotH - (value / scale.max) * plotH;
  const band = plotW / data.length;
  const groupWidth = Math.min(band * 0.7, 96);
  const barWidth = Math.max(4, groupWidth / 2 - 2);
  const radius = Math.min(6, barWidth / 2);
  const bar = (x: number, value: number) => {
    const top = y(value);
    const h = Math.max(value > 0 ? 1 : 0, margin.top + plotH - top);
    const r = Math.min(radius, h);
    return `M${x} ${top + h}V${top + r}Q${x} ${top} ${x + r} ${top}H${x + barWidth - r}Q${x + barWidth} ${top} ${x + barWidth} ${top + r}V${top + h}Z`;
  };
  return <svg className="bank-an-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Credits versus spending by year, grouped columns">
    {scale.ticks.map((tick) => <g key={tick}>
      <line className="bank-an-grid" x1={margin.left} x2={width - margin.right} y1={y(tick)} y2={y(tick)} />
      <text className="bank-an-tick" x={margin.left - 8} y={y(tick) + 4} textAnchor="end">{shortAmount(tick)}</text>
    </g>)}
    {data.map((entry, index) => {
      const center = margin.left + band * index + band / 2;
      const start = center - groupWidth / 2;
      const active = hover === entry.year;
      return <g key={entry.year} onMouseEnter={() => setHover(entry.year)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(entry.year)} onBlur={() => setHover(null)} tabIndex={0} role="group" aria-label={`${entry.year}: credits ${inr(entry.credits)}, spending ${inr(entry.spending)}, ${entry.count} transactions`}>
        <title>{`${entry.year}\nCredits ${inr(entry.credits)}\nSpending ${inr(entry.spending)}\nNet ${inr(entry.credits - entry.spending)}\n${entry.count} transactions`}</title>
        <rect x={margin.left + band * index} y={margin.top} width={band} height={plotH} className={`bank-an-hit${active ? " is-active" : ""}`} />
        <path className="bank-an-bar bank-an-credit" d={bar(start, entry.credits)} />
        <path className="bank-an-bar bank-an-spend" d={bar(start + barWidth + 4, entry.spending)} />
        {showValues && <>
          <text className="bank-an-value" x={start + barWidth / 2} y={y(entry.credits) - 5} textAnchor="middle">{shortAmount(entry.credits)}</text>
          <text className="bank-an-value" x={start + barWidth + 4 + barWidth / 2} y={y(entry.spending) - 5} textAnchor="middle">{shortAmount(entry.spending)}</text>
        </>}
        <text className="bank-an-tick" x={center} y={height - 12} textAnchor="middle">{entry.year}</text>
      </g>;
    })}
    <line className="bank-an-axis" x1={margin.left} x2={width - margin.right} y1={y(0)} y2={y(0)} />
  </svg>;
}

const SHARE_COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#9aa0a6"];

interface ShareSlice { name: string; value: number; color: string }

function SpendingShareChart({ slices, total }: { slices: ShareSlice[]; total: number }) {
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
    <svg className="bank-an-donut" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Spending share by bank, donut chart">
      {paths.map(({ slice, d }) => <path key={slice.name} d={d} fill={slice.color} className={`bank-an-slice${hover && hover !== slice.name ? " is-dim" : ""}`} onMouseEnter={() => setHover(slice.name)} onMouseLeave={() => setHover(null)}><title>{`${slice.name}: ${inr(slice.value)} (${((slice.value / total) * 100).toFixed(1)}%)`}</title></path>)}
      <text className="bank-an-donut-label" x={center} y={center - 4} textAnchor="middle">{active ? active.name : "Total spending"}</text>
      <text className="bank-an-donut-value" x={center} y={center + 18} textAnchor="middle">{shortAmount(active ? active.value : total)}</text>
    </svg>
    <ul className="bank-an-share-list">{slices.map((slice) => <li key={slice.name} className={hover === slice.name ? "is-active" : ""} onMouseEnter={() => setHover(slice.name)} onMouseLeave={() => setHover(null)}>
      <i className="bank-an-dot" style={{ background: slice.color }} /><span className="bank-an-share-name">{slice.name}</span><span className="bank-an-share-pct">{((slice.value / total) * 100).toFixed(1)}%</span><strong>{inr(slice.value)}</strong>
    </li>)}</ul>
  </div>;
}

export function BankAnalytics({ accounts }: { accounts: BankAccount[] }) {
  const [preset, setPreset] = useState("credits-vs-spending-year");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");
  const [search, setSearch] = useState("");
  const [banks, setBanks] = useState<Set<string>>(new Set());
  const [kinds, setKinds] = useState<Set<"credit" | "debit">>(new Set());
  const [showValues, setShowValues] = useState(true);
  const [showTable, setShowTable] = useState(false);
  const [source, setSource] = useState<"app" | "scanner">("app");
  const [passphrase, setPassphrase] = useState("");
  const [scanner, setScanner] = useState<BankScannerAnalytics | null>(null);
  const [scannerBusy, setScannerBusy] = useState(false);
  const [scannerError, setScannerError] = useState("");

  const appRows = useMemo<AnalyticsRow[]>(() => accounts.flatMap((account) => (account.importedTransactions ?? []).flatMap((transaction) => {
    const date = reportDateKey(transaction.transactionDate);
    if (!date || !Number.isFinite(transaction.amount)) return [];
    return [{ accountId: account.id, bank: account.bankName, date, direction: transaction.direction, amount: Math.abs(transaction.amount), description: transaction.description ?? "", count: 1 }];
  })), [accounts]);
  /** Scanner data arrives as monthly totals: INR only; card bill payments are left out so card spend is not counted twice. */
  const scannerRows = useMemo<AnalyticsRow[]>(() => (scanner?.cube ?? []).flatMap((entry) => {
    const amount = Number(entry.total);
    if (entry.currency !== "INR" || entry.kind === "card_payment" || !Number.isFinite(amount) || !/^\d{4}-\d{2}$/.test(entry.month)) return [];
    return [{ accountId: entry.accountId, bank: entry.bank, date: `${entry.month}-01`, direction: entry.kind === "credit" ? "credit" as const : "debit" as const, amount: Math.abs(amount), description: "", count: entry.count }];
  }), [scanner]);
  const monthlyOnly = source === "scanner";
  const rows = monthlyOnly ? scannerRows : appRows;
  async function loadScanner() {
    setScannerBusy(true);
    setScannerError("");
    try {
      setScanner(await loadSavedProfileBankAnalytics(passphrase));
      setPassphrase("");
    } catch (caught) {
      setScannerError(caught instanceof Error ? caught.message : "Could not load the Gmail-BanksAccounts-Scanner data.");
    } finally {
      setScannerBusy(false);
    }
  }
  const bankOptions = useMemo(() => {
    const byId = new Map<string, string>();
    rows.forEach((row) => byId.set(row.accountId, row.bank));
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

  const years = useMemo<YearTotals[]>(() => {
    const map = new Map<string, YearTotals>();
    filtered.forEach((row) => {
      const year = row.date.slice(0, 4);
      const entry = map.get(year) ?? { year, credits: 0, spending: 0, count: 0 };
      if (row.direction === "credit") entry.credits += row.amount; else entry.spending += row.amount;
      entry.count += row.count;
      map.set(year, entry);
    });
    return [...map.values()].sort((a, b) => a.year.localeCompare(b.year));
  }, [filtered]);
  const shareSlices = useMemo<ShareSlice[]>(() => {
    const map = new Map<string, number>();
    filtered.forEach((row) => { if (row.direction === "debit") map.set(row.bank, (map.get(row.bank) ?? 0) + row.amount); });
    const sorted = [...map.entries()].filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]);
    const head = sorted.slice(0, 7);
    const rest = sorted.slice(7).reduce((sum, [, value]) => sum + value, 0);
    return [...head, ...(rest > 0 ? [["Other", rest] as [string, number]] : [])].map(([name, value], index) => ({ name, value, color: name === "Other" ? "#9aa0a6" : SHARE_COLORS[index % SHARE_COLORS.length] }));
  }, [filtered]);
  const shareTotal = shareSlices.reduce((sum, slice) => sum + slice.value, 0);
  const totals = years.reduce((sum, entry) => ({ credits: sum.credits + entry.credits, spending: sum.spending + entry.spending, count: sum.count + entry.count }), { credits: 0, spending: 0, count: 0 });

  const activeFilters = [from && `from ${from}`, to && `to ${to}`, !monthlyOnly && min !== null && `min ${inr(min)}`, !monthlyOnly && max !== null && `max ${inr(max)}`, !monthlyOnly && needle && `search “${search.trim()}”`, banks.size && `${banks.size} ${banks.size === 1 ? "bank" : "banks"}`, kinds.size && [...kinds].map((kind) => kind === "credit" ? "credits" : "debits").join(" + ")].filter(Boolean) as string[];
  const toggle = <T,>(set: Set<T>, value: T, apply: (next: Set<T>) => void) => { const next = new Set(set); if (next.has(value)) next.delete(value); else next.add(value); apply(next); };
  function reset() { setFrom(""); setTo(""); setMinAmount(""); setMaxAmount(""); setSearch(""); setBanks(new Set()); setKinds(new Set()); }

  return <div className="bank-an">
    <Card className="bank-an-card">
      <h2 className="bank-an-title">Analytics</h2>
      <p className="bank-an-hint">Build any chart from your imported bank transactions. Start from a quick report, then change the filters.</p>
      <div className="bank-an-chips" role="group" aria-label="Quick reports">{PRESETS.map((entry) => <button key={entry.id} type="button" className={`bank-an-chip${preset === entry.id ? " is-active" : ""}`} aria-pressed={preset === entry.id} disabled={!entry.ready} title={entry.ready ? entry.label : "Coming next"} onClick={() => setPreset(entry.id)}>{entry.label}</button>)}</div>
      <p className="bank-an-hint bank-an-note">Greyed-out reports are coming next. “Credits vs spending by year” is the first one built.</p>
    </Card>

    <Card className="bank-an-card">
      <h2 className="bank-an-title">Data and filters</h2>
      <div className="bank-an-seg" role="group" aria-label="Data source">
        <button type="button" className={source === "app" ? "is-active" : ""} aria-pressed={source === "app"} onClick={() => setSource("app")}>This app: imported transactions</button>
        <button type="button" className={source === "scanner" ? "is-active" : ""} aria-pressed={source === "scanner"} onClick={() => setSource("scanner")}><Database size={13} />Gmail-BanksAccounts-Scanner</button>
      </div>
      {source === "app" ? <p className="bank-an-hint">Uses the transactions imported from Gmail on each bank account. Credits are money in; spending is debits.</p> : <>
        <p className="bank-an-hint">Read-only monthly totals from the saved <strong>Gmail-BanksAccounts-Scanner</strong> database profile (INR only; card bill payments are left out so card spend is not counted twice). Amount and search filters need individual transactions, so they are off here.</p>
        {scanner ? <div className="bank-an-source-ok"><Badge tone="green">Connected</Badge><span>{scanner.profileName} · {scanner.cube.reduce((sum, entry) => sum + entry.count, 0).toLocaleString("en-IN")} transactions · loaded {new Date(scanner.loadedAt).toLocaleString()}</span><Button type="button" size="sm" variant="outline" onClick={() => setScanner(null)}>Reload</Button></div> :
          <form className="bank-an-unlock" onSubmit={(event) => { event.preventDefault(); void loadScanner(); }}>
            <Field label="Database vault passphrase"><Input type="password" autoComplete="current-password" minLength={16} maxLength={256} required placeholder="Same passphrase as Database connections" value={passphrase} onChange={(event) => setPassphrase(event.target.value)} /></Field>
            <Button type="submit" disabled={scannerBusy || passphrase.length < 16}>{scannerBusy ? <LoaderCircle size={14} className="spin" /> : <Database size={14} />}{scannerBusy ? "Loading…" : "Load from Scanner"}</Button>
          </form>}
        {scannerError && <div className="alert alert-error" role="alert">{scannerError}</div>}
      </>}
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

    {preset === "spending-share-bank" ? <Card className="bank-an-card">
      <h2 className="bank-an-title">Spending share by bank</h2>
      <p className="bank-an-hint">How your total spending (debits) is split across banks. Hover a slice or a row to highlight it.</p>
      {shareSlices.length ? <SpendingShareChart slices={shareSlices} total={shareTotal} /> : <EmptyState icon={<BarChart3 size={18} />} title={rows.length ? "No spending matches these filters" : "No imported transactions yet"} description={rows.length ? "Widen the date range, or clear the Credits filter." : "Sync Gmail bank transactions into a bank account and they will show up here."} />}
      <p className="bank-an-hint bank-an-note">{monthlyOnly ? "Source: Gmail-BanksAccounts-Scanner (INR, monthly totals). " : ""}Amounts are shown in ₹ as imported. Imports may be partial, so spending is not a verified expense total.</p>
    </Card> : <Card className="bank-an-card">
      <div className="bank-an-chart-head">
        <div><h2 className="bank-an-title">Credits vs spending by year</h2><p className="bank-an-hint">Money in against money out for each calendar year. Hover or focus a year for the exact figures.</p></div>
        <div className="bank-an-toggles">
          <label className="bank-an-check"><input type="checkbox" checked={showValues} onChange={(event) => setShowValues(event.target.checked)} />Show values</label>
          <label className="bank-an-check"><input type="checkbox" checked={showTable} onChange={(event) => setShowTable(event.target.checked)} />Data table</label>
        </div>
      </div>
      <div className="bank-an-legend"><span><i className="bank-an-dot bank-an-credit" />Credits</span><span><i className="bank-an-dot bank-an-spend" />Spending</span><Badge>{years.length} {years.length === 1 ? "year" : "years"}</Badge></div>
      {years.length ? <>
        <CreditsVsSpendingChart data={years} showValues={showValues} />
        {showTable && <div className="bank-an-table-wrap"><table className="data-table"><thead><tr><th>Year</th><th className="bank-an-num">Credits</th><th className="bank-an-num">Spending</th><th className="bank-an-num">Net</th><th className="bank-an-num">Transactions</th></tr></thead>
          <tbody>{years.map((entry) => <tr key={entry.year}><td>{entry.year}</td><td className="bank-an-num">{inr(entry.credits)}</td><td className="bank-an-num">{inr(entry.spending)}</td><td className={`bank-an-num${entry.credits - entry.spending < 0 ? " bank-an-negative" : ""}`}>{inr(entry.credits - entry.spending)}</td><td className="bank-an-num">{entry.count.toLocaleString("en-IN")}</td></tr>)}</tbody></table></div>}
      </> : <EmptyState icon={<BarChart3 size={18} />} title={rows.length ? "No transactions match these filters" : "No imported transactions yet"} description={rows.length ? "Widen the date range or clear a filter." : "Sync Gmail bank transactions into a bank account and they will show up here."} />}
      <p className="bank-an-hint bank-an-note">{monthlyOnly ? "Source: Gmail-BanksAccounts-Scanner (INR, monthly totals). " : ""}Amounts are shown in ₹ as imported. Imports may be partial, so credits and spending are not verified income and expenses.</p>
    </Card>}
  </div>;
}
