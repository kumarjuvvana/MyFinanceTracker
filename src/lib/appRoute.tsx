import { useEffect, useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent, type ReactNode } from "react";

/**
 * Real, shareable addresses for screens and records.
 *   ?page=Notes%20%26%20reminders                         -> a screen
 *   ?page=Notes%20%26%20reminders&open=<id>&mode=view      -> that record's view popup
 *   ?page=Issues%20%26%20maintenance&reminder=<id>         -> tasks filtered to one reminder
 * Links are plain anchors, so Ctrl/Cmd/middle-click opens them in a new tab.
 */
export type RecordMode = "view" | "edit";
export interface DeepLink { page: string; id: string | null; mode: RecordMode; reminder: string | null }

export function appHref(page: string, options: { section?: string; id?: string; mode?: RecordMode; reminder?: string } = {}): string {
  const params = new URLSearchParams({ page });
  if (options.section && options.section !== "overview") params.set("section", options.section);
  if (options.id) { params.set("open", options.id); params.set("mode", options.mode ?? "view"); }
  if (options.reminder) params.set("reminder", options.reminder);
  return `${window.location.pathname}?${params.toString()}`;
}

function readDeepLink(): DeepLink | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const page = params.get("page");
  const id = params.get("open");
  const reminder = params.get("reminder");
  if (!page || (!id && !reminder)) return null;
  return { page, id: id && id.length <= 160 ? id : null, mode: params.get("mode") === "edit" ? "edit" : "view", reminder: reminder && reminder.length <= 160 ? reminder : null };
}

let current: DeepLink | null = readDeepLink();
const listeners = new Set<() => void>();
function emit() { listeners.forEach((listener) => listener()); }

/** Re-reads the record address from the browser URL (called on navigation and Back/Forward). */
export function syncDeepLinkFromUrl() { current = readDeepLink(); emit(); }

/** Marks the address as handled so a refresh does not reopen the record. */
export function consumeDeepLink() {
  if (!current) return;
  current = null;
  const params = new URLSearchParams(window.location.search);
  params.delete("open"); params.delete("mode"); params.delete("reminder");
  window.history.replaceState(window.history.state, "", `${window.location.pathname}?${params.toString()}`);
  emit();
}

export function useDeepLink(page: string): DeepLink | null {
  const link = useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => current, () => null);
  return link && link.page === page ? link : null;
}

/** Opens the record named in the address (once) on the screen that owns it. */
export function useDeepLinkedRecord<T extends { id: string }>(page: string, records: T[], open: (record: T, mode: RecordMode) => void) {
  const link = useDeepLink(page);
  useEffect(() => {
    if (!link?.id) return;
    const record = records.find((entry) => entry.id === link.id);
    if (record) open(record, link.mode);
    if (record || records.length > 0) consumeDeepLink();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link, records]);
}

export function isPlainLeftClick(event: MouseEvent<HTMLElement>) {
  return !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/** An anchor that navigates inside the app on a normal click and opens a new tab on Ctrl/Cmd/middle-click. */
export function AppLink({ href, onNavigate, children, ...rest }: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "onClick"> & { href: string; onNavigate: () => void; children: ReactNode }) {
  return <a {...rest} href={href} onClick={(event) => { if (!isPlainLeftClick(event)) return; event.preventDefault(); onNavigate(); }}>{children}</a>;
}
