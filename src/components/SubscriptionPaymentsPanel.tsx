import { useMemo, useState } from "react";
import { Link2, Search, Unlink } from "lucide-react";
import { Badge, Button, Card, Input, Modal } from "./ui";
import { formatCurrency } from "../lib/data";
import { paymentLabel, suggestPayments, useSourcePayments, type SourcePayment } from "../lib/subscriptionPayments";
import { linkPaymentsToSubscription, unlinkPayments, useSubscriptionPaymentLinks } from "../lib/subscriptionPaymentLinksApi";

const dateText = (date: string) => date ? new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "No date";
const money = (payment: SourcePayment) => {
  try { return formatCurrency(payment.amount, payment.currency as never); } catch { return `${payment.currency} ${payment.amount.toFixed(2)}`; }
};

/** Payments from the separate Payments database that are linked to each service (read-only, never copied, never added to report totals). */
export function useLinkedPayments() {
  const source = useSourcePayments();
  const links = useSubscriptionPaymentLinks();
  const byId = useMemo(() => new Map(source.payments.map((payment) => [payment.id, payment])), [source.payments]);
  const bySubscription = useMemo(() => {
    const map = new Map<string, SourcePayment[]>();
    for (const link of links.links) {
      const payment = byId.get(link.paymentId);
      if (payment) map.set(link.subscriptionId, [...(map.get(link.subscriptionId) ?? []), payment]);
    }
    for (const list of map.values()) list.sort((a, b) => b.date.localeCompare(a.date));
    return map;
  }, [links.links, byId]);
  return { source, links, bySubscription };
}

function PaymentPickerModal({ account, payments, linkedIds, onClose }: { account: { id: string; name: string }; payments: SourcePayment[]; linkedIds: Map<string, string>; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const needle = query.trim().toLocaleLowerCase();
  const shown = payments
    .filter((payment) => linkedIds.get(payment.id) !== account.id)
    .filter((payment) => !needle || `${payment.payee} ${payment.traderName} ${payment.category} ${payment.notes} ${payment.date}`.toLocaleLowerCase().includes(needle))
    .slice(0, 200);
  async function save() {
    const message = await linkPaymentsToSubscription(account.id, [...picked]);
    if (message) setError(message); else onClose();
  }
  return <Modal title={`Link payments to ${account.name}`} onClose={onClose} wide>
    <p className="section-description">Choose bills already recorded in Payments. They are shown here only and are not added to the report totals.</p>
    <div className="search-wrap"><Search size={14} /><Input aria-label="Search payments" placeholder="Search payee, category, date..." value={query} onChange={(event) => setQuery(event.target.value)} /></div>
    <div className="trl-picker-list" role="group" aria-label="Payments to link">
      {shown.length ? shown.map((payment) => <label className={`trl-picker-row${picked.has(payment.id) ? " is-on" : ""}`} key={payment.id}>
        <input type="checkbox" checked={picked.has(payment.id)} onChange={(event) => setPicked((current) => { const next = new Set(current); if (event.target.checked) next.add(payment.id); else next.delete(payment.id); return next; })} />
        <span className="trl-picker-text"><strong>{paymentLabel(payment)} · {money(payment)}</strong><small>{dateText(payment.date)} · {payment.category || "No category"}{linkedIds.has(payment.id) ? " · linked to another service" : ""}</small></span>
      </label>) : <p className="trl-empty">No payments match.</p>}
    </div>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    <div className="modal-actions"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="button" disabled={!picked.size} onClick={() => void save()}>Link {picked.size || ""} selected</Button></div>
  </Modal>;
}

export function SubscriptionPaymentsPanel({ account }: { account: { id: string; name: string; provider: string } }) {
  const { source, links, bySubscription } = useLinkedPayments();
  const [picker, setPicker] = useState(false);
  const [error, setError] = useState("");
  const linked = bySubscription.get(account.id) ?? [];
  const linkedIds = useMemo(() => new Map(links.links.map((link) => [link.paymentId, link.subscriptionId])), [links.links]);
  const suggestions = useMemo(() => suggestPayments(account, source.payments, new Set(linkedIds.keys())), [account, source.payments, linkedIds]);
  async function run(task: Promise<string>) { setError(await task); }
  return <div className="subscription-payments">
    <div className="subscription-payments-head">
      <strong>Paid in Payments <Badge>{linked.length}</Badge></strong>
      <Button type="button" variant="outline" onClick={() => setPicker(true)}><Link2 size={13} /> Browse payments</Button>
    </div>
    <p className="section-description">Read live from your Payments database. Shown for reference; not added to report totals.</p>
    {source.loading && !source.loaded ? <p className="vehicle-empty">Loading payments…</p> : null}
    {source.error ? <div className="alert alert-error" role="alert">{source.error}</div> : null}
    {links.error ? <div className="alert alert-error" role="alert">{links.error}</div> : null}
    {error ? <div className="alert alert-error" role="alert">{error}</div> : null}
    {linked.length ? <details className="subscription-transactions compact-details"><summary className="subscription-transactions-summary compact-summary"><strong>Linked payments</strong><span>{linked.length} {linked.length === 1 ? "bill" : "bills"}</span></summary><div className="electricity-record-list">{linked.map((payment) => <div className="electricity-record" key={payment.id}>
      <div className="electricity-record-main">
        <strong>{paymentLabel(payment)} · {dateText(payment.date)} <Badge tone="blue">Payments</Badge></strong>
        <span>{money(payment)}{payment.method ? ` · ${payment.method}` : ""}{payment.category ? ` · ${payment.category}` : ""}</span>
      </div>
      <div className="table-actions"><button className="icon-button" aria-label="Unlink payment" title="Unlink" onClick={() => void run(unlinkPayments([payment.id]))}><Unlink size={13} /></button></div>
    </div>)}</div></details> : null}
    {suggestions.length ? <div className="subscription-payments-suggest">
      <div className="subscription-payments-head"><strong>Suggested matches ({suggestions.length})</strong><Button type="button" variant="outline" onClick={() => void run(linkPaymentsToSubscription(account.id, suggestions.map((payment) => payment.id)))}>Link all</Button></div>
      <div className="electricity-record-list">{suggestions.slice(0, 12).map((payment) => <div className="electricity-record" key={payment.id}>
        <div className="electricity-record-main"><strong>{paymentLabel(payment)} · {dateText(payment.date)}</strong><span>{money(payment)}{payment.category ? ` · ${payment.category}` : ""}</span></div>
        <div className="table-actions"><button className="icon-button" aria-label="Link payment" title="Link" onClick={() => void run(linkPaymentsToSubscription(account.id, [payment.id]))}><Link2 size={13} /></button></div>
      </div>)}</div>
      {suggestions.length > 12 ? <small>Showing 12 of {suggestions.length}. Use Link all or Browse payments.</small> : null}
    </div> : null}
    {picker && <PaymentPickerModal account={account} payments={source.payments} linkedIds={linkedIds} onClose={() => setPicker(false)} />}
  </div>;
}

/** Report section: linked payments per service, kept out of the totals elsewhere on the page so nothing is counted twice. */
export function SubscriptionLinkedPaymentsReport({ accounts, accountId, from, to }: { accounts: { id: string; name: string }[]; accountId: string; from: string; to: string }) {
  const { bySubscription, source } = useLinkedPayments();
  const groups = accounts
    .filter((account) => accountId === "all" || account.id === accountId)
    .map((account) => ({ account, payments: (bySubscription.get(account.id) ?? []).filter((payment) => (!from || payment.date >= from) && (!to || payment.date <= to)) }))
    .filter((group) => group.payments.length);
  const totals = new Map<string, { total: number; count: number }>();
  for (const group of groups) for (const payment of group.payments) {
    const current = totals.get(payment.currency) ?? { total: 0, count: 0 };
    totals.set(payment.currency, { total: current.total + payment.amount, count: current.count + 1 });
  }
  const billCount = groups.reduce((sum, group) => sum + group.payments.length, 0);
  return <Card>
    <div className="card-head"><div><h2 className="section-title">Bills paid via Payments <Badge tone="blue">Info only</Badge></h2><p className="section-description">Linked from your Payments database for the selected period. They are already counted in the Payments section, so they are not added to any total, chart or export on this page.</p></div></div>
    {source.error ? <div className="alert alert-error" role="alert">{source.error}</div> : null}
    {groups.length ? <>
      <div className="electricity-summary" style={{ marginBottom: 12 }}>
        <Card><span>Linked bills</span><strong>{billCount}</strong></Card>
        <Card><span>Services</span><strong>{groups.length}</strong></Card>
        {[...totals].map(([currency, entry]) => <Card key={currency}><span>Paid ({currency}, info only)</span><strong>{money({ amount: entry.total, currency } as SourcePayment)}</strong></Card>)}
      </div>
      <div className="subscription-report-services">{groups.map(({ account, payments }) => {
        const sums = new Map<string, number>();
        for (const payment of payments) sums.set(payment.currency, (sums.get(payment.currency) ?? 0) + payment.amount);
        return <details className="subscription-transactions compact-details" key={account.id}>
          <summary className="subscription-transactions-summary compact-summary"><strong>{account.name}</strong><span>{payments.length} {payments.length === 1 ? "bill" : "bills"} · {[...sums].map(([currency, total]) => money({ amount: total, currency } as SourcePayment)).join(" · ")} · latest {dateText(payments[0].date)}</span></summary>
          <div className="electricity-record-list">{payments.map((payment) => <div className="electricity-record" key={payment.id}>
            <div className="electricity-record-main"><strong>{paymentLabel(payment)} · {dateText(payment.date)} <Badge tone="blue">Payments</Badge></strong><span>{money(payment)}{payment.method ? ` · ${payment.method}` : ""}{payment.category ? ` · ${payment.category}` : ""}</span></div>
          </div>)}</div>
        </details>;
      })}</div>
    </> : <p className="vehicle-empty">{source.loaded ? "No linked Payments bills in this period. Link them from Subscriptions & bills, or widen the date filter." : "Loading…"}</p>}
  </Card>;
}
