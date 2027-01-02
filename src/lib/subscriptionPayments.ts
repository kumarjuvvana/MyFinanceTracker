import { useEffect, useSyncExternalStore } from "react";
import { loadFinanceSourceDataset } from "./externalFinanceSource";

/** A bill read live from the separate Payments database. It is shown, never copied or added to totals. */
export interface SourcePayment {
  id: string;
  date: string;
  amount: number;
  currency: string;
  category: string;
  payee: string;
  traderName: string;
  method: string;
  status: string;
  notes: string;
}

interface Snapshot { payments: SourcePayment[]; loaded: boolean; loading: boolean; error: string }

let snapshot: Snapshot = { payments: [], loaded: false, loading: false, error: "" };
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function publish(next: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...next };
  listeners.forEach((listener) => listener());
}

const text = (value: unknown) => typeof value === "string" ? value : typeof value === "number" ? String(value) : "";

function toPayment(record: Record<string, unknown>): SourcePayment | null {
  const id = text(record.id);
  const date = text(record.date).slice(0, 10);
  const amount = Number(record.amount);
  if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(amount)) return null;
  return {
    id, date, amount,
    currency: text(record.currency) || "INR",
    category: text(record.category),
    payee: text(record.payee),
    traderName: text(record.traderName),
    method: text(record.method),
    status: text(record.status),
    notes: text(record.notes),
  };
}

export function reloadSourcePayments(): Promise<void> {
  if (!inflight) {
    publish({ loading: true });
    inflight = loadFinanceSourceDataset("payments", "", "", new AbortController().signal)
      .then((records) => publish({
        payments: records.map(toPayment).filter((payment): payment is SourcePayment => payment !== null).sort((a, b) => b.date.localeCompare(a.date)),
        loaded: true, loading: false, error: "",
      }))
      .catch((caught: unknown) => publish({ loaded: true, loading: false, error: caught instanceof Error ? caught.message : "Could not load the Payments database." }))
      .finally(() => { inflight = null; });
  }
  return inflight;
}

export function useSourcePayments() {
  const current = useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => snapshot, () => snapshot);
  useEffect(() => { if (!snapshot.loaded && !snapshot.loading) void reloadSourcePayments(); }, []);
  return current;
}

const STOP_WORDS = new Set([
  "renewal", "recharge", "bill", "bills", "account", "connection", "subscription", "subscriptions", "monthly", "yearly", "annual",
  "business", "premium", "service", "services", "payment", "payments", "the", "and", "for", "plan", "mobile", "prepaid", "postpaid",
]);

const tokens = (value: string) => value.toLocaleLowerCase().split(/[^a-z0-9]+/).filter((token) => token.length >= 3 && !STOP_WORDS.has(token));

/** Payments whose payee, trader or category mention a distinctive word from the service's name or provider. */
export function suggestPayments(account: { name: string; provider: string }, payments: SourcePayment[], linkedPaymentIds: Set<string>): SourcePayment[] {
  const wanted = new Set([...tokens(account.name), ...tokens(account.provider)]);
  if (!wanted.size) return [];
  return payments.filter((payment) => {
    if (linkedPaymentIds.has(payment.id)) return false;
    const haystack = new Set(tokens(`${payment.payee} ${payment.traderName} ${payment.category}`));
    for (const token of wanted) if (haystack.has(token)) return true;
    return false;
  });
}

export const paymentLabel = (payment: SourcePayment) => payment.payee || payment.traderName || payment.category || "Payment";
