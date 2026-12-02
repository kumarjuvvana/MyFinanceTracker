import { isAuthenticated, isSameOrigin } from "../src/lib/dataAuth.js";
import { planBankBalanceUpdates } from "../src/lib/bankBalanceSync.js";
import { loadDaybookDataForServer, saveDaybookDataForServer } from "./data.js";

interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
}

interface ApiResponse {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
}

function respond(response: ApiResponse, status: number, body: Record<string, unknown>) {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.end(JSON.stringify(body));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

function isErrorStatus(caught: unknown, status: number): boolean {
  return isRecord(caught) && "status" in caught && caught.status === status;
}

export default async function syncBankBalancesHandler(request: ApiRequest, response: ApiResponse) {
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

  const data = isRecord(upstream) && isRecord(upstream.data) ? upstream.data : null;
  const generatedAt = isRecord(upstream) && typeof upstream.generatedAt === "string" ? upstream.generatedAt : "";
  const generatedDate = new Date(generatedAt);
  if (!data || !Array.isArray(data.accounts) || !Number.isFinite(generatedDate.getTime())) {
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

    const plan = planBankBalanceUpdates(data.accounts, current.data.bankAccounts ?? [], balanceAsOfDate);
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
    const status = isErrorStatus(caught, 401) || isErrorStatus(caught, 403) ? 503
      : isErrorStatus(caught, 409) ? 409
        : error.message.startsWith("Set SUPABASE_") ? 503 : 500;
    console.error("Bank balance sync failed:", error.message);
    respond(response, status, { error: error.message || "Could not sync bank balances." });
  }
}
