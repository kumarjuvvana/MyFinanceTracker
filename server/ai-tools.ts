import { isAuthenticated, isSameOrigin } from "../src/lib/dataAuth.js";

interface ApiRequest {
  method?: string;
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
  return typeof value === "string" && value.length <= maxLength &&
    (!required || value.trim().length > 0);
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isCustomFields(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.entries(value).length <= 30 &&
    Object.entries(value).every(([key, item]) => key.trim().length > 0 && key.length <= 80 &&
      typeof item === "string" && item.length <= 1000);
}

function validDate(value: unknown, required = false): value is string | null {
  if (value === null && !required) return true;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validTime(value: unknown): value is string {
  return typeof value === "string" && value.length <= 20 &&
    (value === "" || /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$/.test(value));
}

function validTimestamp(value: unknown): value is string {
  return typeof value === "string" && value.length <= 40 && !Number.isNaN(Date.parse(value));
}

function validRegistry(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value) || !Array.isArray(value.aiTools) || value.aiTools.length > 500 ||
    !Array.isArray(value.usage) || value.usage.length > 5000 ||
    !Array.isArray(value.resetSchedules) || value.resetSchedules.length > 2000 ||
    !Array.isArray(value.projects) || value.projects.length > 2000 ||
    !Array.isArray(value.resources) || value.resources.length > 5000 ||
    !Array.isArray(value.projectResourceLinks) || value.projectResourceLinks.length > 10000 ||
    !Array.isArray(value.projectAiToolLinks) || value.projectAiToolLinks.length > 10000 ||
    typeof value.revision !== "string" || value.revision.length > 100) return false;

  const ids = (rows: unknown[]) => rows.every((row) => isRecord(row) && isUuid(row.id)) &&
    new Set(rows.map((row) => (row as Record<string, unknown>).id)).size === rows.length;
  if (!ids(value.aiTools) || !ids(value.usage) || !ids(value.resetSchedules) ||
    !ids(value.projects) || !ids(value.resources)) return false;

  const tools = value.aiTools as Record<string, unknown>[];
  const projects = value.projects as Record<string, unknown>[];
  const resources = value.resources as Record<string, unknown>[];
  const toolIds = new Set(tools.map((item) => item.id));
  const projectIds = new Set(projects.map((item) => item.id));
  const resourceIds = new Set(resources.map((item) => item.id));

  if (!tools.every((item) => isText(item.provider, 100, true) &&
    isText(item.plan, 100) && isText(item.accountIdentifier, 200) &&
    isNullableNumber(item.billingAmount) && isText(item.billingCycle, 50) &&
    isNullableNumber(item.usageLimit) && isNullableNumber(item.consumedAmount) &&
    isNullableNumber(item.remainingAmount) && isText(item.resetType, 50) &&
    validDate(item.resetDate) && validTime(item.resetTime) &&
    isText(item.timezone, 100, true) && validDate(item.renewalDate) &&
    isText(item.notes, 5000) && isCustomFields(item.customFields))) return false;

  if (!projects.every((item) => isText(item.name, 160, true) &&
    isText(item.description, 2000) && isText(item.status, 60) &&
    isText(item.projectUrl, 2048) && isText(item.notes, 5000) &&
    isCustomFields(item.customFields))) return false;

  const resourceTypes = new Set(["Git repository", "Database", "Hosting", "Other"]);
  if (!resources.every((item) => resourceTypes.has(String(item.resourceType)) &&
    isText(item.provider, 120, true) && isText(item.projectName, 160,
      item.resourceType === "Database" || item.resourceType === "Hosting") &&
    isText(item.account, 200) && isText(item.projectId, 200) &&
    isText(item.repositoryOwner, 160) && isText(item.branch, 160) &&
    isText(item.repositoryUrl, 2048, item.resourceType === "Git repository") &&
    isText(item.databaseName, 160) && isText(item.region, 120) &&
    isText(item.deploymentUrl, 2048) && isText(item.environment, 80) &&
    isText(item.connectionStatus, 60) && isText(item.notes, 5000) &&
    isCustomFields(item.customFields))) return false;

  if (!value.usage.every((item) => isRecord(item) && isUuid(item.aiToolId) &&
    toolIds.has(item.aiToolId) && validTimestamp(item.measuredAt) &&
    isNullableNumber(item.consumedAmount) && item.consumedAmount !== null &&
    isNullableNumber(item.limitAmount) && isNullableNumber(item.remainingAmount) &&
    (item.source === "manual" || item.source === "api-verified") &&
    isText(item.notes, 2000))) return false;

  if (!value.resetSchedules.every((item) => isRecord(item) && isUuid(item.aiToolId) &&
    toolIds.has(item.aiToolId) && isText(item.resetType, 50, true) &&
    validDate(item.resetDate, true) && validTime(item.resetTime) &&
    isText(item.timezone, 100, true) && typeof item.enabled === "boolean" &&
    isText(item.notes, 2000))) return false;

  const resourceLinkKeys = new Set<string>();
  if (!value.projectResourceLinks.every((item) => {
    if (!isRecord(item) || !isUuid(item.projectId) || !projectIds.has(item.projectId) ||
      !isUuid(item.resourceId) || !resourceIds.has(item.resourceId) || !isText(item.relationship, 100)) return false;
    const key = `${item.projectId}:${item.resourceId}`;
    if (resourceLinkKeys.has(key)) return false;
    resourceLinkKeys.add(key);
    return true;
  })) return false;

  const aiToolLinkKeys = new Set<string>();
  return value.projectAiToolLinks.every((item) => {
    if (!isRecord(item) || !isUuid(item.projectId) || !projectIds.has(item.projectId) ||
      !isUuid(item.aiToolId) || !toolIds.has(item.aiToolId)) return false;
    const key = `${item.projectId}:${item.aiToolId}`;
    if (aiToolLinkKeys.has(key)) return false;
    aiToolLinkKeys.add(key);
    return true;
  });
}

async function supabaseRequest(path: string, body: unknown): Promise<unknown> {
  const configuredUrl = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!configuredUrl || !key) {
    throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the server environment to enable the AI Tools & Development registry.");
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
  const result = await fetch(`${url.origin}/rest/v1/rpc/${path}`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      apikey: key,
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!result.ok) {
    let message = `Supabase AI Tools & Development storage failed (HTTP ${result.status}).`;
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
  if (caught instanceof SupabaseApiError) console.error(`AI registry ${action} failed:`, caught);
  const error = caught instanceof Error ? caught : new Error(`Could not ${action} the AI Tools & Development registry.`);
  const missingMigration = caught instanceof SupabaseApiError && caught.status === 404;
  const status = error.message.startsWith("Set SUPABASE_") || missingMigration ? 503 : 500;
  respond(response, status, { error: missingMigration
    ? "Apply the AI Tools & Development SQL migration in supabase/migrations, then reload this tab."
    : error.message });
}

function validLoadedPayload(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && typeof value.revision === "string" &&
    validRegistry({ ...value, revision: value.revision });
}

export default async function aiToolsHandler(request: ApiRequest, response: ApiResponse) {
  if (!isAuthenticated(request)) {
    respond(response, 401, { error: "Enter the Daybook access password to continue." });
    return;
  }
  if (request.method !== "GET" && !isSameOrigin(request)) {
    respond(response, 403, { error: "This request must come from the Daybook site." });
    return;
  }
  if (request.method === "GET") {
    try {
      const result = await supabaseRequest("load_ai_tools_registry", {});
      if (!Array.isArray(result) || !isRecord(result[0]) || !validLoadedPayload(result[0])) {
        throw new Error("Supabase returned an invalid AI Tools & Development registry.");
      }
      respond(response, 200, result[0]);
    } catch (caught) {
      handleFailure(response, caught, "load");
    }
    return;
  }
  if (request.method !== "PUT") {
    response.setHeader("Allow", "GET, PUT");
    respond(response, 405, { error: "Only GET and PUT requests are supported." });
    return;
  }
  const body = requestBody(request);
  if (!validRegistry(body)) {
    respond(response, 400, { error: "The AI Tools & Development registry contains invalid records or links. No changes were saved." });
    return;
  }
  try {
    const result = await supabaseRequest("replace_ai_tools_registry", {
      p_ai_tools: body.aiTools,
      p_usage: body.usage,
      p_reset_schedules: body.resetSchedules,
      p_projects: body.projects,
      p_resources: body.resources,
      p_project_resource_links: body.projectResourceLinks,
      p_project_ai_tool_links: body.projectAiToolLinks,
      p_expected_revision: body.revision,
    });
    if (!Array.isArray(result) || !isRecord(result[0]) || typeof result[0].revision !== "string") {
      respond(response, 409, { error: "The registry changed elsewhere. Reload it before saving to avoid overwriting changes." });
      return;
    }
    respond(response, 200, { revision: result[0].revision });
  } catch (caught) {
    handleFailure(response, caught, "save");
  }
}
