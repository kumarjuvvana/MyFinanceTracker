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

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PHONE = /^[+0-9][0-9 ()-]{5,24}$/;

// camelCase API field -> [column, max length, validator]
const TEXT_FIELDS: Record<string, [string, number, ((value: string) => boolean)?]> = {
  fullName: ["full_name", 120],
  displayName: ["display_name", 60],
  username: ["username", 60],
  email: ["email", 200, (value) => value === "" || EMAIL.test(value)],
  recoveryEmail: ["recovery_email", 200, (value) => value === "" || EMAIL.test(value)],
  mobileNumber: ["mobile_number", 25, (value) => value === "" || PHONE.test(value)],
  alternateMobile: ["alternate_mobile", 25, (value) => value === "" || PHONE.test(value)],
  gender: ["gender", 40],
  jobTitle: ["job_title", 120],
  organization: ["organization", 160],
  addressLine: ["address_line", 300],
  city: ["city", 100],
  state: ["state", 100],
  country: ["country", 100],
  postalCode: ["postal_code", 20],
  timezone: ["timezone", 100],
  language: ["language", 60],
  emergencyContactName: ["emergency_contact_name", 120],
  emergencyContactPhone: ["emergency_contact_phone", 25, (value) => value === "" || PHONE.test(value)],
  bio: ["bio", 1000],
  avatarIcon: ["avatar_icon", 30],
  avatarColor: ["avatar_color", 30],
};

const ID_FIELDS: Record<string, [string, number]> = {
  panNumber: ["pan_number", 10],
  aadhaarNumber: ["aadhaar_number", 20],
  voterIdNumber: ["voter_id_number", 24],
  drivingLicenceNumber: ["driving_licence_number", 32],
};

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

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && value <= new Date().toISOString().slice(0, 10);
}

async function supabase(path: string, init: { method?: string; body?: unknown; prefer?: string } = {}): Promise<unknown> {
  const configuredUrl = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!configuredUrl || !key) {
    throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the server environment to enable the user profile.");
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
    let message = `Supabase user profile storage failed (HTTP ${result.status}).`;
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

function rowOut(row: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [field, [column]] of Object.entries(TEXT_FIELDS)) out[field] = typeof row[column] === "string" ? row[column] : "";
  for (const [field, [column]] of Object.entries(ID_FIELDS)) out[field] = typeof row[column] === "string" ? row[column] : "";
  out.dateOfBirth = typeof row.date_of_birth === "string" ? row.date_of_birth : "";
  out.updatedAt = typeof row.updated_at === "string" ? row.updated_at : "";
  return out;
}

function handleFailure(response: ApiResponse, caught: unknown) {
  if (caught instanceof SupabaseApiError) console.error("User profile storage failed:", caught);
  const error = caught instanceof Error ? caught : new Error("The profile request failed.");
  const missing = caught instanceof SupabaseApiError && (caught.status === 404 || /user_profile/.test(caught.message));
  respond(response, missing || error.message.startsWith("Set SUPABASE_") ? 503 : 500, {
    error: missing
      ? "Apply the user profile migrations, including supabase/migrations/20261229170000_add_user_profile_identity_fields.sql, then reload."
      : error.message,
  });
}

export default async function userProfileHandler(request: ApiRequest, response: ApiResponse) {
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
      const rows = await supabase("user_profile?id=eq.primary&limit=1") as Record<string, unknown>[];
      respond(response, 200, { profile: rows[0] ? rowOut(rows[0]) : null });
      return;
    }
    if (request.method !== "PUT") {
      response.setHeader("Allow", "GET, PUT");
      respond(response, 405, { error: "Only GET and PUT requests are supported." });
      return;
    }
    const body = requestBody(request);
    if (!isRecord(body)) {
      respond(response, 400, { error: "The profile must be a JSON object." });
      return;
    }
    const record: Record<string, unknown> = { id: "primary", updated_at: new Date().toISOString() };
    for (const [field, [column, max, check]] of Object.entries(TEXT_FIELDS)) {
      const value = body[field];
      if (typeof value !== "string" || value.length > max || (check && !check(value.trim()))) {
        respond(response, 400, { error: `Check the ${field.replace(/([A-Z])/g, " $1").toLowerCase()} value.` });
        return;
      }
      record[column] = value.trim();
    }
    for (const [field, [column, max]] of Object.entries(ID_FIELDS)) {
      if (!(field in body)) continue;
      const value = body[field];
      if (typeof value !== "string" || value.length > max) {
        respond(response, 400, { error: `Check the ${field.replace(/([A-Z])/g, " $1").toLowerCase()} value.` });
        return;
      }
      record[column] = value.trim();
    }
    if (body.dateOfBirth !== "" && !validDate(body.dateOfBirth)) {
      respond(response, 400, { error: "Enter a valid date of birth (not in the future)." });
      return;
    }
    record.date_of_birth = body.dateOfBirth === "" ? null : body.dateOfBirth;
    const rows = await supabase("user_profile?on_conflict=id", { method: "POST", body: record, prefer: "resolution=merge-duplicates,return=representation" }) as Record<string, unknown>[];
    respond(response, 200, { profile: rowOut(rows[0]) });
  } catch (caught) {
    handleFailure(response, caught);
  }
}
