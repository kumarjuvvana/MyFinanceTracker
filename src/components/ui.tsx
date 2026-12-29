import { createContext, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Check, Filter, Grid2X2, List, Save, Table2, X } from "lucide-react";
import { activityLinkHref, isSafeActivityLink } from "../lib/data";
import type { TrackerPreferences } from "../types";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "outline" | "ghost" | "danger"; size?: "sm" | "md" };

export function Button({ variant = "primary", size = "md", className = "", ...props }: ButtonProps) {
  return <button className={`button button-${variant} button-${size} ${className}`} {...props} />;
}

export function Card({ children, className = "", ...props }: HTMLAttributes<HTMLElement>) {
  return <section className={`card ${className}`} {...props}>{children}</section>;
}

export type RecordViewMode = "grid" | "list" | "table";

type ScreenViewSettings = NonNullable<TrackerPreferences["savedScreenViews"]>[string];
const EMPTY_SCREEN_VIEW_SETTINGS: ScreenViewSettings = {};

export const ScreenViewPreferencesContext = createContext<{
  views: NonNullable<TrackerPreferences["savedScreenViews"]>;
  save: (screen: string, settings: ScreenViewSettings) => Promise<void>;
}>({
  views: {},
  save: async () => { throw new Error("Screen view preferences are unavailable."); },
});

/** Saves screen view settings to the database (same store as the "Save default" button). */
export function useScreenViewSaver() {
  return useContext(ScreenViewPreferencesContext).save;
}

export function useSavedScreenView(screen: string): ScreenViewSettings {
  return useContext(ScreenViewPreferencesContext).views[screen] ?? EMPTY_SCREEN_VIEW_SETTINGS;
}

export function SaveScreenViewButton({ screen, settings, label }: {
  screen: string;
  settings: ScreenViewSettings;
  label: string;
}) {
  const { save } = useContext(ScreenViewPreferencesContext);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const settingsKey = JSON.stringify(settings);
  useEffect(() => setSaved(false), [screen, settingsKey]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  function showFeedback(tone: "ok" | "error", text: string) {
    window.clearTimeout(timer.current);
    setFeedback({ tone, text });
    timer.current = window.setTimeout(() => setFeedback(null), tone === "ok" ? 4000 : 8000);
  }
  async function saveDefaultView() {
    if (saving) return;
    setSaving(true);
    setSaved(false);
    setFeedback(null);
    try {
      await save(screen, settings);
      setSaved(true);
      showFeedback("ok", "Default view saved. It will open like this next time.");
    } catch (caught) {
      showFeedback("error", caught instanceof Error ? caught.message : "Could not save this view. Please try again.");
    } finally {
      setSaving(false);
    }
  }
  return <span className="save-view-wrap">
    <Button type="button" size="sm" variant="outline" aria-label={`Save ${label} as default`} title={`Save ${label} as your default`} disabled={saving} onClick={() => void saveDefaultView()}>
      {saved ? <Check size={14} /> : <Save size={14} />}{saving ? "Saving…" : saved ? "Saved" : "Save default"}
    </Button>
    {feedback && <span className={`save-view-toast ${feedback.tone}`} role={feedback.tone === "error" ? "alert" : "status"}>
      {feedback.tone === "ok" ? <Check size={13} aria-hidden="true" /> : <AlertCircle size={13} aria-hidden="true" />}{feedback.text}
    </span>}
  </span>;
}

export function RecordViewToggle({ value, onChange, label, screen, settings }: {
  value: RecordViewMode;
  onChange: (value: RecordViewMode) => void;
  label: string;
  screen?: string;
  settings?: ScreenViewSettings;
}) {
  return <div className="document-view-switch" role="group" aria-label={`${label} display mode`}>
    <Button type="button" size="sm" variant={value === "grid" ? "primary" : "outline"} aria-pressed={value === "grid"} title="Grid view" onClick={() => onChange("grid")}><Grid2X2 size={14} />Grid</Button>
    <Button type="button" size="sm" variant={value === "list" ? "primary" : "outline"} aria-pressed={value === "list"} title="List view" onClick={() => onChange("list")}><List size={14} />List</Button>
    <Button type="button" size="sm" variant={value === "table" ? "primary" : "outline"} aria-pressed={value === "table"} title="Table view" onClick={() => onChange("table")}><Table2 size={14} />Table</Button>
    {screen && settings && <SaveScreenViewButton screen={screen} settings={{ ...settings, view: value }} label={`${label} filters, sorting, and display`} />}
  </div>;
}

export function Input({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`field ${className}`} {...props} />;
}

type ExternalLinkInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value"> & { value: string };

export function ExternalLinkInput({ value, ...props }: ExternalLinkInputProps) {
  const safeLink = isSafeActivityLink(value);
  return <>
    <Input {...props} type="text" inputMode="url" value={value} />
    {safeLink && <a className="external-link-preview" href={activityLinkHref(value)} target="_blank" rel="noopener noreferrer">Open link in new tab</a>}
  </>;
}

export function LinkifiedText({ children }: { children: string }) {
  const completeValue = children.trim();
  if (/^(?:[a-z]:[\\/]|\\\\|\/\/|file:\/\/)/i.test(completeValue) && isSafeActivityLink(completeValue)) {
    return <a className="linkified-text-link" href={activityLinkHref(completeValue)} target="_blank" rel="noopener noreferrer">{children}</a>;
  }

  const urlPattern = /(?:https?|ftp):\/\/[^\s<>"']+|file:\/\/\/[a-z]:\/[^\s<>"']+|[a-z]:[\\/][^\s<>"'<>|?*]+|\\\\\\\\[^\\/\s<>:"|?*]+[\\/][^\s<>:"|?*]+/gi;
  const parts: ReactNode[] = [];
  let lastIndex = 0;

  for (const match of children.matchAll(urlPattern)) {
    const rawUrl = match[0];
    const trailingPunctuation = rawUrl.match(/[),.!?;:]+$/)?.[0] ?? "";
    const url = rawUrl.slice(0, rawUrl.length - trailingPunctuation.length);
    if (!url || !isSafeActivityLink(url)) continue;

    const start = match.index ?? 0;
    if (start > lastIndex) parts.push(children.slice(lastIndex, start));
    parts.push(<a className="linkified-text-link" href={activityLinkHref(url)} target="_blank" rel="noopener noreferrer" key={`${start}-${url}`}>{url}</a>);
    if (trailingPunctuation) parts.push(trailingPunctuation);
    lastIndex = start + rawUrl.length;
  }

  if (lastIndex < children.length) parts.push(children.slice(lastIndex));
  return <>{parts.length ? parts : children}</>;
}

type DateInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange"> & {
  value: string;
  onValueChange: (value: string) => void;
};

function parseDateParts(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return { year: "", month: "", day: "" };
  return { year: match[1], month: String(Number(match[2])), day: String(Number(match[3])) };
}

function daysInMonth(year: string, month: string) {
  if (!year || !month) return 31;
  const monthNumber = Number(month);
  if (monthNumber === 2) {
    const yearNumber = Number(year);
    return yearNumber % 4 === 0 && (yearNumber % 100 !== 0 || yearNumber % 400 === 0) ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(monthNumber) ? 30 : 31;
}

function normalizeCalendarDate(value: string): string | null {
  if (!value) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return null;

  const normalizedDay = Math.min(day, daysInMonth(String(year), String(month)));
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(normalizedDay).padStart(2, "0")}`;
}

export function DateInput({ value, onValueChange, className = "", required = false, disabled = false, min, max, autoFocus = false, ...props }: DateInputProps) {
  const [mobile, setMobile] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 760px)").matches);
  const [parts, setParts] = useState(() => parseDateParts(value));

  useEffect(() => {
    const query = window.matchMedia("(max-width: 760px)");
    const updateViewport = () => setMobile(query.matches);
    updateViewport();
    query.addEventListener("change", updateViewport);
    return () => query.removeEventListener("change", updateViewport);
  }, []);

  useEffect(() => setParts(parseDateParts(value)), [value]);

  function updatePart(part: keyof typeof parts, next: string) {
    const updated = { ...parts, [part]: next };
    const maxDay = daysInMonth(updated.year, updated.month);
    if (Number(updated.day) > maxDay) updated.day = String(maxDay);
    setParts(updated);
    if (/^\d{4}$/.test(updated.year) && Number(updated.year) >= 1 && Number(updated.year) <= 9999 &&
      Number(updated.month) >= 1 && Number(updated.month) <= 12 &&
      Number(updated.day) >= 1 && Number(updated.day) <= daysInMonth(updated.year, updated.month)) {
      const nextValue = `${updated.year.padStart(4, "0")}-${updated.month.padStart(2, "0")}-${updated.day.padStart(2, "0")}`;
      if ((!min || nextValue >= min) && (!max || nextValue <= max)) onValueChange(nextValue);
    } else if (!updated.year && !updated.month && !updated.day) {
      onValueChange("");
    }
  }

  const monthLabel = props["aria-label"] || "Date";
  const mobileRequired = mobile && (required || Boolean(parts.year || parts.month || parts.day));
  function handleNativeDateChange(nextValue: string) {
    const normalizedValue = normalizeCalendarDate(nextValue);
    if (normalizedValue === null) return;
    if (!normalizedValue || ((!min || normalizedValue >= min) && (!max || normalizedValue <= max))) {
      onValueChange(normalizedValue);
    }
  }

  return <div className={`date-input ${className}`}>
    <input {...props} className="field date-input-native" type="date" value={value} autoFocus={autoFocus && !mobile} required={required && !mobile} disabled={disabled} min={min} max={max} onChange={(event) => handleNativeDateChange(event.target.value)} />
    <div className="date-input-mobile" role="group" aria-label={monthLabel}>
      <select className="field" aria-label={`${monthLabel} month`} value={parts.month} required={mobileRequired} disabled={disabled} onChange={(event) => updatePart("month", event.target.value)}>
        <option value="">Month</option>
        {Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={String(index + 1)}>{new Date(2000, index).toLocaleDateString(undefined, { month: "short" })}</option>)}
      </select>
      <select className="field" aria-label={`${monthLabel} day`} value={parts.day} required={mobileRequired} disabled={disabled} onChange={(event) => updatePart("day", event.target.value)}>
        <option value="">Day</option>
        {Array.from({ length: daysInMonth(parts.year, parts.month) }, (_, index) => <option key={index + 1} value={String(index + 1)}>{index + 1}</option>)}
      </select>
      <input className="field date-year-input" type="text" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} placeholder="YYYY" aria-label={`${monthLabel} year`} value={parts.year} required={mobileRequired} disabled={disabled} onChange={(event) => updatePart("year", event.target.value.replace(/\D/g, ""))} />
    </div>
  </div>;
}

export function Select({ className = "", ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`field ${className}`} {...props} />;
}

export function Field({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return <label className={`field-wrap ${className}`}><span className="field-label">{label}</span>{children}</label>;
}

export function EmptyState({ title, description, icon }: { title: string; description: string; icon: ReactNode }) {
  return <div className="empty-state"><div className="empty-icon">{icon}</div><p className="empty-title">{title}</p><p className="empty-copy">{description}</p></div>;
}

/** Renders dialogs on the app shell root so cards, transforms or animations around the trigger can never shift a fixed popup. */
export function DialogLayer({ children }: { children: ReactNode }) {
  const host = (typeof document !== "undefined" ? document.querySelector<HTMLElement>(".app-shell") : null) ?? (typeof document !== "undefined" ? document.body : null);
  return host ? createPortal(children, host) : <>{children}</>;
}

export function Modal({ title, onClose, children, wide = false, inline = false, fullscreen = false, className = "" }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; inline?: boolean; fullscreen?: boolean; className?: string }) {
  const inlineEditorRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (inline) inlineEditorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [inline]);

  if (inline) {
    return <section ref={inlineEditorRef} className="card inline-editor" role="region" aria-label={`Editing: ${title}`}>
      <div className="modal-head"><h2>{title}</h2><button className="icon-button" aria-label="Close inline editor" onClick={onClose}><X size={18} /></button></div>
      {children}
    </section>;
  }

  return (
    <DialogLayer>
      <div className={`modal-backdrop ${fullscreen ? "modal-backdrop-fullscreen" : ""}`} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
        <section className={`modal ${wide ? "modal-wide" : ""} ${fullscreen ? "modal-fullscreen" : ""} ${className}`} role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <div className="modal-head"><h2 id="modal-title">{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={18} /></button></div>
          {children}
        </section>
      </div>
    </DialogLayer>
  );
}

export function FilterDrawer({ children, activeCount = 0, label = "Filters", closeOnChange = true, closeOnButtonClick = true }: { children: ReactNode; activeCount?: number; label?: string; closeOnChange?: boolean; closeOnButtonClick?: boolean }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  return <>
    <Button type="button" variant="outline" className="filter-drawer-trigger" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
      <Filter size={14} />{label}{activeCount > 0 && <span className="filter-drawer-count">{activeCount}</span>}
    </Button>
    {open && <div className="filter-drawer-layer">
      <button type="button" className="filter-drawer-backdrop" aria-label="Close filters" onClick={() => setOpen(false)} />
      <aside className="filter-drawer" role="dialog" aria-modal="true" aria-label={label} onChangeCapture={(event) => {
        if (!closeOnChange) return;
        const target = event.target;
        if (target instanceof Element && target.closest("[data-multiselect]")) return;
        if (!(target instanceof HTMLElement && target.closest(".date-input-mobile"))) setOpen(false);
      }} onClickCapture={(event) => {
        if (!closeOnButtonClick) return;
        const target = event.target;
        if (target instanceof Element && target.closest("[data-multiselect]")) return;
        if (target instanceof HTMLButtonElement) setOpen(false);
      }}>
        <div className="filter-drawer-head"><h2>{label}</h2><button className="icon-button" type="button" aria-label="Close filters" onClick={() => setOpen(false)}><X size={17} /></button></div>
        <div className="filter-drawer-content">{children}</div>
      </aside>
    </div>}
  </>;
}

export function Badge({ children, tone = "neutral", className = "" }: { children: ReactNode; tone?: "neutral" | "green" | "amber" | "blue"; className?: string }) {
  return <span className={`badge badge-${tone} ${className}`}>{children}</span>;
}
