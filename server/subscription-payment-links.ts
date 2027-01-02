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

class BadRequest extends Error {}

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
  return typeof value === "string" && value.trim().length > 0 && value.length <= 120;
}

async function supabase(path: string, init: { method?: string; body?: unknown; prefer?: string } = {}): Promise<unknown> {
  const configuredUrl = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!configuredUrl || !key) {
    throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the server environment to enable subscription payment links.");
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
    let message = `Supabase subscription payment link storage failed (HTTP ${result.status}).`;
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

interface LinkRow { subscription_id: string; payment_id: string }

async function loadLinks() {
  const rows = await supabase("subscription_payment_links?select=subscription_id,payment_id&order=created_at.asc&limit=50000") as LinkRow[];
  return { links: rows.map((row) => ({ subscriptionId: row.subscription_id, paymentId: row.payment_id })) };
}

async function handleAction(body: Record<string, unknown>) {
  if (body.action !== "setSubscriptionPayments" && body.action !== "unlinkPayments") throw new BadRequest("Unknown subscription payment link action.");
  const paymentIds = body.paymentIds;
  if (!Array.isArray(paymentIds) || paymentIds.length > 5000 || !paymentIds.every(validId)) {
    throw new BadRequest("The payment links are invalid.");
  }
  const unique = [...new Set(paymentIds as string[])];
  if (body.action === "unlinkPayments") {
    for (let index = 0; index < unique.length; index += 100) {
      const batch = unique.slice(index, index + 100).map((id) => encodeURIComponent(id)).join(",");
      await supabase(`subscription_payment_links?payment_id=in.(${batch})`, { method: "DELETE" });
    }
    return loadLinks();
  }
  if (!validId(body.subscriptionId)) throw new BadRequest("The payment links are invalid.");
  // A payment belongs to one service only: remove any earlier link first, then add it to this service.
  for (let index = 0; index < unique.length; index += 100) {
    const batch = unique.slice(index, index + 100).map((id) => encodeURIComponent(id)).join(",");
    await supabase(`subscription_payment_links?payment_id=in.(${batch})`, { method: "DELETE" });
  }
  if (unique.length) {
    await supabase("subscription_payment_links", {
      method: "POST",
      prefer: "return=minimal",
      body: unique.map((paymentId) => ({ subscription_id: body.subscriptionId, payment_id: paymentId })),
    });
  }
  return loadLinks();
}

function handleFailure(response: ApiResponse, caught: unknown) {
  if (caught instanceof BadRequest) {
    respond(response, 400, { error: caught.message });
    return;
  }
  const error = caught instanceof Error ? caught : new Error("Could not use subscription payment links.");
  const missingMigration = caught instanceof SupabaseApiError && (caught.status === 404 || /subscription_payment_links/.test(caught.message));
  if (caught instanceof SupabaseApiError) console.error("Subscription payment links failed:", caught);
  respond(response, error.message.startsWith("Set SUPABASE_") || missingMigration ? 503 : 500, {
    error: missingMigration
      ? "Apply the subscription payment links SQL migration (supabase/migrations/20270102130000_add_subscription_payment_links.sql), then reload."
      : error.message,
  });
}

export default async function subscriptionPaymentLinksHandler(request: ApiRequest, response: ApiResponse) {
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
      respond(response, 200, await loadLinks());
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
