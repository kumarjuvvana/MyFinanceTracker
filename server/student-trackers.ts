import { randomUUID } from "node:crypto";
import { isAuthenticated, isSameOrigin } from "../src/lib/dataAuth.js";

interface ApiRequest {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ApiResponse {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
}

class SupabaseApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const UNITS = new Set(["percent", "score", "count"]);
const STATUSES = new Set(["active", "achieved", "paused"]);

function respond(response: ApiResponse, status: number, body: Record<string, unknown>) {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.end(JSON.stringify(body));
}

function requestBody(request: ApiRequest): unknown {
  if (typeof request.body !== "string") return request.body;
  try {
    return JSON.parse(request.body) as unknown;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function isText(value: unknown, maxLength: number, required = false): value is string {
  return typeof value === "string" && value.length <= maxLength && (!required || value.trim().length > 0);
}

function validId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 120;
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function nullableNumber(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 99999999);
}

async function supabase(path: string, init: { method?: string; body?: unknown; prefer?: string } = {}): Promise<unknown> {
  const configuredUrl = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!configuredUrl || !key) {
    throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the server environment to enable student progress tracking.");
  }
  let url: URL;
  try {
    url = new URL(configuredUrl);
  } catch {
    throw new Error("SUPABASE_URL must be a valid Supabase project URL.");
  }
  if ((url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") ||
    url.pathname !== "/" || url.search || url.hash) {
    throw new Error("SUPABASE_URL must be the HTTPS origin of your Supabase project.");
  }
  const result = await fetch(`${url.origin}/rest/v1/${path}`, {
    method: init.method ?? "GET",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      apikey: key,
      Authorization: `Bearer ${key}`,
      ...(init.prefer ? { Prefer: init.prefer } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  if (!result.ok) {
    let message = `Supabase student tracking storage failed (HTTP ${result.status}).`;
    try {
      const error: unknown = await result.json();
      if (isRecord(error) && typeof error.message === "string") message = error.message;
    } catch {
      // Keep the HTTP status when Supabase does not return a JSON error.
    }
    throw new SupabaseApiError(result.status, message);
  }
  const text = await result.text();
  return text ? JSON.parse(text) as unknown : null;
}

const eq = (value: string) => `eq.${encodeURIComponent(value)}`;

interface TrackerRow { id: string; student_id: string; name: string; description: string; unit: string; target_value: number | null; higher_is_better: boolean; status: string; start_date: string; created_at: string; updated_at: string }
interface EntryRow { id: string; tracker_id: string; entry_date: string; value: number | null; change_summary: string; note_id: string | null; created_at: string; updated_at: string }
interface LinkRow { note_id: string; tracker_id: string; student_id: string }

const trackerOut = (row: TrackerRow) => ({
  id: row.id, studentId: row.student_id, name: row.name, description: row.description, unit: row.unit,
  targetValue: row.target_value === null ? null : Number(row.target_value), higherIsBetter: row.higher_is_better,
  status: row.status, startDate: row.start_date, createdAt: row.created_at, updatedAt: row.updated_at,
});
const entryOut = (row: EntryRow) => ({
  id: row.id, trackerId: row.tracker_id, entryDate: row.entry_date, value: row.value === null ? null : Number(row.value),
  changeSummary: row.change_summary, noteId: row.note_id, createdAt: row.created_at, updatedAt: row.updated_at,
});

async function loadStudent(studentId: string) {
  const trackers = await supabase(`student_note_trackers?student_id=${eq(studentId)}&order=created_at.asc`) as TrackerRow[];
  const ids = trackers.map((tracker) => tracker.id);
  const entries = ids.length
    ? await supabase(`student_note_tracker_entries?tracker_id=in.(${ids.join(",")})&order=entry_date.asc,created_at.asc`) as EntryRow[]
    : [];
  const links = await supabase(`student_note_tracker_links?student_id=${eq(studentId)}`) as LinkRow[];
  return {
    trackers: trackers.map(trackerOut),
    entries: entries.map(entryOut),
    links: links.map((link) => ({ noteId: link.note_id, trackerId: link.tracker_id })),
  };
}

async function trackerFor(id: string): Promise<TrackerRow | null> {
  const rows = await supabase(`student_note_trackers?id=${eq(id)}&limit=1`) as TrackerRow[];
  return rows[0] ?? null;
}

class BadRequest extends Error {}

async function handleAction(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const action = body.action;
  if (action === "saveTracker") {
    const item = body.tracker;
    if (!isRecord(item) || !validId(item.studentId) || !isText(item.name, 120, true) || !isText(item.description, 1000) ||
      typeof item.unit !== "string" || !UNITS.has(item.unit) || !nullableNumber(item.targetValue) ||
      typeof item.higherIsBetter !== "boolean" || typeof item.status !== "string" || !STATUSES.has(item.status) ||
      !validDate(item.startDate) || (item.unit === "percent" && typeof item.targetValue === "number" && item.targetValue > 100)) {
      throw new BadRequest("The tracker details are invalid.");
    }
    const fields = {
      name: item.name.trim(), description: item.description.trim(), unit: item.unit, target_value: item.targetValue,
      higher_is_better: item.higherIsBetter, status: item.status, start_date: item.startDate, updated_at: new Date().toISOString(),
    };
    if (isUuid(item.id)) {
      const existing = await trackerFor(item.id);
      if (!existing || existing.student_id !== item.studentId) throw new BadRequest("That tracker was not found for this student.");
      const rows = await supabase(`student_note_trackers?id=${eq(item.id)}`, { method: "PATCH", body: fields, prefer: "return=representation" }) as TrackerRow[];
      return { tracker: trackerOut(rows[0]) };
    }
    const count = await supabase(`student_note_trackers?student_id=${eq(item.studentId)}&select=id`) as unknown[];
    if (count.length >= 100) throw new BadRequest("A student can have at most 100 trackers.");
    const rows = await supabase("student_note_trackers", { method: "POST", body: { id: randomUUID(), student_id: item.studentId, ...fields }, prefer: "return=representation" }) as TrackerRow[];
    return { tracker: trackerOut(rows[0]) };
  }
  if (action === "deleteTracker") {
    if (!isUuid(body.id) || !validId(body.studentId)) throw new BadRequest("The tracker id is invalid.");
    await supabase(`student_note_trackers?id=${eq(body.id)}&student_id=${eq(body.studentId)}`, { method: "DELETE" });
    return { ok: true };
  }
  if (action === "saveEntry") {
    const item = body.entry;
    if (!isRecord(item) || !isUuid(item.trackerId) || !validDate(item.entryDate) || !nullableNumber(item.value) ||
      !isText(item.changeSummary, 2000) || !(item.noteId === null || validId(item.noteId))) {
      throw new BadRequest("The tracking record is invalid.");
    }
    if (item.value === null && !item.changeSummary.trim()) throw new BadRequest("Enter a value or describe the change.");
    const tracker = await trackerFor(item.trackerId);
    if (!tracker) throw new BadRequest("That tracker was not found.");
    if (tracker.unit === "percent" && typeof item.value === "number" && item.value > 100) throw new BadRequest("A percentage cannot be above 100.");
    const fields = { entry_date: item.entryDate, value: item.value, change_summary: item.changeSummary.trim(), note_id: item.noteId, updated_at: new Date().toISOString() };
    if (isUuid(item.id)) {
      const rows = await supabase(`student_note_tracker_entries?id=${eq(item.id)}&tracker_id=${eq(item.trackerId)}`, { method: "PATCH", body: fields, prefer: "return=representation" }) as EntryRow[];
      if (!rows[0]) throw new BadRequest("That tracking record was not found.");
      return { entry: entryOut(rows[0]) };
    }
    const existing = await supabase(`student_note_tracker_entries?tracker_id=${eq(item.trackerId)}&select=id`) as unknown[];
    if (existing.length >= 2000) throw new BadRequest("A tracker can hold at most 2000 records.");
    const rows = await supabase("student_note_tracker_entries", { method: "POST", body: { id: randomUUID(), tracker_id: item.trackerId, ...fields }, prefer: "return=representation" }) as EntryRow[];
    return { entry: entryOut(rows[0]) };
  }
  if (action === "deleteEntry") {
    if (!isUuid(body.id) || !isUuid(body.trackerId)) throw new BadRequest("The record id is invalid.");
    await supabase(`student_note_tracker_entries?id=${eq(body.id)}&tracker_id=${eq(body.trackerId)}`, { method: "DELETE" });
    return { ok: true };
  }
  if (action === "setNoteLinks") {
    if (!validId(body.studentId) || !validId(body.noteId) || !Array.isArray(body.trackerIds) || body.trackerIds.length > 100 ||
      !body.trackerIds.every(isUuid)) throw new BadRequest("The note links are invalid.");
    const trackerIds = [...new Set(body.trackerIds as string[])];
    if (trackerIds.length) {
      const owned = await supabase(`student_note_trackers?student_id=${eq(body.studentId)}&id=in.(${trackerIds.join(",")})&select=id`) as { id: string }[];
      if (owned.length !== trackerIds.length) throw new BadRequest("One of the trackers does not belong to this student.");
    }
    await supabase(`student_note_tracker_links?note_id=${eq(body.noteId)}&student_id=${eq(body.studentId)}`, { method: "DELETE" });
    if (trackerIds.length) {
      await supabase("student_note_tracker_links", { method: "POST", body: trackerIds.map((trackerId) => ({ note_id: body.noteId, tracker_id: trackerId, student_id: body.studentId })) });
    }
    return { ok: true };
  }
  throw new BadRequest("Unknown tracking action.");
}

function handleFailure(response: ApiResponse, caught: unknown) {
  if (caught instanceof BadRequest) {
    respond(response, 400, { error: caught.message });
    return;
  }
  if (caught instanceof SupabaseApiError) console.error("Student tracking storage failed:", caught);
  if (caught instanceof SupabaseApiError && caught.status === 409) {
    respond(response, 409, { error: "A tracker with that name already exists for this student." });
    return;
  }
  const missingTable = caught instanceof SupabaseApiError && (caught.status === 404 || /student_note_tracker/.test(caught.message));
  const error = caught instanceof Error ? caught : new Error("Student tracking failed.");
  respond(response, missingTable || error.message.startsWith("Set SUPABASE_") ? 503 : 500, {
    error: missingTable
      ? "Apply the student tracking SQL migration (supabase/migrations/20261223100000_add_student_note_trackers.sql), then reload."
      : error.message,
  });
}

export default async function studentTrackersHandler(request: ApiRequest, response: ApiResponse) {
  if (!isAuthenticated(request)) {
    respond(response, 401, { error: "Enter the Daybook access password to continue." });
    return;
  }
  if (request.method !== "GET" && !isSameOrigin(request)) {
    respond(response, 403, { error: "This request must come from the Daybook site." });
    return;
  }
  try {
    if (request.method === "GET") {
      const studentId = new URL(request.url ?? "/", "https://localhost").searchParams.get("studentId");
      if (!validId(studentId)) {
        respond(response, 400, { error: "A student id is required." });
        return;
      }
      respond(response, 200, await loadStudent(studentId));
      return;
    }
    if (request.method !== "POST") {
      response.setHeader("Allow", "GET, POST");
      respond(response, 405, { error: "Only GET and POST requests are supported." });
      return;
    }
    const body = requestBody(request);
    if (!isRecord(body)) {
      respond(response, 400, { error: "The request body must be a JSON object." });
      return;
    }
    respond(response, 200, await handleAction(body));
  } catch (caught) {
    handleFailure(response, caught);
  }
}
