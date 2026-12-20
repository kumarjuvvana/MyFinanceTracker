import pg from "pg";
import { isAuthenticated, isSameOrigin } from "../src/lib/dataAuth.js";

const { Pool } = pg;
const PAGE_SIZE = 500;
const MAX_OFFSET = 50000;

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

interface Query {
  dataset: FinanceDataset;
  from: string | null;
  to: string | null;
  offset: number;
}

interface DatasetQuery {
  from: string;
  date: string;
  userId: string;
  select: string;
  order: string;
  count?: string;
  filter?: string;
}

const DATASETS = {
  payments: {
    from: "public.payments p",
    date: "p.date",
    userId: "p.user_id",
    select: `p.id::text as id, p.user_id::text as "userId", p.date::text as date,
             p.amount::text as amount, p.currency, p.category, p.payee, p.trader_name as "traderName",
             p.method, p.type, p.status, p.account, p.quantity::text as quantity, p.unit,
             coalesce(to_jsonb(p)->>'notes', to_jsonb(p)->>'description', to_jsonb(p)->>'memo', to_jsonb(p)->>'item_name', to_jsonb(p)->>'items', '') as notes`,
    order: "p.date desc, p.id",
  },
  incomes: {
    from: "public.incomes i",
    date: "i.date",
    userId: "i.user_id",
    select: `i.id::text as id, i.user_id::text as "userId", i.date::text as date,
             i.amount::text as amount, i.currency, i.category, i.payer, i.source_name as "sourceName",
             i.method, i.type, i.status, i.account`,
    order: "i.date desc, i.id",
  },
  recurring_transactions: {
    from: "public.recurring_transactions r",
    date: "r.next_due_date",
    userId: "r.user_id",
    select: `r.id::text as id, r.user_id::text as "userId", r.next_due_date::text as date,
             r.title, r.amount::text as amount, r.category, r.method, r.frequency, r.active`,
    order: "r.next_due_date desc, r.id",
  },
  budget_targets: {
    from: "public.budget_targets b",
    date: "b.month",
    userId: "b.user_id",
    select: `b.id::text as id, b.user_id::text as "userId", b.month::text as date,
             b.name, b.category, b.amount::text as amount, b.warning_pct as "warningPct",
             b.critical_pct as "criticalPct", b.active`,
    order: "b.month desc, b.id",
  },
  debt_loans: {
    from: "public.debt_loans d",
    date: "d.opening_date",
    userId: "d.user_id",
    select: `d.id::text as id, d.user_id::text as "userId", d.opening_date::text as date,
             d.name, d.lender, d.currency, d.opening_principal::text as "openingPrincipal",
             d.annual_rate::text as "annualRate", d.monthly_emi::text as "monthlyEmi", d.due_day as "dueDay"`,
    order: "d.opening_date desc, d.id",
  },
  balancer_months: {
    from: "public.balancer_months m",
    date: "m.month",
    userId: "m.user_id",
    select: `m.id::text as id, m.user_id::text as "userId", m.month::text as date, m.data::text as data`,
    order: "m.month desc, m.id",
  },
  shopping_lists: {
    from: "public.shopping_lists l",
    date: "l.planned_date",
    userId: "l.user_id",
    select: `l.id::text as id, l.user_id::text as "userId", l.planned_date::text as date,
             l.title, l.tentative_amount::text as "tentativeAmount"`,
    order: "l.planned_date desc nulls last, l.id",
  },
  shopping_items: {
    from: `public.shopping_items i
           join public.shopping_lists l on l.id = i.list_id and l.user_id = i.user_id`,
    date: "l.planned_date",
    userId: "i.user_id",
    select: `i.id::text as id, i.user_id::text as "userId", i.list_id::text as "listId",
             l.planned_date::text as date, i.name, i.quantity::text as quantity, i.unit,
             i.price::text as price, i.is_purchased as "isPurchased", i.sort_order as "sortOrder"`,
    order: "l.planned_date desc nulls last, i.sort_order, i.id",
  },
  product_price_logs: {
    from: "public.product_price_logs p",
    date: "p.price_date",
    userId: "p.user_id",
    select: `p.id::text as id, p.price_date::text as date, p.product_name as "productName",
             p.total_price::text as "totalPrice", p.currency, p.category, p.brand_name as "brandName",
             p.shop_name as store, p.quantity::text as quantity, p.unit,
             p.unit_price::text as "unitPrice", p.source, p.notes, p.archived_at::text as "archivedAt"`,
    order: "p.price_date desc, p.product_name, p.id",
  },
  master_products: {
    from: "public.product_price_logs p",
    date: "p.price_date",
    userId: "p.user_id",
    select: `distinct on (lower(trim(p.product_name))) p.id::text as id,
             p.product_name as name, coalesce(p.category, 'Uncategorized') as category,
             coalesce(p.unit, '') as unit, p.unit_price::text as "unitPrice",
             p.currency, p.price_date::text as "lastSeen",
             count(*) over (partition by lower(trim(p.product_name)))::text as "priceEntries"`,
    order: "lower(trim(p.product_name)), p.price_date desc, p.id desc",
    count: "count(distinct lower(trim(p.product_name)))",
    filter: "and nullif(trim(p.product_name), '') is not null",
  },
  master_stores: {
    from: "public.product_price_logs p",
    date: "p.price_date",
    userId: "p.user_id",
    select: `distinct on (lower(trim(p.shop_name))) p.id::text as id,
             p.shop_name as name, p.price_date::text as "lastSeen",
             count(*) over (partition by lower(trim(p.shop_name)))::text as "priceEntries"`,
    order: "lower(trim(p.shop_name)), p.price_date desc, p.id desc",
    count: "count(distinct lower(trim(p.shop_name)))",
    filter: "and nullif(trim(p.shop_name), '') is not null",
  },
} satisfies Record<string, DatasetQuery>;

type FinanceDataset = keyof typeof DATASETS;

let pool: pg.Pool | undefined;

function sourceUserId(): string {
  const value = process.env.FINANCE_SOURCE_USER_ID ?? "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new Error("Set FINANCE_SOURCE_USER_ID to the authorized source account UUID.");
  }
  return value;
}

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

function databaseFailureHint(code: string): string {
  if (code === "28P01" || code === "28000" || code === "28001") {
    return "The source database rejected the reader login. Check the rotated password and Transaction Pooler username.";
  }
  if (code === "42501") {
    return "The reader role lacks access to a requested table or row. Check its SELECT grants and user-scoped policies.";
  }
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") {
    return "The source database host could not be resolved. Check the pooler host in FINANCE_SOURCE_DB_URL.";
  }
  if (code === "ECONNREFUSED" || code === "ECONNRESET" || code === "ETIMEDOUT") {
    return "The source database could not be reached. Check the pooler host, port, and network availability.";
  }
  if (code.includes("TLS") || code.includes("CERT") || code.includes("SSL") || code.includes("VERIFY")) {
    return "The source database TLS certificate could not be verified. Check the pooler host and CA certificate setting.";
  }
  if (code === "42P01") {
    return "A requested table is missing from the connected source database. Check that FINANCE_SOURCE_DB_URL points to the source project.";
  }
  if (code === "42703") {
    return "A requested column is missing from the source schema. Check the source table columns against the configured reports.";
  }
  return "Could not load the external finance data. Check the source database connection and reader role.";
}

function sourcePool(): pg.Pool {
  const connectionString = process.env.FINANCE_SOURCE_DB_URL;
  if (!connectionString) {
    throw new Error("Set FINANCE_SOURCE_DB_URL to the source project's read-only PostgreSQL connection.");
  }
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error("FINANCE_SOURCE_DB_URL must be a valid PostgreSQL connection URI.");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("FINANCE_SOURCE_DB_URL must use the PostgreSQL protocol.");
  }
  if (!pool) {
    const caCertificate = process.env.FINANCE_SOURCE_DB_CA_CERT_BASE64
      ? Buffer.from(process.env.FINANCE_SOURCE_DB_CA_CERT_BASE64, "base64").toString("utf8")
      : undefined;
    if (caCertificate && (!caCertificate.includes("-----BEGIN CERTIFICATE-----") ||
      !caCertificate.includes("-----END CERTIFICATE-----"))) {
      throw new Error("FINANCE_SOURCE_DB_CA_CERT_BASE64 must contain a base64-encoded PEM certificate.");
    }
    pool = new Pool({
      connectionString,
      ssl: { rejectUnauthorized: true, ...(caCertificate ? { ca: caCertificate } : {}) },
      max: 1,
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 10000,
      statement_timeout: 15000,
    });
  }
  return pool;
}

function dateParameter(value: string | null): string | null {
  if (value === null) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Date filters must use YYYY-MM-DD.");
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error("Date filters must be valid calendar dates.");
  }
  return value;
}

function requestQuery(request: ApiRequest, host: string): Query {
  const url = new URL(request.url ?? "/api/finance-source", `https://${host || "localhost"}`);
  const dataset = url.searchParams.get("dataset") ?? "payments";
  if (!Object.prototype.hasOwnProperty.call(DATASETS, dataset)) {
    throw new Error("Choose a supported source dataset.");
  }
  const rawOffset = url.searchParams.get("offset") ?? "0";
  const rawLimit = url.searchParams.get("limit") ?? String(PAGE_SIZE);
  const offset = Number(rawOffset);
  const limit = Number(rawLimit);
  if (!Number.isInteger(offset) || offset < 0 || offset > MAX_OFFSET) {
    throw new Error(`Offset must be between 0 and ${MAX_OFFSET}.`);
  }
  if (limit !== PAGE_SIZE) throw new Error(`Page size must be ${PAGE_SIZE}.`);
  const from = dateParameter(url.searchParams.get("from"));
  const to = dateParameter(url.searchParams.get("to"));
  if (from && to && from > to) throw new Error("The start date must not be after the end date.");
  return { dataset: dataset as FinanceDataset, from, to, offset };
}

export default async function financeSourceHandler(request: ApiRequest, response: ApiResponse) {
  if (request.method === "POST") {
    if (!isAuthenticated(request)) { respond(response, 401, { error: "Your Daybook session expired. Enter the access password again." }); return; }
    if (!isSameOrigin(request)) { respond(response, 403, { error: "This request must come from the Daybook site." }); return; }
    const body = request.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) { respond(response, 400, { error: "Provide a valid action and record details." }); return; }
    const input = body as Record<string, unknown>;
    const action = typeof input.action === "string" ? input.action : "";
    let writeClient: pg.PoolClient | undefined;
    let transactionOpen = false;
    try {
      writeClient = await sourcePool().connect();
      await writeClient.query("begin");
      transactionOpen = true;
      if (action === "shopping-item-purchased") {
        const itemId = typeof input.itemId === "string" ? input.itemId.trim() : "";
        if (!itemId || itemId.length > 128 || typeof input.isPurchased !== "boolean") {
          await writeClient.query("rollback"); transactionOpen = false;
          respond(response, 400, { error: "Provide a valid shopping item ID and boolean purchased status." }); return;
        }
        const result = await writeClient.query(
          `update public.shopping_items i set is_purchased = $2 where i.id::text = $1 and i.user_id = $3::uuid and exists (select 1 from public.shopping_lists l where l.id = i.list_id and l.user_id = i.user_id) returning i.id::text as id, i.is_purchased as "isPurchased"`,
          [itemId, input.isPurchased, sourceUserId()],
        );
        if (result.rowCount !== 1) { await writeClient.query("rollback"); transactionOpen = false; respond(response, 404, { error: "Shopping item was not found in the external database." }); return; }
        await writeClient.query("commit"); transactionOpen = false;
        respond(response, 200, { item: result.rows[0] }); return;
      }
      if (action === "createPayment" || action === "updatePayment") {
        const paymentId = typeof input.paymentId === "string" ? input.paymentId.trim() : "";
        const date = typeof input.date === "string" ? input.date : "";
        const traderName = typeof input.traderName === "string" ? input.traderName.trim().slice(0, 120) : "";
        const category = typeof input.category === "string" ? input.category.trim().slice(0, 100) : "";
        const amount = Number(input.amount);
        const notes = typeof input.notes === "string" ? input.notes.trim().slice(0, 5000) : "";
        const method = typeof input.method === "string" ? input.method.trim().slice(0, 60) : "";
        const account = typeof input.account === "string" ? input.account.trim().slice(0, 120) : "";
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !traderName || !category || !Number.isFinite(amount) || amount < 0 ||
            (action === "updatePayment" && !/^[0-9a-f-]{36}$|^\d{1,18}$/i.test(paymentId))) {
          await writeClient.query("rollback"); transactionOpen = false;
          respond(response, 400, { error: "Enter a valid date, shop, category and non-negative amount." }); return;
        }
        const columnRows = await writeClient.query("select column_name from information_schema.columns where table_schema = 'public' and table_name = 'payments'");
        const has = new Set(columnRows.rows.map((row: { column_name: string }) => row.column_name));
        const notesColumn = ["notes", "description", "memo"].find((name) => has.has(name));
        const fields: [string, unknown][] = [["date", date], ["amount", amount], ["category", category], ["trader_name", traderName], ["method", method || null], ["account", account || null]];
        if (notesColumn) fields.push([notesColumn, notes || null]);
        const usable = fields.filter(([name]) => has.has(name));
        if (action === "updatePayment") {
          const setSql = usable.map(([name], index) => `"${name}" = $${index + 3}`).join(", ");
          const result = await writeClient.query(
            `update public.payments set ${setSql} where id::text = $1 and user_id = $2::uuid returning id::text as id`,
            [paymentId, sourceUserId(), ...usable.map(([, value]) => value)],
          );
          if (result.rowCount !== 1) { await writeClient.query("rollback"); transactionOpen = false; respond(response, 404, { error: "Payment was not found in the external database." }); return; }
          await writeClient.query("commit"); transactionOpen = false;
          respond(response, 200, { payment: result.rows[0] }); return;
        }
        const template = await writeClient.query("select type, status, payee from public.payments where user_id = $1::uuid and lower(status) = 'paid' order by date desc limit 1", [sourceUserId()]);
        const row = template.rows[0] as { type?: string; status?: string } | undefined;
        const extras: [string, unknown][] = [["user_id", sourceUserId()], ["currency", "INR"], ["payee", traderName], ["type", row?.type ?? "expense"], ["status", row?.status ?? "paid"]];
        const all = [...usable, ...extras.filter(([name]) => has.has(name))];
        const insertSql = `insert into public.payments (${all.map(([name]) => `"${name}"`).join(", ")}) values (${all.map(([name], index) => name === "user_id" ? `$${index + 1}::uuid` : name === "date" ? `$${index + 1}::date` : `$${index + 1}`).join(", ")}) returning id::text as id`;
        const result = await writeClient.query(insertSql, all.map(([, value]) => value));
        await writeClient.query("commit"); transactionOpen = false;
        respond(response, 200, { payment: result.rows[0] }); return;
      }
      if (!["price-create", "price-update", "price-archive", "price-restore", "price-delete"].includes(action)) {
        await writeClient.query("rollback"); transactionOpen = false;
        respond(response, 400, { error: "Choose a supported external record action." }); return;
      }
      const recordId = typeof input.id === "string" ? input.id.trim() : "";
      if (action !== "price-create" && (!/^[0-9a-f-]{36}$/i.test(recordId))) {
        await writeClient.query("rollback"); transactionOpen = false;
        respond(response, 400, { error: "A valid price-history record ID is required." }); return;
      }
      if (action === "price-delete" || action === "price-archive" || action === "price-restore") {
        const sql = action === "price-delete"
          ? "delete from public.product_price_logs where id = $1::uuid and user_id = $2::uuid returning id::text as id"
          : "update public.product_price_logs set archived_at = " + (action === "price-archive" ? "now()" : "null") + ", updated_at = now() where id = $1::uuid and user_id = $2::uuid returning id::text as id, archived_at::text as \"archivedAt\"";
        const result = await writeClient.query(sql, [recordId, sourceUserId()]);
        if (result.rowCount !== 1) { await writeClient.query("rollback"); transactionOpen = false; respond(response, 404, { error: "Price-history record was not found in the external database." }); return; }
        await writeClient.query("commit"); transactionOpen = false;
        respond(response, 200, { record: result.rows[0] }); return;
      }
      const productName = typeof input.productName === "string" ? input.productName.trim() : "";
      const date = typeof input.date === "string" ? input.date : "";
      const totalPrice = Number(input.totalPrice);
      const quantity = input.quantity === null || input.quantity === undefined || input.quantity === "" ? null : Number(input.quantity);
      const unitPrice = input.unitPrice === null || input.unitPrice === undefined || input.unitPrice === "" ? null : Number(input.unitPrice);
      const currency = typeof input.currency === "string" ? input.currency.trim().toUpperCase() : "INR";
      if (!productName || productName.length > 200 || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          !Number.isFinite(totalPrice) || totalPrice < 0 || !/^[A-Z]{3}$/.test(currency) ||
          (quantity !== null && (!Number.isFinite(quantity) || quantity <= 0)) ||
          (unitPrice !== null && (!Number.isFinite(unitPrice) || unitPrice < 0))) {
        await writeClient.query("rollback"); transactionOpen = false;
        respond(response, 400, { error: "Enter a product, valid date, non-negative total price, three-letter currency, and valid optional quantity/unit price." }); return;
      }
      const values = [
        sourceUserId(), productName, date, totalPrice, currency,
        typeof input.category === "string" ? input.category.trim().slice(0, 100) || null : null,
        typeof input.brandName === "string" ? input.brandName.trim().slice(0, 150) || null : null,
        typeof input.store === "string" ? input.store.trim().slice(0, 200) || null : null,
        quantity, typeof input.unit === "string" ? input.unit.trim().slice(0, 40) || null : null,
        unitPrice, typeof input.source === "string" ? input.source.trim().slice(0, 80) || "manual" : "manual",
        typeof input.notes === "string" ? input.notes.trim().slice(0, 2000) || null : null,
      ];
      const sql = action === "price-create"
        ? `insert into public.product_price_logs (user_id, product_name, price_date, total_price, currency, category, brand_name, shop_name, quantity, unit, unit_price, source, notes)
           values ($1::uuid,$2,$3::date,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
           returning id::text as id, price_date::text as date, product_name as "productName", total_price::text as "totalPrice", currency, category, brand_name as "brandName", shop_name as store, quantity::text as quantity, unit, unit_price::text as "unitPrice", source, notes, archived_at::text as "archivedAt"`
        : `update public.product_price_logs set product_name=$2, price_date=$3::date, total_price=$4, currency=$5, category=$6, brand_name=$7, shop_name=$8, quantity=$9, unit=$10, unit_price=$11, source=$12, notes=$13, updated_at=now()
           where id=$14::uuid and user_id=$1::uuid
           returning id::text as id, price_date::text as date, product_name as "productName", total_price::text as "totalPrice", currency, category, brand_name as "brandName", shop_name as store, quantity::text as quantity, unit, unit_price::text as "unitPrice", source, notes, archived_at::text as "archivedAt"`;
      const result = await writeClient.query(sql, action === "price-create" ? values : [...values, recordId]);
      if (result.rowCount !== 1) { await writeClient.query("rollback"); transactionOpen = false; respond(response, 404, { error: "Price-history record was not found in the external database." }); return; }
      await writeClient.query("commit"); transactionOpen = false;
      respond(response, 200, { record: result.rows[0] });
    } catch (caught) {
      if (writeClient && transactionOpen) { try { await writeClient.query("rollback"); } catch { /* preserve original error */ } }
      const code = typeof caught === "object" && caught !== null && "code" in caught && typeof caught.code === "string" ? caught.code : "unknown";
      console.error("External finance source write failed:", code);
      const safeCode = /^[A-Z0-9_]+$/.test(code) ? code : "unknown";
      respond(response, 503, { error: databaseFailureHint(safeCode) + " (code: " + safeCode + ")" });
    } finally { writeClient?.release(); }
    return;
  }
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET, POST");
    respond(response, 405, { error: "Only GET and POST requests are supported." });
    return;
  }
  if (!isAuthenticated(request)) {
    respond(response, 401, { error: "Your Daybook session expired. Enter the access password again." });
    return;
  }
  if (header(request, "origin") && !isSameOrigin(request)) {
    respond(response, 403, { error: "This request must come from the Daybook site." });
    return;
  }

  let client: pg.PoolClient | undefined;
  let transactionOpen = false;
  try {
    const query = requestQuery(request, header(request, "x-forwarded-host").split(",")[0]?.trim() || header(request, "host"));
    const dataset: DatasetQuery = DATASETS[query.dataset];
    client = await sourcePool().connect();
    await client.query("begin read only");
    transactionOpen = true;
    const filterValues = [query.from, query.to, sourceUserId()];
    const where = `where ($1::date is null or ${dataset.date} >= $1::date)
                   and ($2::date is null or ${dataset.date} <= $2::date)
                   and ${dataset.userId} = $3::uuid\n                   ${dataset.filter ?? ""}`;
    const countResult = await client.query<{ count: string }>(
      `select ${dataset.count ?? "count(*)"}::text as count from ${dataset.from} ${where}`,
      filterValues,
    );
    const total = Number(countResult.rows[0]?.count);
    if (!Number.isSafeInteger(total) || total < 0) throw new Error("The source record count was invalid.");
    const recordsResult = await client.query(
      `select ${dataset.select}
       from ${dataset.from}
       ${where}
       order by ${dataset.order}
       limit $4 offset $5`,
      [...filterValues, PAGE_SIZE, query.offset],
    );
    await client.query("commit");
    transactionOpen = false;
    respond(response, 200, {
      dataset: query.dataset,
      records: recordsResult.rows,
      total,
      hasMore: query.offset + recordsResult.rows.length < total,
    });
  } catch (caught) {
    if (client && transactionOpen) {
      try {
        await client.query("rollback");
      } catch (rollbackError) {
        const code = typeof rollbackError === "object" && rollbackError !== null && "code" in rollbackError
          ? rollbackError.code : "unknown";
        console.error("External finance source rollback failed:", code);
      }
    }
    if (caught instanceof Error &&
      (caught.message.startsWith("Set FINANCE_SOURCE_") ||
        caught.message.startsWith("FINANCE_SOURCE_DB_URL") ||
        caught.message.startsWith("FINANCE_SOURCE_DB_CA_CERT_BASE64"))) {
      respond(response, 503, { error: caught.message });
      return;
    }
    if (caught instanceof Error &&
      (caught.message.startsWith("Date filters") || caught.message.startsWith("The start date") ||
        caught.message.startsWith("Offset") || caught.message.startsWith("Page size") ||
        caught.message.startsWith("Choose a supported"))) {
      respond(response, 400, { error: caught.message });
      return;
    }
    const code = typeof caught === "object" && caught !== null && "code" in caught && typeof caught.code === "string"
      ? caught.code : "unknown";
    console.error("External finance source query failed:", code);
    const safeCode = /^[A-Z0-9_]+$/.test(code) ? code : "unknown";
    respond(response, 503, { error: `${databaseFailureHint(safeCode)} (code: ${safeCode})` });
  } finally {
    client?.release();
  }
}
