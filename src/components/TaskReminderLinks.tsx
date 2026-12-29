import { useMemo, useState } from "react";
import { Bell, ChevronRight, ExternalLink, ListChecks, Plus, Search } from "lucide-react";
import { Badge, Button, Input, Modal, Select } from "./ui";
import type { IssueRecord, Reminder } from "../types";
import { AppLink, appHref } from "../lib/appRoute";

const dateText = (date: string) => date ? new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "No date";

/** Searchable checklist used in the task form to choose which reminders a task belongs to. */
export function ReminderLinkPicker({ reminders, value, onChange }: { reminders: Reminder[]; value: string[]; onChange: (ids: string[]) => void }) {
  const [query, setQuery] = useState("");
  const candidates = useMemo(() => reminders.filter((reminder) => reminder.kind !== "note"), [reminders]);
  const needle = query.trim().toLocaleLowerCase();
  const shown = candidates
    .filter((reminder) => !needle || `${reminder.title} ${reminder.category ?? ""}`.toLocaleLowerCase().includes(needle))
    .sort((a, b) => Number(value.includes(b.id)) - Number(value.includes(a.id)) || a.date.localeCompare(b.date));
  const orphaned = value.filter((id) => !candidates.some((reminder) => reminder.id === id)).length;
  return <div className="trl-picker">
    <div className="trl-picker-head">
      <div className="search-wrap"><Search size={14} /><Input aria-label="Search reminders to link" placeholder="Search reminders..." value={query} onChange={(event) => setQuery(event.target.value)} /></div>
      <Badge>{value.length - orphaned} linked</Badge>
    </div>
    <div className="trl-picker-list" role="group" aria-label="Reminders to link">
      {shown.length ? shown.map((reminder) => <label className={`trl-picker-row${value.includes(reminder.id) ? " is-on" : ""}`} key={reminder.id}>
        <input type="checkbox" checked={value.includes(reminder.id)} onChange={(event) => onChange(event.target.checked ? [...value, reminder.id] : value.filter((id) => id !== reminder.id))} />
        <span className="trl-picker-text"><strong>{reminder.title}</strong><small>{dateText(reminder.date)} · {reminder.category || "General"}{reminder.completed ? " · Done" : ""}</small></span>
      </label>) : <p className="trl-empty">{candidates.length ? "No reminders match the search." : "No reminders yet. Add one in Notes & reminders first."}</p>}
    </div>
  </div>;
}

/** Shows the reminders a task is linked to, with their details, inside a task card. */
export function LinkedReminderDetails({ reminders, onOpenReminder }: { reminders: Reminder[]; onOpenReminder: (reminderId: string) => void }) {
  if (!reminders.length) return null;
  return <div className="trl-linked">
    <div className="trl-linked-head"><strong><Bell size={13} /> Linked reminders ({reminders.length})</strong></div>
    {reminders.map((reminder) => <details className="trl-linked-item" key={reminder.id}>
      <summary><ChevronRight size={13} className="trl-chevron" /><span className="trl-linked-title">{reminder.title}</span><span className="trl-linked-meta">{dateText(reminder.date)}{reminder.time ? ` · ${reminder.time}` : ""}</span><Badge tone={reminder.completed ? "green" : "neutral"}>{reminder.completed ? "Done" : "Pending"}</Badge></summary>
      <div className="trl-linked-body">
        <AppLink className="trl-link" href={appHref("Notes & reminders", { id: reminder.id, mode: "view" })} onNavigate={() => onOpenReminder(reminder.id)}>Open this reminder<ExternalLink size={11} /></AppLink>
        <p className="trl-facts">{reminder.category || "General"}{reminder.repeat && reminder.repeat.unit !== "none" ? ` · repeats ${reminder.repeat.every > 1 ? `every ${reminder.repeat.every} ${({ daily: "days", weekly: "weeks", monthly: "months", yearly: "years" } as Record<string, string>)[reminder.repeat.unit]}` : reminder.repeat.unit}` : ""}</p>
        {reminder.details ? <p className="trl-details">{reminder.details}</p> : <p className="trl-details trl-empty">No additional details.</p>}
      </div>
    </details>)}
  </div>;
}

/** Popup for choosing which existing tasks belong to a reminder, with filters to find them quickly. */
export function TaskLinkPickerModal({ reminderTitle, tasks, selected, isClosed, onSave, onClose }: { reminderTitle: string; tasks: IssueRecord[]; selected: string[]; isClosed: (status: string) => boolean; onSave: (taskIds: string[]) => void; onClose: () => void }) {
  const [picked, setPicked] = useState<Set<string>>(new Set(selected));
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [kind, setKind] = useState("all");
  const [priority, setPriority] = useState("all");
  const [show, setShow] = useState<"all" | "selected" | "unselected">("all");
  const statuses = useMemo(() => [...new Set(tasks.map((task) => task.status))].sort(), [tasks]);
  const kinds = useMemo(() => [...new Set(tasks.map((task) => task.kind))].sort(), [tasks]);
  const priorities = useMemo(() => [...new Set(tasks.map((task) => task.priority))].sort(), [tasks]);
  const needle = query.trim().toLocaleLowerCase();
  const shown = tasks
    .filter((task) => !needle || `${task.title} ${task.assignedTo} ${task.assetName} ${task.description}`.toLocaleLowerCase().includes(needle))
    .filter((task) => status === "all" || (status === "__open" ? !isClosed(task.status) : status === "__done" ? isClosed(task.status) : task.status === status))
    .filter((task) => kind === "all" || task.kind === kind)
    .filter((task) => priority === "all" || task.priority === priority)
    .filter((task) => show === "all" || (show === "selected") === picked.has(task.id))
    .sort((a, b) => Number(isClosed(a.status)) - Number(isClosed(b.status)) || (a.dueDate || "9999").localeCompare(b.dueDate || "9999") || a.title.localeCompare(b.title));
  const toggle = (id: string, on: boolean) => setPicked((current) => { const next = new Set(current); if (on) next.add(id); else next.delete(id); return next; });
  const filtered = Boolean(needle) || status !== "all" || kind !== "all" || priority !== "all" || show !== "all";
  return <Modal title={`Link existing tasks · ${reminderTitle || "reminder"}`} onClose={onClose} wide className="trl-modal">
    <div className="trl-modal-filters" onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}>
      <div className="search-wrap"><Search size={14} /><Input autoFocus aria-label="Search tasks to link" placeholder="Search title, assignee, asset…" value={query} onChange={(event) => setQuery(event.target.value)} /></div>
      <Select aria-label="Filter by status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">All statuses</option><option value="__open">Open (not done)</option><option value="__done">Done / closed</option>{statuses.map((entry) => <option key={entry} value={entry}>{entry}</option>)}</Select>
      <Select aria-label="Filter by type" value={kind} onChange={(event) => setKind(event.target.value)}><option value="all">All types</option>{kinds.map((entry) => <option key={entry} value={entry}>{entry}</option>)}</Select>
      <Select aria-label="Filter by priority" value={priority} onChange={(event) => setPriority(event.target.value)}><option value="all">All priorities</option>{priorities.map((entry) => <option key={entry} value={entry}>{entry}</option>)}</Select>
      <Select aria-label="Show selected" value={show} onChange={(event) => setShow(event.target.value as typeof show)}><option value="all">Selected + not selected</option><option value="selected">Selected only</option><option value="unselected">Not selected only</option></Select>
    </div>
    <div className="trl-modal-bar"><span>{shown.length} of {tasks.length} tasks{filtered ? " match" : ""} · <strong>{picked.size} selected</strong></span>
      <span className="trl-tasks-actions"><button type="button" className="trl-link" onClick={() => setPicked((current) => new Set([...current, ...shown.map((task) => task.id)]))}>Select all shown</button><button type="button" className="trl-link" onClick={() => setPicked((current) => { const next = new Set(current); shown.forEach((task) => next.delete(task.id)); return next; })}>Clear shown</button></span></div>
    <div className="trl-picker-list trl-modal-list" role="group" aria-label="Tasks to link">
      {shown.length ? shown.map((task) => <label className={`trl-picker-row${picked.has(task.id) ? " is-on" : ""}`} key={task.id}>
        <input type="checkbox" checked={picked.has(task.id)} onChange={(event) => toggle(task.id, event.target.checked)} />
        <span className="trl-picker-text"><strong>{task.title}</strong><small>{task.kind} · {task.priority}{task.dueDate ? ` · due ${dateText(task.dueDate)}` : ""}{task.assignedTo ? ` · ${task.assignedTo}` : ""}</small></span>
        <Badge tone={isClosed(task.status) ? "green" : "neutral"}>{task.status}</Badge>
      </label>) : <p className="trl-empty">{tasks.length ? "No tasks match these filters." : "No tasks yet. Add one in Issues & maintenance first."}</p>}
    </div>
    <div className="modal-actions"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="button" onClick={() => { onSave([...picked]); onClose(); }}>Save links ({picked.size})</Button></div>
  </Modal>;
}

/** Lists the tasks linked to one reminder, with a shortcut to add another. */
export function LinkedTasksList({ reminderId, reminderTitle = "", tasks, allTasks, isClosed, onOpenTask, onOpenTasks, onAddTask, onSetLinks }: { reminderId: string; reminderTitle?: string; tasks: IssueRecord[]; allTasks?: IssueRecord[]; isClosed: (status: string) => boolean; onOpenTask: (taskId: string) => void; onOpenTasks: () => void; onAddTask?: () => void; onSetLinks?: (taskIds: string[]) => void }) {
  const [picking, setPicking] = useState(false);
  const done = tasks.filter((task) => isClosed(task.status)).length;
  return <div className="trl-tasks">
    <div className="trl-linked-head"><strong><ListChecks size={13} /> Linked tasks{tasks.length ? ` (${done} of ${tasks.length} done)` : ""}</strong>
      <span className="trl-tasks-actions">{onSetLinks && allTasks && <button type="button" className="trl-link" onClick={() => setPicking(true)}><ListChecks size={11} />Link existing tasks</button>}{onAddTask && <button type="button" className="trl-link" onClick={onAddTask}><Plus size={11} />Add new task</button>}{tasks.length > 0 && reminderId && <AppLink className="trl-link" href={appHref("Issues & maintenance", { reminder: reminderId })} onNavigate={onOpenTasks}>Open all in Tasks<ExternalLink size={11} /></AppLink>}</span></div>
    {tasks.length ? <ul>{tasks.map((task) => <li key={task.id}><AppLink className={`trl-task-link${isClosed(task.status) ? " is-done" : ""}`} href={appHref("Issues & maintenance", { id: task.id, mode: "edit" })} onNavigate={() => onOpenTask(task.id)}>{task.title}</AppLink><small>{task.kind} · {task.priority}{task.dueDate ? ` · due ${dateText(task.dueDate)}` : ""}</small><Badge tone={isClosed(task.status) ? "green" : "neutral"}>{task.status}</Badge></li>)}</ul>
      : <p className="trl-empty">No tasks are linked to this reminder yet.</p>}
    {picking && onSetLinks && allTasks && <TaskLinkPickerModal reminderTitle={reminderTitle} tasks={allTasks} selected={tasks.map((task) => task.id)} isClosed={isClosed} onSave={onSetLinks} onClose={() => setPicking(false)} />}
  </div>;
}
