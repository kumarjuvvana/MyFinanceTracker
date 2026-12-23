export type TrackerUnit = "percent" | "score" | "count";
export type TrackerStatus = "active" | "achieved" | "paused";

export interface StudentTracker {
  id: string;
  studentId: string;
  name: string;
  description: string;
  unit: TrackerUnit;
  targetValue: number | null;
  higherIsBetter: boolean;
  status: TrackerStatus;
  startDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudentTrackerEntry {
  id: string;
  trackerId: string;
  entryDate: string;
  value: number | null;
  changeSummary: string;
  noteId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StudentTrackerLink { noteId: string; trackerId: string }
export interface StudentTrackingData { trackers: StudentTracker[]; entries: StudentTrackerEntry[]; links: StudentTrackerLink[] }

export type TrackerDraft = Omit<StudentTracker, "id" | "createdAt" | "updatedAt"> & { id?: string };
export type EntryDraft = Omit<StudentTrackerEntry, "id" | "createdAt" | "updatedAt"> & { id?: string };

async function request(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(path, {
    ...init,
    headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}) },
    cache: "no-store",
    credentials: "same-origin",
  });
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Non-JSON error bodies fall back to the status message below.
  }
  if (!response.ok) {
    const message = typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
      ? body.error : `Progress tracking request failed (${response.status}).`;
    throw new Error(message);
  }
  return body;
}

const post = (payload: Record<string, unknown>) => request("/api/student-trackers", { method: "POST", body: JSON.stringify(payload) });

export async function loadStudentTracking(studentId: string): Promise<StudentTrackingData> {
  const value = await request(`/api/student-trackers?studentId=${encodeURIComponent(studentId)}`);
  if (typeof value !== "object" || value === null || !("trackers" in value) || !Array.isArray(value.trackers) ||
    !("entries" in value) || !Array.isArray(value.entries) || !("links" in value) || !Array.isArray(value.links)) {
    throw new Error("The server returned invalid progress tracking data.");
  }
  return value as StudentTrackingData;
}

export async function saveTracker(tracker: TrackerDraft): Promise<StudentTracker> {
  const value = await post({ action: "saveTracker", tracker }) as { tracker: StudentTracker };
  return value.tracker;
}

export async function deleteTracker(studentId: string, id: string): Promise<void> {
  await post({ action: "deleteTracker", studentId, id });
}

export async function saveTrackerEntry(entry: EntryDraft): Promise<StudentTrackerEntry> {
  const value = await post({ action: "saveEntry", entry }) as { entry: StudentTrackerEntry };
  return value.entry;
}

export async function deleteTrackerEntry(trackerId: string, id: string): Promise<void> {
  await post({ action: "deleteEntry", trackerId, id });
}

export async function setNoteTrackerLinks(studentId: string, noteId: string, trackerIds: string[]): Promise<void> {
  await post({ action: "setNoteLinks", studentId, noteId, trackerIds });
}

/** Formats a tracked value with its unit. */
export function formatTrackerValue(value: number | null, unit: TrackerUnit): string {
  if (value === null) return "—";
  const text = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return unit === "percent" ? `${text}%` : text;
}
