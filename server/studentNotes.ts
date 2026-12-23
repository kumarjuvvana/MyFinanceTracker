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

interface NoteRow {
  id: string;
  student_profile_id: string;
  note_date: string;
  body: string;
  created_at: string;
  updated_at: string;
}

const NOTE_COLUMNS = "id,student_profile_id,note_date,body,created_at,updated_at";
const MAX_BODY_LENGTH = 10000;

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

function validId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9._:-]{1,120}$/.test(value);
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function validBody(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= MAX_BODY_LENGTH;
}

function isNoteRow(value: unknown): value is NoteRow {
  return isRecord(value) && typeof value.id === "string" && typeof value.student_profile_id === "string" &&
    typeof value.note_date === "string" && typeof value.body === "string" &&
    typeof value.created_at === "string" && typeof value.updated_at === "string";
}

function toNote(row: NoteRow) {
  return {
    id: row.id,
    profileId: row.student_profile_id,
    noteDate: row.note_date,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function supabaseCredentials(): { baseUrl: string; key: string } {
  const configuredUrl = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!configuredUrl || !key) {
    throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the server environment to enable student notes.");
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
  return { baseUrl: url.origin, key };
}

async function supabaseRest(path: string, init: { method: string; body?: unknown; prefer?: string }): Promise<unknown> {
  const { baseUrl, key } = supabaseCredentials();
  const result = await fetch(`${baseUrl}/rest/v1/${path}`, {
    method: init.method,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      apikey: key,
      Authorization: `Bearer ${key}`,
      ...(init.prefer ? { Prefer: init.prefer } : {}),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    cache: "no-store",
  });
  if (!result.ok) {
    let message = `Supabase student notes storage failed (HTTP ${result.status}).`;
    try {
      const error: unknown = await result.json();
      if (isRecord(error) && typeof error.message === "string") message = error.message;
    } catch {
      // Keep the HTTP status when Supabase does not return a JSON error.
    }
    throw new SupabaseApiError(result.status, message);
  }
  return await result.json() as unknown;
}

function handleFailure(response: ApiResponse, caught: unknown, action: string) {
  if (caught instanceof SupabaseApiError) console.error(`Student notes ${action} failed:`, caught);
  const error = caught instanceof Error ? caught : new Error(`Could not ${action} student notes.`);
  const missingTable = caught instanceof SupabaseApiError && caught.status === 404;
  const status = error.message.startsWith("Set SUPABASE_") || missingTable ? 503 : 500;
  respond(response, status, {
    error: missingTable
      ? "Apply the student notes SQL migration in supabase/migrations, then reload this tab."
      : error.message,
  });
}

function singleRow(result: unknown): NoteRow | null {
  return Array.isArray(result) && isNoteRow(result[0]) ? result[0] : null;
}

export default async function studentNotesHandler(request: ApiRequest, response: ApiResponse) {
  if (!isAuthenticated(request)) {
    respond(response, 401, { error: "Enter the Daybook access password to continue." });
    return;
  }
  if (request.method === "GET") {
    const requestUrl = new URL(request.url ?? "/", `https://${request.headers.host ?? "localhost"}`);
    const profileId = requestUrl.searchParams.get("profileId");
    if (!validId(profileId)) {
      respond(response, 400, { error: "Provide a valid student profile id." });
      return;
    }
    try {
      const result = await supabaseRest(
        `student_notes?student_profile_id=eq.${encodeURIComponent(profileId)}&select=${NOTE_COLUMNS}&order=note_date.desc,created_at.desc&limit=2000`,
        { method: "GET" },
      );
      if (!Array.isArray(result) || !result.every(isNoteRow)) throw new Error("Supabase returned an invalid student notes response.");
      respond(response, 200, { notes: result.map(toNote) });
    } catch (caught) {
      handleFailure(response, caught, "load");
    }
    return;
  }
  if (!isSameOrigin(request)) {
    respond(response, 403, { error: "This request must come from the Daybook site." });
    return;
  }
  if (request.method !== "POST") {
    response.setHeader("Allow", "GET, POST");
    respond(response, 405, { error: "Only GET and POST requests are supported." });
    return;
  }
  const body = requestBody(request);
  if (!isRecord(body) || typeof body.action !== "string") {
    respond(response, 400, { error: "Provide a valid student notes request." });
    return;
  }
  try {
    if (body.action === "create") {
      if (!validId(body.profileId) || !validDate(body.noteDate) || !validBody(body.body)) {
        respond(response, 400, { error: "Provide a student, a valid date and a note of up to 10,000 characters." });
        return;
      }
      const row = singleRow(await supabaseRest(`student_notes?select=${NOTE_COLUMNS}`, {
        method: "POST",
        prefer: "return=representation",
        body: [{ id: randomUUID(), student_profile_id: body.profileId, note_date: body.noteDate, body: body.body.trim() }],
      }));
      if (!row) throw new Error("Supabase did not return the saved note.");
      respond(response, 200, { note: toNote(row) });
      return;
    }
    if (body.action === "update") {
      if (!validId(body.id) || !validDate(body.noteDate) || !validBody(body.body)) {
        respond(response, 400, { error: "Provide a valid note, date and text of up to 10,000 characters." });
        return;
      }
      const row = singleRow(await supabaseRest(`student_notes?id=eq.${encodeURIComponent(body.id)}&select=${NOTE_COLUMNS}`, {
        method: "PATCH",
        prefer: "return=representation",
        body: { note_date: body.noteDate, body: body.body.trim(), updated_at: new Date().toISOString() },
      }));
      if (!row) {
        respond(response, 404, { error: "That note no longer exists. Reload the notes and try again." });
        return;
      }
      respond(response, 200, { note: toNote(row) });
      return;
    }
    if (body.action === "delete") {
      if (!validId(body.id)) {
        respond(response, 400, { error: "Provide a valid note id." });
        return;
      }
      await supabaseRest(`student_notes?id=eq.${encodeURIComponent(body.id)}&select=id`, {
        method: "DELETE",
        prefer: "return=representation",
      });
      respond(response, 200, { deleted: true });
      return;
    }
    respond(response, 400, { error: "Unknown student notes action." });
  } catch (caught) {
    handleFailure(response, caught, body.action);
  }
}
