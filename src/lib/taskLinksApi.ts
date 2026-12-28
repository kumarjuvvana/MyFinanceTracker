import { useEffect, useSyncExternalStore } from "react";

/** Links between tasks (Issues & maintenance records) and reminders, stored in the task_reminder_links table. */
export interface TaskReminderLink { taskId: string; reminderId: string }

interface Snapshot { links: TaskReminderLink[]; loaded: boolean; error: string }

let snapshot: Snapshot = { links: [], loaded: false, error: "" };
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function publish(next: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...next };
  listeners.forEach((listener) => listener());
}

async function request(init?: RequestInit): Promise<TaskReminderLink[]> {
  const response = await fetch("/api/task-links", {
    ...init,
    headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}) },
    cache: "no-store",
    credentials: "same-origin",
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
      ? body.error : `Task links request failed (${response.status}).`;
    throw new Error(message);
  }
  if (typeof body !== "object" || body === null || !("links" in body) || !Array.isArray(body.links)) {
    throw new Error("The server returned an invalid task links response.");
  }
  return (body.links as unknown[]).filter((entry): entry is TaskReminderLink =>
    typeof entry === "object" && entry !== null && "taskId" in entry && "reminderId" in entry &&
    typeof entry.taskId === "string" && typeof entry.reminderId === "string");
}

export function reloadTaskLinks(): Promise<void> {
  if (!loading) {
    loading = request().then((links) => publish({ links, loaded: true, error: "" }))
      .catch((caught: unknown) => publish({ loaded: true, error: caught instanceof Error ? caught.message : "Could not load task links." }))
      .finally(() => { loading = null; });
  }
  return loading;
}

/** Replaces the reminders linked to one task. Returns an error message, or "" on success. */
export async function setTaskReminderLinks(taskId: string, reminderIds: string[]): Promise<string> {
  const previous = snapshot.links;
  const unique = [...new Set(reminderIds)];
  publish({ links: [...previous.filter((link) => link.taskId !== taskId), ...unique.map((reminderId) => ({ taskId, reminderId }))] });
  try {
    const links = await request({ method: "POST", body: JSON.stringify({ action: "setTaskLinks", taskId, reminderIds: unique }) });
    publish({ links, error: "" });
    return "";
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : "Could not save the task links.";
    publish({ links: previous, error: message });
    return message;
  }
}

export function useTaskLinks() {
  const current = useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => snapshot, () => snapshot);
  useEffect(() => { if (!snapshot.loaded) void reloadTaskLinks(); }, []);
  return current;
}

export const reminderIdsForTask = (links: TaskReminderLink[], taskId: string) => links.filter((link) => link.taskId === taskId).map((link) => link.reminderId);
export const taskIdsForReminder = (links: TaskReminderLink[], reminderId: string) => links.filter((link) => link.reminderId === reminderId).map((link) => link.taskId);
