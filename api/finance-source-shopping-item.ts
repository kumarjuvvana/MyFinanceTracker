import pg from "pg";
import { isAuthenticated, isSameOrigin } from "../src/lib/dataAuth.js";

const { Pool } = pg;
interface ApiRequest { method?: string; headers: Record<string, string | string[] | undefined>; body?: unknown; }
interface ApiResponse { statusCode: number; setHeader(name: string, value: string): void; end(body?: string): void; }
let pool: pg.Pool | undefined;
function header(request: ApiRequest, name: string): string {
  const value = request.headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}
function respond(response: ApiResponse, status: number, body: Record<string, unknown>) {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.end(JSON.stringify(body));
}
function writerPool(): pg.Pool {
  const connectionString = process.env.FINANCE_SOURCE_DB_WRITE_URL;
  if (!connectionString) throw new Error("Set FINANCE_SOURCE_DB_WRITE_URL to enable saving shopping item checkboxes.");
  let url: URL;
  try { url = new URL(connectionString); } catch { throw new Error("FINANCE_SOURCE_DB_WRITE_URL must be a valid PostgreSQL connection URI."); }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") throw new Error("FINANCE_SOURCE_DB_WRITE_URL must use the PostgreSQL protocol.");
  if (!pool) {
    const caCertificate = process.env.FINANCE_SOURCE_DB_CA_CERT_BASE64
      ? Buffer.from(process.env.FINANCE_SOURCE_DB_CA_CERT_BASE64, "base64").toString("utf8") : undefined;
    if (caCertificate && (!caCertificate.includes("-----BEGIN CERTIFICATE-----") || !caCertificate.includes("-----END CERTIFICATE-----"))) {
      throw new Error("FINANCE_SOURCE_DB_CA_CERT_BASE64 must contain a base64-encoded PEM certificate.");
    }
    pool = new Pool({ connectionString, ssl: { rejectUnauthorized: true, ...(caCertificate ? { ca: caCertificate } : {}) }, max: 1, connectionTimeoutMillis: 10000, idleTimeoutMillis: 10000, statement_timeout: 10000 });
  }
  return pool;
}
export default async function financeSourceShoppingItemHandler(request: ApiRequest, response: ApiResponse) {
  if (request.method !== "POST") { response.setHeader("Allow", "POST"); respond(response, 405, { error: "Only POST requests are supported." }); return; }
  if (!isAuthenticated(request)) { respond(response, 401, { error: "Your Daybook session expired. Sign in again." }); return; }
  if (!isSameOrigin(request)) { respond(response, 403, { error: "This request must come from the Daybook site." }); return; }
  let body = request.body;
  if (typeof body === "string") { try { body = JSON.parse(body) as unknown; } catch { body = null; } }
  if (typeof body !== "object" || body === null || !("id" in body) || typeof body.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.id) || !("isPurchased" in body) || typeof body.isPurchased !== "boolean") {
    respond(response, 400, { error: "Provide a valid shopping item ID and purchased checkbox value." }); return;
  }
  let client: pg.PoolClient | undefined;
  try {
    client = await writerPool().connect();
    const result = await client.query<{ id: string; isPurchased: boolean }>(
      `update public.shopping_items as i set is_purchased = $2
       where i.id = $1::uuid
         and exists (select 1 from public.shopping_lists as l where l.id = i.list_id and l.user_id = i.user_id)
       returning i.id::text as id, i.is_purchased as "isPurchased"`,
      [body.id, body.isPurchased],
    );
    const row = result.rows[0];
    if (!row) { respond(response, 404, { error: "Shopping item was not found or is not available for update." }); return; }
    respond(response, 200, { id: row.id, isPurchased: row.isPurchased });
  } catch (caught) {
    const code = typeof caught === "object" && caught !== null && "code" in caught && typeof caught.code === "string" ? caught.code : "unknown";
    console.error("External shopping item update failed:", /^[A-Z0-9_]+$/.test(code) ? code : "unknown");
    const message = caught instanceof Error && (caught.message.startsWith("Set FINANCE_SOURCE_") || caught.message.startsWith("FINANCE_SOURCE_DB_WRITE_URL") || caught.message.startsWith("FINANCE_SOURCE_DB_CA_CERT_BASE64"))
      ? caught.message : code === "42501" ? "The external database writer role lacks permission to update the purchased checkbox. Grant only the required column-level update permission." : "Could not save the shopping item. Check the external database writer connection and permissions.";
    respond(response, 503, { error: message });
  } finally { client?.release(); }
}
