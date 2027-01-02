import seedFile from "../data/daybook.json" with { type: "json" };
import { isAuthenticated, isSameOrigin } from "../src/lib/dataAuth.js";
import { planBankBalanceUpdates } from "../src/lib/bankBalanceSync.js";
import { normalizeTrackerData, validateData } from "../src/lib/data.js";
import type { EncryptedVault, TrackerData } from "../src/types.js";
import aiToolsHandler from "../server/ai-tools.js";
import studentTrackersHandler from "../server/student-trackers.js";
import taskLinksHandler from "../server/task-links.js";
import subscriptionPaymentLinksHandler from "../server/subscription-payment-links.js";
import userProfileHandler from "../server/user-profile.js";

const MAX_DATA_BYTES = 2 * 1024 * 1024;
const seedData = seedFile as TrackerData;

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

interface StoredData {
  data: TrackerData;
  revision: string;
}

interface StoredPreferences {
  favoritePages: NonNullable<TrackerData["favoritePages"]>;
  preferences: NonNullable<TrackerData["preferences"]>;
  revision: string;
}

class SupabaseApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function respond(response: ApiResponse, status: number, body: Record<string, unknown>) {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.end(JSON.stringify(body));
}

function requestBody(request: ApiRequest): unknown {
  if (typeof request.body === "string") {
    try {
      return JSON.parse(request.body) as unknown;
    } catch {
      return null;
    }
  }
  return request.body;
}

function supabaseCredentials(): { baseUrl: string; key: string } {
  const configuredUrl = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!configuredUrl || !key) {
    throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the server environment to enable cloud data storage.");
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function supabaseRequest(path: string, init?: RequestInit): Promise<Response> {
  const { baseUrl, key } = supabaseCredentials();
  const response = await fetch(`${baseUrl}/rest/v1/${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      apikey: key,
      Authorization: `Bearer ${key}`,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    cache: "no-store",
  });
  if (!response.ok) {
    let message = `Supabase data storage failed (HTTP ${response.status}).`;
    try {
      const body: unknown = await response.json();
      if (typeof body === "object" && body !== null && "message" in body &&
        typeof body.message === "string" && body.message.length > 0) {
        message = body.message;
      }
    } catch {
      // Keep the HTTP status when Supabase does not return a JSON error.
    }
    throw new SupabaseApiError(response.status, message);
  }
  return response;
}

export async function loadDaybookDataForServer(): Promise<StoredData | null> {
  const response = await supabaseRequest("rpc/load_daybook_data_with_career_links", {
    method: "POST",
    body: JSON.stringify({}),
  });
  const result: unknown = await response.json();
  if (!Array.isArray(result)) {
    throw new Error("Supabase returned an invalid response for the shared Daybook data.");
  }
  if (result.length === 0) return null;

  const row: unknown = result[0];
  if (typeof row !== "object" || row === null || !("data" in row) ||
    !("revision" in row) || typeof row.revision !== "string" || !isRecord(row.data)) {
    throw new Error("The shared Daybook data in Supabase is invalid. Restore a valid JSON backup before saving.");
  }
  // Discard the legacy Family payload; the Family screen loads records from its assigned profile.
  const primaryData = { ...row.data };
  delete primaryData.familyMembers;
  delete primaryData.familyRelationships;
  if (!validateData(primaryData)) {
    throw new Error("The shared Daybook data in Supabase is invalid. Restore a valid JSON backup before saving.");
  }
  const reminderCategories = await loadReminderCategories();
  return {
    data: normalizeTrackerData({ ...primaryData, reminderCategories }),
    revision: row.revision,
  };
}

async function loadStoredPreferences(): Promise<StoredPreferences | null> {
  const response = await supabaseRequest("rpc/load_daybook_preferences", {
    method: "POST",
    body: JSON.stringify({}),
  });
  const result: unknown = await response.json();
  if (!Array.isArray(result)) {
    throw new Error("Supabase returned an invalid response for Daybook preferences.");
  }
  if (result.length === 0) return null;

  const row: unknown = result[0];
  if (typeof row !== "object" || row === null ||
    !("favorite_pages" in row) || !("preferences" in row) ||
    !("revision" in row) || typeof row.revision !== "string") {
    throw new Error("The shared Daybook preferences in Supabase are invalid.");
  }
  const savedData = {
    version: 1 as const,
    items: [],
    purchases: [],
    trips: [],
    favoritePages: row.favorite_pages,
    preferences: row.preferences,
  };
  if (!validateData(savedData)) {
    throw new Error("The shared Daybook preferences in Supabase are invalid.");
  }
  if (!savedData.favoritePages || !savedData.preferences) {
    throw new Error("The shared Daybook preferences in Supabase are incomplete.");
  }
  return {
    favoritePages: savedData.favoritePages,
    preferences: savedData.preferences,
    revision: row.revision,
  };
}

async function loadReminderCategories(): Promise<string[]> {
  const response = await supabaseRequest("rpc/load_reminder_categories", {
    method: "POST",
    body: JSON.stringify({}),
  });
  const result: unknown = await response.json();
  if (!Array.isArray(result) || result.length !== 1) {
    throw new Error("Supabase returned an invalid response for reminder categories.");
  }
  const row: unknown = result[0];
  if (typeof row !== "object" || row === null || !("categories" in row) ||
    !Array.isArray(row.categories) || !row.categories.every((category) =>
      typeof category === "string" && category.trim().length > 0 && category.trim().length <= 80)) {
    throw new Error("Reminder categories in Supabase are invalid.");
  }
  return row.categories;
}

async function saveData(data: TrackerData, expectedRevision: string | null): Promise<string | null> {
  // Omitting these keys prevents the primary Supabase RPC from touching its legacy Family tables.
  const primaryData = { ...data };
  delete primaryData.familyMembers;
  delete primaryData.familyRelationships;
  const response = await supabaseRequest("rpc/save_daybook_data_with_career_links", {
    method: "POST",
    body: JSON.stringify({ p_data: primaryData, p_expected_revision: expectedRevision }),
  });
  const result: unknown = await response.json();
  if (!Array.isArray(result)) {
    throw new Error("Supabase did not confirm the saved Daybook data revision.");
  }
  if (result.length === 0) return null;
  const saved: unknown = result[0];
  if (typeof saved !== "object" || saved === null ||
    !("revision" in saved) || typeof saved.revision !== "string") {
    throw new Error("Supabase returned an invalid saved Daybook data revision.");
  }
  return saved.revision;
}

export async function saveDaybookDataForServer(
  data: TrackerData,
  expectedRevision: string,
): Promise<string | null> {
  const recordData = { ...data };
  delete recordData.favoritePages;
  delete recordData.preferences;
  const revision = await saveData(recordData, expectedRevision);
  if (revision === null) return null;
  const categoriesSaved = await saveReminderCategories(data.reminderCategories ?? [], revision);
  return categoriesSaved ? revision : null;
}

function indiaDateParts(date: Date): { year: string; month: string; day: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  return {
    year: parts.find((part) => part.type === "year")?.value ?? "",
    month: parts.find((part) => part.type === "month")?.value ?? "",
    day: parts.find((part) => part.type === "day")?.value ?? "",
  };
}

async function syncBankBalances(request: ApiRequest, response: ApiResponse): Promise<void> {
  if (!isAuthenticated(request)) {
    respond(response, 401, { error: "Your Daybook session expired. Enter the access password again." });
    return;
  }
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    respond(response, 405, { error: "Only POST requests are supported." });
    return;
  }
  if (!isSameOrigin(request)) {
    respond(response, 403, { error: "This request must come from the Daybook site." });
    return;
  }

  const trackerUrl = process.env.MY_BANKS_TRACKER_URL;
  const apiKey = process.env.MY_BANKS_API_KEY;
  if (!trackerUrl || !apiKey) {
    respond(response, 503, { error: "Set MY_BANKS_TRACKER_URL and MY_BANKS_API_KEY in the server environment to enable bank balance sync." });
    return;
  }

  let endpoint: string;
  try {
    const configuredUrl = new URL(trackerUrl);
    if (configuredUrl.protocol !== "https:" || configuredUrl.username || configuredUrl.password) {
      respond(response, 503, { error: "MY_BANKS_TRACKER_URL must be an HTTPS URL without embedded credentials." });
      return;
    }
    endpoint = new URL("/api/public/banks/accounts", configuredUrl.origin).toString();
  } catch {
    respond(response, 503, { error: "MY_BANKS_TRACKER_URL must be a valid HTTPS URL." });
    return;
  }

  let upstreamResponse: Response;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    upstreamResponse = await fetch(endpoint, {
      method: "GET",
      headers: { Accept: "application/json", "X-API-Key": apiKey },
      cache: "no-store",
      signal: controller.signal,
    });
  } catch {
    respond(response, 503, { error: "The bank tracker could not be reached. Try again shortly." });
    return;
  } finally {
    clearTimeout(timeout);
  }

  if (!upstreamResponse.ok) {
    if (upstreamResponse.status === 401 || upstreamResponse.status === 403) {
      respond(response, 502, { error: "The bank tracker rejected MY_BANKS_API_KEY. Check the server-side API key." });
      return;
    }
    const status = upstreamResponse.status === 429 || upstreamResponse.status >= 500 ? 503 : 502;
    respond(response, status, { error: `The bank tracker request failed (HTTP ${upstreamResponse.status}).` });
    return;
  }

  let upstream: unknown;
  try {
    upstream = await upstreamResponse.json();
  } catch {
    respond(response, 502, { error: "The bank tracker returned invalid JSON." });
    return;
  }

  const upstreamData = isRecord(upstream) && isRecord(upstream.data) ? upstream.data : null;
  const generatedAt = isRecord(upstream) && typeof upstream.generatedAt === "string" ? upstream.generatedAt : "";
  const generatedDate = new Date(generatedAt);
  if (!upstreamData || !Array.isArray(upstreamData.accounts) || !Number.isFinite(generatedDate.getTime())) {
    respond(response, 502, { error: "The bank tracker response is missing valid account data or generatedAt." });
    return;
  }

  const generatedParts = indiaDateParts(generatedDate);
  const currentParts = indiaDateParts(new Date());
  if (!generatedParts.year || generatedParts.year !== currentParts.year || generatedParts.month !== currentParts.month) {
    respond(response, 409, { error: "The bank tracker data is outside the current India month; no accounts were changed." });
    return;
  }
  const balanceAsOfDate = `${generatedParts.year}-${generatedParts.month}-${generatedParts.day}`;

  try {
    const current = await loadDaybookDataForServer();
    if (!current) {
      respond(response, 409, { error: "Initialize shared Daybook data before syncing bank balances." });
      return;
    }

    const plan = planBankBalanceUpdates(upstreamData.accounts, current.data.bankAccounts ?? [], balanceAsOfDate);
    let revision = current.revision;
    if (plan.updates.length > 0) {
      const updatesById = new Map(plan.updates.map((update) => [update.id, update]));
      const nextData = {
        ...current.data,
        bankAccounts: (current.data.bankAccounts ?? []).map((account) => {
          const update = updatesById.get(account.id);
          return update ? { ...account, ...update } : account;
        }),
      };
      const savedRevision = await saveDaybookDataForServer(nextData, current.revision);
      if (!savedRevision) {
        respond(response, 409, { error: "Shared data changed during sync. Refresh the Daybook and try again." });
        return;
      }
      revision = savedRevision;
    }

    respond(response, 200, {
      syncedAt: new Date().toISOString(),
      updatedCount: plan.updates.length,
      updatedAccounts: plan.updates,
      unmatched: plan.unmatched,
      revision,
    });
  } catch (caught) {
    const error = caught instanceof Error ? caught : new Error("Could not sync bank balances.");
    const status = caught instanceof SupabaseApiError && (caught.status === 401 || caught.status === 403) ? 503
      : caught instanceof SupabaseApiError && caught.status === 409 ? 409
        : error.message.startsWith("Set SUPABASE_") ? 503 : 500;
    console.error("Bank balance sync failed:", error.message);
    respond(response, status, { error: error.message || "Could not sync bank balances." });
  }
}

async function savePreferences(
  favoritePages: NonNullable<TrackerData["favoritePages"]>,
  preferences: NonNullable<TrackerData["preferences"]>,
): Promise<string> {
  const response = await supabaseRequest("rpc/save_daybook_preferences", {
    method: "POST",
    body: JSON.stringify({ p_favorite_pages: favoritePages, p_preferences: preferences }),
  });
  const result: unknown = await response.json();
  if (!Array.isArray(result) || result.length !== 1) {
    throw new Error("Supabase did not confirm the saved Daybook preferences.");
  }
  const saved: unknown = result[0];
  if (typeof saved !== "object" || saved === null ||
    !("revision" in saved) || typeof saved.revision !== "string") {
    throw new Error("Supabase returned an invalid saved preferences revision.");
  }
  return saved.revision;
}

async function saveReminderCategories(categories: string[], expectedRevision: string): Promise<boolean> {
  const response = await supabaseRequest("rpc/save_reminder_categories", {
    method: "POST",
    body: JSON.stringify({ p_categories: categories, p_expected_revision: expectedRevision }),
  });
  const result: unknown = await response.json();
  if (typeof result !== "boolean") {
    throw new Error("Supabase did not confirm the saved reminder categories.");
  }
  return result;
}

function isEncryptedDatabaseConnectionVault(value: unknown): value is EncryptedVault {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const vault = value as Record<string, unknown>;
  return vault.version === 1 && vault.kdf === "PBKDF2-SHA-256" && vault.iterations === 310_000 &&
    typeof vault.salt === "string" && /^[A-Za-z0-9+/]{22}==$/.test(vault.salt) &&
    typeof vault.iv === "string" && /^[A-Za-z0-9+/]{16}$/.test(vault.iv) &&
    typeof vault.ciphertext === "string" && /^[A-Za-z0-9+/]+={0,2}$/.test(vault.ciphertext) &&
    vault.ciphertext.length <= 1_000_000;
}

async function loadDatabaseConnectionVault(): Promise<EncryptedVault | null> {
  const response = await supabaseRequest("database_connection_vault?select=vault&id=eq.shared");
  const result: unknown = await response.json();
  if (!Array.isArray(result) || result.length > 1) {
    throw new Error("Supabase returned an invalid database connection vault.");
  }
  if (result.length === 0) return null;
  const row: unknown = result[0];
  if (typeof row !== "object" || row === null || !("vault" in row) ||
    !isEncryptedDatabaseConnectionVault(row.vault)) {
    throw new Error("The encrypted database connection vault is invalid.");
  }
  return row.vault;
}

async function saveDatabaseConnectionVault(vault: EncryptedVault): Promise<void> {
  await supabaseRequest("database_connection_vault?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ id: "shared", vault, updated_at: new Date().toISOString() }),
  });
}


interface DatabaseConnectionRegistryRecord {
  id: string; name: string; provider: string; project_name: string; project_id: string;
  database_name: string; database_user: string; host: string; port: number; region: string;
  environment: string; project_url: string; dashboard_url: string; sql_editor_url: string;
  api_url: string; storage_url: string; storage_bucket: string; assigned_modules: string[];
  status: "Active" | "Inactive" | "Archived"; notes: string;
}
function validRegistryRecords(value: unknown): value is DatabaseConnectionRegistryRecord[] {
  return Array.isArray(value) && value.length <= 100 && value.every((item) => isRecord(item) &&
    typeof item.id === "string" && item.id.length > 0 && item.id.length <= 100 &&
    typeof item.name === "string" && item.name.trim().length > 0 && item.name.length <= 100 &&
    typeof item.provider === "string" && typeof item.project_name === "string" &&
    typeof item.project_id === "string" && typeof item.database_name === "string" &&
    typeof item.database_user === "string" && typeof item.host === "string" &&
    typeof item.port === "number" && Number.isInteger(item.port) && item.port > 0 && item.port <= 65535 &&
    typeof item.region === "string" && typeof item.environment === "string" &&
    typeof item.project_url === "string" && typeof item.dashboard_url === "string" &&
    typeof item.sql_editor_url === "string" && typeof item.api_url === "string" &&
    typeof item.storage_url === "string" && typeof item.storage_bucket === "string" &&
    Array.isArray(item.assigned_modules) && item.assigned_modules.every((m) => typeof m === "string") &&
    (item.status === "Active" || item.status === "Inactive" || item.status === "Archived") &&
    typeof item.notes === "string");
}
async function loadDatabaseConnectionRegistry(): Promise<DatabaseConnectionRegistryRecord[]> {
  const response = await supabaseRequest("database_connection_registry?select=*&order=updated_at.desc");
  const rows: unknown = await response.json();
  if (!Array.isArray(rows) || !validRegistryRecords(rows)) throw new Error("The database connection registry contains invalid records.");
  return rows;
}
async function saveDatabaseConnectionRegistry(records: DatabaseConnectionRegistryRecord[]): Promise<void> {
  if (!validRegistryRecords(records)) throw new Error("The database connection registry payload is invalid.");
  if (!records.length) return;
  await supabaseRequest("database_connection_registry?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(records.map((record) => ({ ...record, updated_at: new Date().toISOString() }))),
  });
}

export default async function dataHandler(request: ApiRequest, response: ApiResponse) {
  const requestUrl = new URL(request.url ?? "/", `https://${request.headers.host ?? "localhost"}`);
  if (requestUrl.searchParams.get("resource") === "ai-tools-development") {
    await aiToolsHandler(request, response);
    return;
  }
  if (requestUrl.searchParams.get("resource") === "user-profile") {
    await userProfileHandler(request, response);
    return;
  }
  if (requestUrl.searchParams.get("resource") === "student-trackers") {
    await studentTrackersHandler(request, response);
    return;
  }
  if (requestUrl.searchParams.get("resource") === "task-links") {
    await taskLinksHandler(request, response);
    return;
  }
  if (requestUrl.searchParams.get("resource") === "subscription-payment-links") {
    await subscriptionPaymentLinksHandler(request, response);
    return;
  }
  if (requestUrl.searchParams.get("resource") === "bank-balance-sync") {
    await syncBankBalances(request, response);
    return;
  }

  if (!isAuthenticated(request)) {
    respond(response, 401, { error: "Your Daybook session expired. Enter the access password again." });
    return;
  }

  try {
    if (request.method === "GET") {
      if (requestUrl.searchParams.get("resource") === "database-connection-registry") {
        respond(response, 200, { records: await loadDatabaseConnectionRegistry() });
        return;
      }
      if (requestUrl.searchParams.get("resource") === "database-connection-vault") {
        respond(response, 200, { vault: await loadDatabaseConnectionVault() });
        return;
      }
      const current = await loadDaybookDataForServer();
      const savedPreferences = await loadStoredPreferences();
      const baseData = current?.data ?? seedData;
      const recordData = { ...baseData };
      delete recordData.favoritePages;
      delete recordData.preferences;
      const data = normalizeTrackerData({
        ...recordData,
        ...(savedPreferences
          ? { favoritePages: savedPreferences.favoritePages, preferences: savedPreferences.preferences }
          : { favoritePages: [] }),
      });
      respond(response, 200, current
        ? {
          data,
          revision: current.revision,
          initialized: true,
          preferencesInitialized: savedPreferences !== null,
          preferencesRevision: savedPreferences?.revision ?? null,
        }
        : {
          data,
          revision: null,
          initialized: false,
          preferencesInitialized: savedPreferences !== null,
          preferencesRevision: savedPreferences?.revision ?? null,
        });
      return;
    }

    if (!isSameOrigin(request)) {
      respond(response, 403, { error: "This request must come from the Daybook site." });
      return;
    }

    const body = requestBody(request);
    if (request.method === "POST") {
      if (!isRecord(body) || body.resource !== "database-connection-vault" ||
        body.action !== "save" || !isEncryptedDatabaseConnectionVault(body.vault)) {
        respond(response, 400, { error: "The encrypted database connection settings are invalid. No changes were saved." });
        return;
      }
      await saveDatabaseConnectionVault(body.vault);
      respond(response, 200, { saved: true });
      return;
    }
    if (request.method === "PATCH") {
      if (typeof body !== "object" || body === null ||
        !("favoritePages" in body) || !("preferences" in body) ||
        typeof body.favoritePages === "undefined" || typeof body.preferences === "undefined") {
        respond(response, 400, { error: "The submitted Daybook preferences are invalid. No changes were saved." });
        return;
      }
      const preferencesData = {
        version: 1 as const,
        items: [],
        purchases: [],
        trips: [],
        favoritePages: body.favoritePages,
        preferences: body.preferences,
      };
      if (!validateData(preferencesData) || !preferencesData.favoritePages || !preferencesData.preferences) {
        respond(response, 400, { error: "The submitted Daybook preferences are invalid. No changes were saved." });
        return;
      }
      const savedPreferences = await savePreferences(preferencesData.favoritePages, preferencesData.preferences);
      respond(response, 200, { preferencesRevision: savedPreferences });
      return;
    }

    if (request.method !== "PUT") {
      response.setHeader("Allow", "GET, POST, PUT, PATCH");
      respond(response, 405, { error: "Only GET, POST, PUT, and PATCH requests are supported." });
      return;
    }

    if (typeof body !== "object" || body === null || !("data" in body) ||
      !("revision" in body) || !(typeof body.revision === "string" || body.revision === null) ||
      !validateData(body.data)) {
      respond(response, 400, { error: "The submitted Daybook data is invalid. No changes were saved." });
      return;
    }

    const submittedRevision = typeof body.revision === "string" ? body.revision : null;
    const data = normalizeTrackerData(body.data);
    if (new TextEncoder().encode(JSON.stringify(data)).byteLength > MAX_DATA_BYTES) {
      respond(response, 413, { error: "Daybook data is larger than the 2 MB limit. Export a backup and remove old stock price snapshots." });
      return;
    }

    const recordData = { ...data };
    delete recordData.favoritePages;
    delete recordData.preferences;
    const revision = await saveData(recordData, submittedRevision);
    if (revision === null) {
      respond(response, 409, { error: "The shared data changed on another device. Refresh before saving to avoid overwriting it." });
      return;
    }
    const categoriesSaved = await saveReminderCategories(data.reminderCategories ?? [], revision);
    if (!categoriesSaved) {
      respond(response, 409, { error: "The shared data changed on another device. Refresh before saving to avoid overwriting it." });
      return;
    }
    respond(response, 200, { revision });
  } catch (caught) {
    if (caught instanceof SupabaseApiError) {
      const status = caught.status === 401 || caught.status === 403 ? 503 : caught.status;
      console.error("Daybook Supabase API failed:", caught);
      respond(response, status, { error: caught.message });
      return;
    }
    const error = caught instanceof Error ? caught : new Error("Could not save shared Daybook data.");
    console.error("Daybook data API failed:", error);
    const status = error.message.startsWith("Set SUPABASE_") ? 503 : 500;
    respond(response, status, { error: error.message || "Could not read or save shared Daybook data." });
  }
}
