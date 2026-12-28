import { useMemo, useState } from "react";
import { Bell, ChevronRight, ExternalLink, ListChecks, Plus, Search } from "lucide-react";
import { Badge, Input } from "./ui";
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

/** Lists the tasks linked to one reminder, with a shortcut to add another. */
export function LinkedTasksList({ reminderId, tasks, isClosed, onOpenTask, onOpenTasks, onAddTask }: { reminderId: string; tasks: IssueRecord[]; isClosed: (status: string) => boolean; onOpenTask: (taskId: string) => void; onOpenTasks: () => void; onAddTask: () => void }) {
  const done = tasks.filter((task) => isClosed(task.status)).length;
  return <div className="trl-tasks">
    <div className="trl-linked-head"><strong><ListChecks size={13} /> Linked tasks{tasks.length ? ` (${done} of ${tasks.length} done)` : ""}</strong>
      <span className="trl-tasks-actions"><button type="button" className="trl-link" onClick={onAddTask}><Plus size={11} />Add task</button>{tasks.length > 0 && <AppLink className="trl-link" href={appHref("Issues & maintenance", { reminder: reminderId })} onNavigate={onOpenTasks}>Open all in Tasks<ExternalLink size={11} /></AppLink>}</span></div>
    {tasks.length ? <ul>{tasks.map((task) => <li key={task.id}><AppLink className={`trl-task-link${isClosed(task.status) ? " is-done" : ""}`} href={appHref("Issues & maintenance", { id: task.id, mode: "edit" })} onNavigate={() => onOpenTask(task.id)}>{task.title}</AppLink><small>{task.kind} · {task.priority}{task.dueDate ? ` · due ${dateText(task.dueDate)}` : ""}</small><Badge tone={isClosed(task.status) ? "green" : "neutral"}>{task.status}</Badge></li>)}</ul>
      : <p className="trl-empty">No tasks are linked to this reminder yet.</p>}
  </div>;
}
