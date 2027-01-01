import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlarmClock, Bell, BellOff, CalendarHeart, Check, CheckCheck, ChevronRight, Clock, ExternalLink, Pencil, Play, Plus, Repeat, Settings2, Trash2, X } from "lucide-react";
import { Button, Field, Input, Select } from "./ui";
import type { ImportantDate, Page, Reminder } from "../types";
import { activityLinkHref, isSafeActivityLink } from "../lib/data";
import { loadImportantDates, saveImportantDates } from "../lib/importantDatesApi";
import {
  DAY_LABELS, DEFAULT_SETTINGS, INBOX_LIMIT, INTERVAL_OPTIONS, describeRecurring, dueCandidates, inQuietHours, loadNotificationState,
  recurringDue, saveNotificationState, summarizeAlerts, timeAgo,
  type Candidate, type NotificationItem, type NotificationSettings, type NotificationState, type RecurringReminder,
} from "../lib/notifications";

type Tab = "inbox" | "recurring" | "settings";

const TONE_ICON = { danger: AlarmClock, warn: Clock, info: Bell } as const;

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `n-${Date.now()}-${Math.round(Math.random() * 1e6)}`;
}

/** Message text where every web address becomes a compact, clickable link chip (the host name). */
function NotifyText({ text, inButton = false }: { text: string; inButton?: boolean }) {
  const parts = text.split(/((?:https?|ftp):\/\/[^\s<>"']+)/gi);
  return <>{parts.map((part, index) => {
    if (index % 2 === 0) return part;
    const url = part.replace(/[),.!?;:]+$/, "");
    const tail = part.slice(url.length);
    if (!isSafeActivityLink(url)) return part;
    let host = url;
    try { host = new URL(url).hostname.replace(/^www\./, ""); } catch { /* keep the raw address */ }
    const href = activityLinkHref(url);
    const chip = inButton
      ? <span key={index} role="link" tabIndex={0} className="notify-link" title={url} onClick={(event) => { event.stopPropagation(); window.open(href, "_blank", "noopener,noreferrer"); }} onKeyDown={(event) => { if (event.key === "Enter") { event.stopPropagation(); window.open(href, "_blank", "noopener,noreferrer"); } }}><ExternalLink size={10} />{host}</span>
      : <a key={index} className="notify-link" href={href} target="_blank" rel="noopener noreferrer" title={url} onClick={(event) => event.stopPropagation()}><ExternalLink size={10} />{host}</a>;
    return <span key={index}>{chip}{tail}</span>;
  })}</>;
}

function SourceIcon({ item }: { item: Pick<NotificationItem, "source" | "tone"> }) {
  if (item.source === "recurring") return <Repeat size={15} />;
  if (item.source === "important") return <CalendarHeart size={15} />;
  const Icon = TONE_ICON[item.tone];
  return <Icon size={15} />;
}

function ToastCard({ item, seconds, onClose, onSnooze, onOpen, onDone, onMute }: {
  item: NotificationItem; seconds: number; onClose: () => void; onSnooze?: () => void; onOpen: () => void; onDone?: () => void; onMute?: () => void;
}) {
  const [paused, setPaused] = useState(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!seconds || paused) return undefined;
    const timer = window.setTimeout(() => closeRef.current(), seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [seconds, paused]);
  return <div className={`notify-toast tone-${item.tone}`} role={item.tone === "danger" ? "alert" : "status"} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
    <span className="notify-toast-icon"><SourceIcon item={item} /></span>
    <div className="notify-toast-body">
      <strong>{item.title}</strong>
      <span><NotifyText text={item.message} /></span>
      <div className="notify-toast-actions">
        {onDone && <button type="button" onClick={onDone}><Check size={12} />Done</button>}
        {onSnooze && <button type="button" onClick={onSnooze}><Clock size={12} />Snooze 1h</button>}
        {onMute && <button type="button" title="Stop alerting for this item" onClick={onMute}><BellOff size={12} />Mute</button>}
        <button type="button" onClick={onOpen}>{item.sourceId === "digest" ? "Open InMails" : "Open"}<ChevronRight size={12} /></button>
      </div>
    </div>
    <button type="button" className="notify-toast-close" aria-label={`Dismiss ${item.title}`} onClick={onClose}><X size={14} /></button>
    {seconds > 0 && <i className="notify-toast-progress" style={{ animationDuration: `${seconds}s`, animationPlayState: paused ? "paused" : "running" }} />}
  </div>;
}

const BLANK_DRAFT: RecurringReminder = { id: "", title: "", message: "", everyMinutes: 60, enabled: true, startTime: "09:00", endTime: "18:00", days: [], lastFiredAt: 0 };

export function NotificationCenter({ reminders, onNavigate, onCompleteReminder, onMuteReminder }: {
  reminders: Reminder[]; onNavigate: (page: Page) => void; onCompleteReminder: (id: string) => void; onMuteReminder: (id: string) => void;
}) {
  const [state, setState] = useState<NotificationState>(loadNotificationState);
  const stateRef = useRef(state);
  const [toasts, setToasts] = useState<NotificationItem[]>([]);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("inbox");
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [draft, setDraft] = useState<RecurringReminder | null>(null);
  const [permissionNote, setPermissionNote] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [importantDates, setImportantDates] = useState<ImportantDate[]>([]);

  useEffect(() => {
    let active = true;
    const load = () => { loadImportantDates().then((result) => { if (active) { setImportantDates(result.dates); setImportantLoaded(true); } }).catch(() => undefined); };
    load();
    const timer = window.setInterval(load, 15 * 60000);
    window.addEventListener("mft-important-dates-saved", load);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("mft-important-dates-saved", load); };
  }, []);
  const [importantLoaded, setImportantLoaded] = useState(false);

  const commit = useCallback((next: NotificationState) => {
    stateRef.current = next;
    setState(next);
    saveNotificationState(next);
  }, []);

  // Drop stored pop-ups/inbox entries for notes or dates that are not opted in to Alerts (saved in the database).
  useEffect(() => {
    const optedReminders = new Set(reminders.filter((entry) => entry.alerts === true && !entry.completed).map((entry) => entry.id));
    const optedDates = new Set(importantDates.filter((entry) => entry.alerts === true).map((entry) => entry.id));
    const stale = (item: NotificationItem) => (item.source === "reminder" && reminders.length > 0 && !optedReminders.has(item.sourceId)) || (item.source === "important" && importantLoaded && !optedDates.has(item.sourceId));
    const current = stateRef.current;
    if (current.inbox.some(stale)) commit({ ...current, inbox: current.inbox.filter((item) => !stale(item)) });
    setToasts((existing) => existing.some(stale) ? existing.filter((item) => !stale(item)) : existing);
  }, [reminders, importantDates, importantLoaded, commit]);

  const raise = useCallback((candidates: Candidate[], recurring: RecurringReminder[]) => {
    const current = stateRef.current;
    const ts = Date.now();
    const items: NotificationItem[] = candidates.map((candidate) => ({ id: newId(), ...candidate, createdAt: ts, read: false }));
    const keys = new Set(items.map((item) => item.key));
    const lastShown = { ...current.lastShown };
    items.forEach((item) => { lastShown[item.key] = ts; });
    const inbox = [...items, ...current.inbox.filter((entry) => !keys.has(entry.key))].slice(0, INBOX_LIMIT);
    commit({ ...current, recurring, inbox, lastShown });
    if (current.settings.toasts) {
      const popups = items.filter((item) => item.source !== "system");
      // A burst of alerts becomes one summary popup instead of a stack of cards; every item is still kept in InMails.
      if (current.settings.groupToasts && popups.length > current.settings.maxVisible) {
        const summary: NotificationItem = {
          id: newId(), key: `digest:${ts}`, source: "system", sourceId: "digest", title: `${popups.length} alerts need your attention`,
          message: summarizeAlerts(popups), tone: popups.some((item) => item.tone === "danger") ? "danger" : popups.some((item) => item.tone === "warn") ? "warn" : "info",
          createdAt: ts, read: true,
        };
        const rest = items.filter((item) => item.source === "system");
        setToasts((existing) => [summary, ...rest, ...existing.filter((entry) => !keys.has(entry.key) && entry.sourceId !== "digest")]);
      } else {
        setToasts((existing) => [...items, ...existing.filter((entry) => !keys.has(entry.key))]);
      }
    }
    if (current.settings.desktop && typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) {
      items.slice(0, 3).forEach((item) => { try { new Notification(item.title, { body: item.message }); } catch { /* ignored */ } });
    }
  }, [commit]);

  const tick = useCallback(() => {
    const current = stateRef.current;
    const date = new Date();
    const ts = date.getTime();
    setNow(ts);
    if (inQuietHours(current.settings, date)) return;
    const fresh: Candidate[] = [];
    const every = current.settings.digestMinutes * 60000;
    for (const candidate of dueCandidates(reminders, importantDates, current.settings, date, current.recurring)) {
      if ((current.snoozed[candidate.key] ?? 0) > ts) continue;
      const last = current.lastShown[candidate.key];
      const gap = candidate.repeatMinutes ? candidate.repeatMinutes * 60000 : every;
      if (last === undefined || (gap > 0 && ts - last >= gap)) fresh.push(candidate);
    }
    let recurring = current.recurring;
    if (current.settings.sources.recurring) {
      recurring = current.recurring.map((entry) => {
        if (!recurringDue(entry, date) || (current.snoozed[`recurring:${entry.id}`] ?? 0) > ts) return entry;
        fresh.push({ key: `recurring:${entry.id}`, source: "recurring", sourceId: entry.id, title: entry.title, message: entry.message || "Scheduled reminder", tone: "info" });
        return { ...entry, lastFiredAt: ts };
      });
    }
    if (fresh.length) raise(fresh, recurring);
  }, [reminders, importantDates, raise]);

  useEffect(() => {
    const first = window.setTimeout(tick, 1500);
    const timer = window.setInterval(tick, 30000);
    const onVisible = () => { if (!document.hidden) tick(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearTimeout(first); window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [tick]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const unread = state.inbox.filter((item) => !item.read).length;
  const settings = state.settings;
  const visible = toasts.slice(0, settings.maxVisible);
  const hidden = toasts.length - visible.length;
  const portalTarget = typeof document === "undefined" ? null : (document.querySelector(".app-shell") ?? document.body);

  function patchSettings(patch: Partial<NotificationSettings>) { commit({ ...stateRef.current, settings: { ...stateRef.current.settings, ...patch } }); }
  function markRead(id: string) { commit({ ...stateRef.current, inbox: stateRef.current.inbox.map((entry) => entry.id === id ? { ...entry, read: true } : entry) }); }
  function closeToast(item: NotificationItem) { setToasts((existing) => existing.filter((entry) => entry.id !== item.id)); markRead(item.id); }
  function snooze(item: NotificationItem, minutes: number) {
    commit({ ...stateRef.current, snoozed: { ...stateRef.current.snoozed, [item.key]: Date.now() + minutes * 60000 } });
    closeToast(item);
  }
  function openItem(item: NotificationItem) {
    closeToast(item);
    if (item.source === "reminder") onNavigate("Notes & reminders");
    else if (item.source === "important") onNavigate("Important dates");
    else if (item.source === "recurring") { setTab("recurring"); setOpen(true); }
    else { setTab("inbox"); setOpen(true); }
  }
  // Mute = turn this item's alert switch off (the note / date / recurring reminder stays, it just stops alerting).
  async function mute(item: NotificationItem) {
    if (item.source === "reminder") onMuteReminder(item.sourceId);
    else if (item.source === "recurring") patchRecurring(item.sourceId, { enabled: false });
    else if (item.source === "important") {
      try {
        const latest = await loadImportantDates();
        const revision = await saveImportantDates(latest.dates.map((entry) => entry.id === item.sourceId ? { ...entry, alerts: false } : entry), latest.categories, latest.feelings, latest.revision);
        void revision;
        setImportantDates(latest.dates.map((entry) => entry.id === item.sourceId ? { ...entry, alerts: false } : entry));
        window.dispatchEvent(new Event("mft-important-dates-saved"));
      } catch { return; }
    }
    commit({ ...stateRef.current, inbox: stateRef.current.inbox.filter((entry) => entry.sourceId !== item.sourceId || entry.source !== item.source) });
    closeToast(item);
  }
  function done(item: NotificationItem) { onCompleteReminder(item.sourceId); closeToast(item); }
  function removeFromInbox(id: string) { commit({ ...stateRef.current, inbox: stateRef.current.inbox.filter((entry) => entry.id !== id) }); setToasts((existing) => existing.filter((entry) => entry.id !== id)); }
  function markAllRead() { commit({ ...stateRef.current, inbox: stateRef.current.inbox.map((entry) => ({ ...entry, read: true })) }); setToasts([]); }
  function clearInbox() { commit({ ...stateRef.current, inbox: [] }); setToasts([]); }
  function testNotification() {
    raise([{ key: `system:test:${Date.now()}`, source: "system", sourceId: "test", title: "Test notification", message: "Toasts appear here over the app and are kept in InMails.", tone: "info" }], stateRef.current.recurring);
  }
  function saveDraft() {
    if (!draft || !draft.title.trim()) return;
    const entry: RecurringReminder = { ...draft, id: draft.id || newId(), title: draft.title.trim(), lastFiredAt: draft.id ? draft.lastFiredAt : Date.now() };
    const exists = stateRef.current.recurring.some((item) => item.id === entry.id);
    commit({ ...stateRef.current, recurring: exists ? stateRef.current.recurring.map((item) => item.id === entry.id ? entry : item) : [entry, ...stateRef.current.recurring] });
    setDraft(null);
  }
  function patchRecurring(id: string, patch: Partial<RecurringReminder>) {
    commit({ ...stateRef.current, recurring: stateRef.current.recurring.map((item) => item.id === id ? { ...item, ...patch } : item) });
  }
  function fireRecurringNow(entry: RecurringReminder) {
    raise([{ key: `recurring:${entry.id}`, source: "recurring", sourceId: entry.id, title: entry.title, message: entry.message || "Scheduled reminder", tone: "info" }],
      stateRef.current.recurring.map((item) => item.id === entry.id ? { ...item, lastFiredAt: Date.now() } : item));
  }
  async function toggleDesktop(enabled: boolean) {
    if (!enabled) { patchSettings({ desktop: false }); setPermissionNote(""); return; }
    if (typeof Notification === "undefined") { setPermissionNote("This browser does not support desktop notifications."); return; }
    const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    if (permission === "granted") { patchSettings({ desktop: true }); setPermissionNote("Desktop notifications appear only while this tab is in the background."); }
    else setPermissionNote("Permission was not granted. Allow notifications for this site in your browser settings.");
  }

  const inbox = useMemo(() => state.inbox.filter((item) => !onlyUnread || !item.read), [state.inbox, onlyUnread]);

  const drawer = open && portalTarget ? createPortal(<>
    <button type="button" className="notify-scrim" aria-label="Close notifications" onClick={() => setOpen(false)} />
    <aside className="notify-drawer" role="dialog" aria-label="Notification centre">
      <header className="notify-drawer-head">
        <div><h2>Notifications</h2><p>{unread ? `${unread} unread` : "All caught up"} · saved on this device</p></div>
        <button type="button" className="notify-icon-button" aria-label="Close" onClick={() => setOpen(false)}><X size={16} /></button>
      </header>
      <nav className="notify-tabs" aria-label="Notification sections">
        <button type="button" className={tab === "inbox" ? "is-active" : ""} onClick={() => setTab("inbox")}><Bell size={13} />InMails{unread > 0 && <b>{unread}</b>}</button>
        <button type="button" className={tab === "recurring" ? "is-active" : ""} onClick={() => setTab("recurring")}><Repeat size={13} />Recurring<b>{state.recurring.length}</b></button>
        <button type="button" className={tab === "settings" ? "is-active" : ""} onClick={() => setTab("settings")}><Settings2 size={13} />Settings</button>
      </nav>
      <div className="notify-drawer-body">
        {tab === "inbox" && <>
          <div className="notify-bar">
            <label className="notify-check"><input type="checkbox" checked={onlyUnread} onChange={(event) => setOnlyUnread(event.target.checked)} />Unread only</label>
            <span><Button type="button" size="sm" variant="ghost" onClick={markAllRead} disabled={!unread}><CheckCheck size={13} />Mark all read</Button><Button type="button" size="sm" variant="ghost" onClick={clearInbox} disabled={!state.inbox.length}><Trash2 size={13} />Clear</Button></span>
          </div>
          {inbox.length ? <ul className="notify-list">{inbox.map((item) => <li key={item.id} className={`notify-row tone-${item.tone}${item.read ? "" : " is-unread"}`}>
            <span className="notify-row-icon"><SourceIcon item={item} /></span>
            <button type="button" className="notify-row-main" onClick={() => { markRead(item.id); if (item.source === "reminder") { setOpen(false); onNavigate("Notes & reminders"); } else if (item.source === "important") { setOpen(false); onNavigate("Important dates"); } else setTab("recurring"); }}>
              <strong>{item.title}</strong><span><NotifyText text={item.message} inButton /></span><em>{timeAgo(item.createdAt, now)}</em>
            </button>
            <button type="button" className="notify-icon-button" aria-label={`Remove ${item.title}`} onClick={() => removeFromInbox(item.id)}><X size={13} /></button>
          </li>)}</ul>
            : <div className="notify-empty"><BellOff size={22} /><strong>{onlyUnread ? "No unread notifications" : "No notifications yet"}</strong><span>Due reminders, important dates and your recurring reminders show up here.</span></div>}
        </>}

        {tab === "recurring" && <>
          {!draft && <div className="notify-bar"><span className="notify-hint">Repeat a message at a regular interval while the app is open.</span><Button type="button" size="sm" variant="primary" onClick={() => setDraft({ ...BLANK_DRAFT })}><Plus size={13} />New</Button></div>}
          {draft && <form className="notify-form" onSubmit={(event) => { event.preventDefault(); saveDraft(); }}>
            <Field label="Title"><Input autoFocus aria-label="Recurring reminder title" placeholder="e.g. Drink water" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></Field>
            <Field label="Message (optional)"><Input aria-label="Recurring reminder message" placeholder="Short note shown in the popup" value={draft.message} onChange={(event) => setDraft({ ...draft, message: event.target.value })} /></Field>
            <div className="notify-form-row">
              <Field label="Repeat"><Select aria-label="Repeat interval" value={draft.everyMinutes} onChange={(event) => setDraft({ ...draft, everyMinutes: Number(event.target.value) })}>{INTERVAL_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</Select></Field>
              <Field label="From"><Input type="time" aria-label="Active from" value={draft.startTime} onChange={(event) => setDraft({ ...draft, startTime: event.target.value || "00:00" })} /></Field>
              <Field label="Until"><Input type="time" aria-label="Active until" value={draft.endTime} onChange={(event) => setDraft({ ...draft, endTime: event.target.value || "23:59" })} /></Field>
            </div>
            <div className="notify-days" role="group" aria-label="Days of the week">{DAY_LABELS.map((label, index) => <button key={label} type="button" aria-pressed={draft.days.includes(index)} className={draft.days.includes(index) ? "is-on" : ""} onClick={() => setDraft({ ...draft, days: draft.days.includes(index) ? draft.days.filter((day) => day !== index) : [...draft.days, index].sort() })}>{label}</button>)}<span className="notify-hint">{draft.days.length ? "" : "Every day"}</span></div>
            <div className="notify-form-actions"><Button type="submit" size="sm" variant="primary" disabled={!draft.title.trim()}>{draft.id ? "Save changes" : "Add reminder"}</Button><Button type="button" size="sm" variant="outline" onClick={() => setDraft(null)}>Cancel</Button></div>
          </form>}
          {state.recurring.length ? <ul className="notify-list">{state.recurring.map((entry) => <li key={entry.id} className={`notify-row${entry.enabled ? "" : " is-off"}`}>
            <span className="notify-row-icon"><Repeat size={15} /></span>
            <div className="notify-row-main static"><strong>{entry.title}</strong><span>{describeRecurring(entry)}</span>{entry.message && <em><NotifyText text={entry.message} /></em>}</div>
            <div className="notify-row-actions">
              <label className="notify-switch" title={entry.enabled ? "Turn off" : "Turn on"}><input type="checkbox" role="switch" aria-label={`${entry.title} enabled`} checked={entry.enabled} onChange={(event) => patchRecurring(entry.id, { enabled: event.target.checked })} /><i /></label>
              <button type="button" className="notify-icon-button" aria-label={`Test ${entry.title}`} title="Show now" onClick={() => fireRecurringNow(entry)}><Play size={13} /></button>
              <button type="button" className="notify-icon-button" aria-label={`Edit ${entry.title}`} title="Edit" onClick={() => setDraft(entry)}><Pencil size={13} /></button>
              <button type="button" className="notify-icon-button" aria-label={`Delete ${entry.title}`} title="Delete" onClick={() => commit({ ...stateRef.current, recurring: stateRef.current.recurring.filter((item) => item.id !== entry.id) })}><Trash2 size={13} /></button>
            </div>
          </li>)}</ul> : !draft && <div className="notify-empty"><Repeat size={22} /><strong>No recurring reminders</strong><span>Add one for habits like water, stretching or posture checks.</span></div>}
        </>}

        {tab === "settings" && <div className="notify-settings">
          <label className="notify-setting"><span><strong>Popup toasts</strong><em>Show notifications over the app. Off keeps them in InMails only.</em></span><input type="checkbox" role="switch" checked={settings.toasts} onChange={(event) => patchSettings({ toasts: event.target.checked })} /></label>
          <div className="notify-form-row">
            <Field label="Repeat due items"><Select aria-label="Repeat due items" value={settings.digestMinutes} onChange={(event) => patchSettings({ digestMinutes: Number(event.target.value) })}><option value={0}>Only once</option><option value={15}>Every 15 minutes</option><option value={30}>Every 30 minutes</option><option value={60}>Every hour</option><option value={120}>Every 2 hours</option><option value={240}>Every 4 hours</option></Select></Field>
            <Field label="Toast stays"><Select aria-label="Toast duration" value={settings.toastSeconds} onChange={(event) => patchSettings({ toastSeconds: Number(event.target.value) })}><option value={5}>5 seconds</option><option value={8}>8 seconds</option><option value={15}>15 seconds</option><option value={30}>30 seconds</option><option value={0}>Until dismissed</option></Select></Field>
          </div>
          <div className="notify-form-row">
            <Field label="Visible at once"><Select aria-label="Visible toasts" value={settings.maxVisible} onChange={(event) => patchSettings({ maxVisible: Number(event.target.value) })}>{[1, 2, 3, 4, 5].map((count) => <option key={count} value={count}>{count}</option>)}</Select></Field>
            <Field label="Position"><Select aria-label="Toast position" value={settings.position} onChange={(event) => patchSettings({ position: event.target.value === "top-right" ? "top-right" : "bottom-right" })}><option value="bottom-right">Bottom right</option><option value="top-right">Top right</option></Select></Field>
          </div>
          <div className="notify-form-row">
            <Field label="Stop alerting after"><Select aria-label="Stop alerting for overdue notes after" value={settings.maxOverdueDays} onChange={(event) => patchSettings({ maxOverdueDays: Number(event.target.value) })}><option value={3}>3 days overdue</option><option value={7}>7 days overdue</option><option value={14}>14 days overdue</option><option value={30}>30 days overdue</option><option value={60}>60 days overdue</option><option value={0}>Never stop</option></Select></Field>
          </div>
          <label className="notify-setting"><span><strong>One summary popup for a burst</strong><em>When several alerts arrive together, show a single summary popup. Every alert is still kept in InMails.</em></span><input type="checkbox" role="switch" checked={settings.groupToasts} onChange={(event) => patchSettings({ groupToasts: event.target.checked })} /></label>
          <p className="notify-group-title">What to notify about</p>
          <label className="notify-setting"><span><strong>Notes &amp; reminders</strong><em>Only notes with “Show as alert popup” on: overdue (up to the limit below), due today and due tomorrow.</em></span><input type="checkbox" role="switch" checked={settings.sources.reminders} onChange={(event) => patchSettings({ sources: { ...settings.sources, reminders: event.target.checked } })} /></label>
          <label className="notify-setting"><span><strong>Important dates</strong><em>Only dates with “Show as alert popup” on, from 3 days before.</em></span><input type="checkbox" role="switch" checked={settings.sources.importantDates} onChange={(event) => patchSettings({ sources: { ...settings.sources, importantDates: event.target.checked } })} /></label>
          <label className="notify-setting"><span><strong>Recurring reminders</strong><em>The repeating messages you created.</em></span><input type="checkbox" role="switch" checked={settings.sources.recurring} onChange={(event) => patchSettings({ sources: { ...settings.sources, recurring: event.target.checked } })} /></label>
          <p className="notify-group-title">Quiet hours</p>
          <label className="notify-setting"><span><strong>Pause notifications</strong><em>Nothing pops up in this window; it resumes afterwards.</em></span><input type="checkbox" role="switch" checked={settings.quietEnabled} onChange={(event) => patchSettings({ quietEnabled: event.target.checked })} /></label>
          {settings.quietEnabled && <div className="notify-form-row"><Field label="From"><Input type="time" aria-label="Quiet from" value={settings.quietFrom} onChange={(event) => patchSettings({ quietFrom: event.target.value || "22:00" })} /></Field><Field label="Until"><Input type="time" aria-label="Quiet until" value={settings.quietTo} onChange={(event) => patchSettings({ quietTo: event.target.value || "07:00" })} /></Field></div>}
          <label className="notify-setting"><span><strong>Desktop notifications</strong><em>Also notify when this tab is in the background.</em></span><input type="checkbox" role="switch" checked={settings.desktop} onChange={(event) => void toggleDesktop(event.target.checked)} /></label>
          {permissionNote && <p className="notify-hint" role="status">{permissionNote}</p>}
          <div className="notify-form-actions"><Button type="button" size="sm" variant="outline" onClick={testNotification}><Bell size={13} />Send test</Button><Button type="button" size="sm" variant="ghost" onClick={() => commit({ ...stateRef.current, settings: DEFAULT_SETTINGS })}>Reset to defaults</Button></div>
          <p className="notify-hint">Notifications work while the app is open in a browser tab. Settings and InMails are stored on this device.</p>
        </div>}
      </div>
    </aside>
  </>, portalTarget) : null;

  const toastLayer = portalTarget ? createPortal(
    <div className={`notify-toasts ${settings.position}`} role="region" aria-label="Notifications" aria-live="polite">
      {visible.map((item) => <ToastCard key={item.id} item={item} seconds={settings.toastSeconds} onClose={() => closeToast(item)} onSnooze={item.sourceId === "digest" ? undefined : () => snooze(item, 60)} onOpen={() => openItem(item)} onDone={item.source === "reminder" ? () => done(item) : undefined} onMute={item.source === "reminder" || item.source === "important" || item.source === "recurring" ? () => void mute(item) : undefined} />)}
      {hidden > 0 && <button type="button" className="notify-more" onClick={() => { setTab("inbox"); setOpen(true); }}>+{hidden} more notification{hidden === 1 ? "" : "s"}</button>}
    </div>, portalTarget) : null;

  return <>
    <button className="theme-toggle notify-bell" type="button" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} aria-expanded={open} title="Notifications and reminders" onClick={() => setOpen((value) => !value)}>
      <Bell size={15} />{unread > 0 && <span className="notify-badge" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>}<span>Alerts</span>
    </button>
    {drawer}
    {toastLayer}
  </>;
}
