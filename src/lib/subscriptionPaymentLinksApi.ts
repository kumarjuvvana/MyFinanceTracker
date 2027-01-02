import { useEffect, useSyncExternalStore } from "react";

/** Links between services in Subscriptions & bills and bills in the separate Payments database (subscription_payment_links table). */
export interface SubscriptionPaymentLink { subscriptionId: string; paymentId: string }

interface Snapshot { links: SubscriptionPaymentLink[]; loaded: boolean; error: string }

let snapshot: Snapshot = { links: [], loaded: false, error: "" };
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function publish(next: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...next };
  listeners.forEach((listener) => listener());
}

async function request(init?: RequestInit): Promise<SubscriptionPaymentLink[]> {
  const response = await fetch("/api/subscription-payment-links", {
    ...init,
    headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}) },
    cache: "no-store",
    credentials: "same-origin",
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
      ? body.error : `Payment links request failed (${response.status}).`;
    throw new Error(message);
  }
  if (typeof body !== "object" || body === null || !("links" in body) || !Array.isArray(body.links)) {
    throw new Error("The server returned an invalid payment links response.");
  }
  return (body.links as unknown[]).filter((entry): entry is SubscriptionPaymentLink =>
    typeof entry === "object" && entry !== null && "subscriptionId" in entry && "paymentId" in entry &&
    typeof entry.subscriptionId === "string" && typeof entry.paymentId === "string");
}

export function reloadSubscriptionPaymentLinks(): Promise<void> {
  if (!loading) {
    loading = request().then((links) => publish({ links, loaded: true, error: "" }))
      .catch((caught: unknown) => publish({ loaded: true, error: caught instanceof Error ? caught.message : "Could not load payment links." }))
      .finally(() => { loading = null; });
  }
  return loading;
}

/** Adds payments to one service (a payment belongs to one service only). Returns an error message, or "" on success. */
export async function linkPaymentsToSubscription(subscriptionId: string, paymentIds: string[]): Promise<string> {
  const previous = snapshot.links;
  const unique = [...new Set(paymentIds)];
  publish({ links: [...previous.filter((link) => !unique.includes(link.paymentId)), ...unique.map((paymentId) => ({ subscriptionId, paymentId }))] });
  try {
    const links = await request({ method: "POST", body: JSON.stringify({ action: "setSubscriptionPayments", subscriptionId, paymentIds: unique }) });
    publish({ links, error: "" });
    return "";
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : "Could not save the payment links.";
    publish({ links: previous, error: message });
    return message;
  }
}

export async function unlinkPayments(paymentIds: string[]): Promise<string> {
  const previous = snapshot.links;
  publish({ links: previous.filter((link) => !paymentIds.includes(link.paymentId)) });
  try {
    const links = await request({ method: "POST", body: JSON.stringify({ action: "unlinkPayments", paymentIds }) });
    publish({ links, error: "" });
    return "";
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : "Could not remove the payment links.";
    publish({ links: previous, error: message });
    return message;
  }
}

export function useSubscriptionPaymentLinks() {
  const current = useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => snapshot, () => snapshot);
  useEffect(() => { if (!snapshot.loaded) void reloadSubscriptionPaymentLinks(); }, []);
  return current;
}
