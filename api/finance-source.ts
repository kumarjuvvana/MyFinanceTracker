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
}

const DATASETS = {
  payments: {
    from: "public.payments p",
    date: "p.date",
    userId: "p.user_id",
    select: `p.id::text as id, p.user_id::text as "userId", p.date::text as date,
             p.amount::text as amount, p.currency, p.category, p.payee, p.trader_name as "traderName",
             p.method, p.type, p.status, p.account, p.quantity::text as quantity, p.unit, p.notes`,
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
    select: `p.id::text as id, p.user_id::text as "userId", p.product_name as "productName",
             p.price_date::text as "priceDate", p.total_price::text as "totalPrice", p.currency,
             p.category, p.brand_name as "brandName", p.shop_name as "shopName",
             p.quantity::text as quantity, p.unit, p.unit_price::text as "unitPrice",
             p.source, p.payment_id::text as "paymentId", p.notes`,
    order: "p.price_date desc, p.product_name, p.id",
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
    if (!body || typeof body !== "object" || Array.isArray(body)) { respond(response, 400, { error: "Provide a valid external finance write request." }); return; }
    const input = body as Record<string, unknown>;
    const action = typeof input.action === "string" ? input.action : "";
    if (action === "createProductPriceLog" || action === "updateProductPriceLog" || action === "deleteProductPriceLog") {
      const recordId = typeof input.recordId === "string" ? input.recordId.trim() : "";
      if (action !== "createProductPriceLog" && (!recordId || recordId.length > 128)) {
        respond(response, 400, { error: "Provide a valid external price record ID." }); return;
      }
      let priceClient: pg.PoolClient | undefined;
      let priceTransactionOpen = false;
      try {
        priceClient = await sourcePool().connect();
        await priceClient.query("begin");
        priceTransactionOpen = true;
        const userId = sourceUserId();
        if (action === "deleteProductPriceLog") {
          const deleted = await priceClient.query(
            `delete from public.product_price_logs where id::text = $1 and user_id = $2::uuid returning id::text as id`,
            [recordId, userId],
          );
          if (deleted.rowCount !== 1) {
            await priceClient.query("rollback"); priceTransactionOpen = false;
            respond(response, 404, { error: "The external product price record was not found for this account." }); return;
          }
          await priceClient.query("commit"); priceTransactionOpen = false;
          respond(response, 200, { deletedId: deleted.rows[0].id }); return;
        }
        const productName = typeof input.productName === "string" ? input.productName.trim() : "";
        const priceDate = typeof input.priceDate === "string" ? input.priceDate.trim() : "";
        let parsedDate: string | null = null;
        try { parsedDate = dateParameter(priceDate); } catch { parsedDate = null; }
        const totalPrice = Number(input.totalPrice);
        const currency = typeof input.currency === "string" ? input.currency.trim().toUpperCase() : "INR";
        const optionalText = (key: string, max: number): string | null => {
          const value = input[key];
          if (value === undefined || value === null || value === "") return null;
          return typeof value === "string" ? value.trim().slice(0, max) || null : null;
        };
        const optionalNumber = (key: string): number | null => {
          const value = input[key];
          if (value === undefined || value === null || value === "") return null;
          const parsed = Number(value);
          return Number.isFinite(parsed) && parsed >= 0 ? parsed : Number.NaN;
        };
        const category = optionalText("category", 120);
        const brandName = optionalText("brandName", 160);
        const shopName = optionalText("shopName", 160);
        const quantity = optionalNumber("quantity");
        const unit = optionalText("unit", 40);
        const unitPrice = optionalNumber("unitPrice");
        const source = optionalText("source", 80) ?? "manual";
        const paymentId = optionalText("paymentId", 64);
        const notes = optionalText("notes", 5000);
        const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
        if (!productName || productName.length > 160 || !parsedDate || !Number.isFinite(totalPrice) ||
          totalPrice < 0 || totalPrice > 100000000 || !/^[A-Z]{3}$/.test(currency) ||
          Number.isNaN(quantity) || Number.isNaN(unitPrice) || (paymentId !== null && !uuidPattern.test(paymentId))) {
          await priceClient.query("rollback"); priceTransactionOpen = false;
          respond(response, 400, { error: "Enter a valid product, date, total price, currency, optional quantity and unit price. Payment reference must be a UUID." }); return;
        }
        const result = action === "updateProductPriceLog"
          ? await priceClient.query(
              `update public.product_price_logs set product_name=$1, price_date=$2::date, total_price=$3::numeric,
                 currency=$4, category=$5, brand_name=$6, shop_name=$7, quantity=$8::numeric, unit=$9,
                 unit_price=$10::numeric, source=$11, payment_id=$12::uuid, notes=$13, updated_at=now()
               where id::text=$14 and user_id=$15::uuid
               returning id::text as id, product_name as "productName", price_date::text as "priceDate",
                 total_price::text as "totalPrice", currency, category, brand_name as "brandName",
                 shop_name as "shopName", quantity::text as quantity, unit, unit_price::text as "unitPrice",
                 source, payment_id::text as "paymentId", notes`,
              [productName, parsedDate, totalPrice, currency, category, brandName, shopName, quantity, unit, unitPrice, source, paymentId, notes, recordId, userId],
            )
          : await priceClient.query(
              `insert into public.product_price_logs
                 (user_id, product_name, price_date, total_price, currency, category, brand_name, shop_name,
                  quantity, unit, unit_price, source, payment_id, notes)
               values ($1::uuid,$2,$3::date,$4::numeric,$5,$6,$7,$8,$9::numeric,$10,$11::numeric,$12,$13::uuid,$14)
               returning id::text as id, product_name as "productName", price_date::text as "priceDate",
                 total_price::text as "totalPrice", currency, category, brand_name as "brandName",
                 shop_name as "shopName", quantity::text as quantity, unit, unit_price::text as "unitPrice",
                 source, payment_id::text as "paymentId", notes`,
              [userId, productName, parsedDate, totalPrice, currency, category, brandName, shopName, quantity, unit, unitPrice, source, paymentId, notes],
            );
        if (action === "updateProductPriceLog" && result.rowCount !== 1) {
          await priceClient.query("rollback"); priceTransactionOpen = false;
          respond(response, 404, { error: "The external product price record was not found for this account." }); return;
        }
        await priceClient.query("commit"); priceTransactionOpen = false;
        respond(response, action === "createProductPriceLog" ? 201 : 200, { record: result.rows[0] });
      } catch (caught) {
        if (priceClient && priceTransactionOpen) { try { await priceClient.query("rollback"); } catch { /* preserve original error */ } }
        const code = typeof caught === "object" && caught !== null && "code" in caught && typeof caught.code === "string" ? caught.code : "unknown";
        console.error("External product price history write failed:", code);
        const safeCode = /^[A-Z0-9_]+$/.test(code) ? code : "unknown";
        respond(response, 503, { error: databaseFailureHint(safeCode) + " (code: " + safeCode + ")" });
      } finally { priceClient?.release(); }
      return;
    }
    if (action === "updatePayment" || action === "createPayment") {
      const paymentId = typeof input.paymentId === "string" ? input.paymentId.trim() : "";
      const dateText = typeof input.date === "string" ? input.date.trim() : "";
      let date: string | null = null;
      try { date = dateParameter(dateText); } catch { date = null; }
      const amount = typeof input.amount === "number" ? input.amount : Number(input.amount);
      const category = typeof input.category === "string" ? input.category.trim() : "";
      const traderName = typeof input.traderName === "string" ? input.traderName.trim() : "";
      const notes = typeof input.notes === "string" ? input.notes.trim() : "";
      const method = typeof input.method === "string" ? input.method.trim() : "";
      const account = typeof input.account === "string" ? input.account.trim() : "";
      const currency = typeof input.currency === "string" ? input.currency.trim().toUpperCase() : action === "updatePayment" ? null : "INR";
      const type = typeof input.type === "string" ? input.type.trim() : action === "updatePayment" ? null : "Bill";
      const status = typeof input.status === "string" ? input.status.trim() : action === "updatePayment" ? null : "paid";
      const quantityText = input.quantity === undefined || input.quantity === null || input.quantity === "" ? null : String(input.quantity);
      const quantity = quantityText === null ? null : Number(quantityText);
      const unit = typeof input.unit === "string" ? input.unit.trim() : action === "updatePayment" ? null : "";
      if ((action === "updatePayment" && (!paymentId || paymentId.length > 128)) ||
        !date || !Number.isFinite(amount) || amount < 0 || amount > 100000000 ||
        !category || category.length > 120 || !traderName || traderName.length > 160 ||
        method.length > 80 || account.length > 160 || notes.length > 5000 ||
        (currency !== null && !/^[A-Z]{3}$/.test(currency)) || (type !== null && (!type || type.length > 60)) || (status !== null && (!status || status.length > 60)) ||
        (quantity !== null && (!Number.isFinite(quantity) || quantity < 0 || quantity > 1000000)) || (unit !== null && unit.length > 40)) {
        respond(response, 400, { error: "Enter a valid date, non-negative amount, currency, category, payee / trader, type and status. Notes may contain up to 5,000 characters." }); return;
      }
      let paymentClient: pg.PoolClient | undefined;
      let paymentTransactionOpen = false;
      try {
        paymentClient = await sourcePool().connect();
        await paymentClient.query("begin");
        paymentTransactionOpen = true;
        const userId = sourceUserId();
        const result = action === "updatePayment"
          ? await paymentClient.query(
              `update public.payments p
               set date = $1::date, amount = $2::numeric, currency = $3, category = $4, payee = $5,
                   trader_name = $5, method = $6, type = $7, status = $8, account = $9,
                   quantity = $10::numeric, unit = $11, notes = $12, updated_at = now()
               where p.id::text = $13 and p.user_id = $14::uuid
               returning p.id::text as id, p.date::text as date, p.amount::text as amount, p.currency,
                         p.category, p.payee, p.trader_name as "traderName", p.type, p.status,
                         p.notes, p.method, p.account, p.quantity::text as quantity, p.unit`,
              [date, amount, currency, category, traderName, method, type, status, account, quantity, unit, notes, paymentId, userId],
            )
          : await paymentClient.query(
              `insert into public.payments
                 (user_id, date, amount, currency, category, payee, trader_name, method, type, status, notes, account, quantity, unit)
               values ($13::uuid, $1::date, $2::numeric, $3, $4, $5, $5, $6, $7, $8, $12, $9, $10::numeric, $11)
               returning id::text as id, date::text as date, amount::text as amount, currency,
                         category, payee, trader_name as "traderName", type, status, notes, method, account,
                         quantity::text as quantity, unit`,
              [date, amount, currency, category, traderName, method, type, status, account, quantity, unit, notes, userId],
            );
        if (action === "updatePayment" && result.rowCount !== 1) {
          await paymentClient.query("rollback"); paymentTransactionOpen = false;
          respond(response, 404, { error: "The external payment was not found for this account." }); return;
        }
        await paymentClient.query("commit"); paymentTransactionOpen = false;
        respond(response, action === "createPayment" ? 201 : 200, { payment: result.rows[0] });
      } catch (caught) {
        if (paymentClient && paymentTransactionOpen) { try { await paymentClient.query("rollback"); } catch { /* preserve original error */ } }
        const code = typeof caught === "object" && caught !== null && "code" in caught && typeof caught.code === "string" ? caught.code : "unknown";
        console.error("External payment history write failed:", code);
        const safeCode = /^[A-Z0-9_]+$/.test(code) ? code : "unknown";
        respond(response, 503, { error: databaseFailureHint(safeCode) + " (code: " + safeCode + ")" });
      } finally { paymentClient?.release(); }
      return;
    }
    const itemId = typeof input.itemId === "string" ? input.itemId.trim() : "";
    if (!itemId || itemId.length > 128 || typeof input.isPurchased !== "boolean") { respond(response, 400, { error: "Provide a valid shopping item ID and boolean purchased status." }); return; }
    let writeClient: pg.PoolClient | undefined;
    let transactionOpen = false;
    try {
      writeClient = await sourcePool().connect();
      await writeClient.query("begin");
      transactionOpen = true;
      const result = await writeClient.query(
        `update public.shopping_items i set is_purchased = $2 where i.id::text = $1 and i.user_id = $3::uuid and exists (select 1 from public.shopping_lists l where l.id = i.list_id and l.user_id = i.user_id) returning i.id::text as id, i.is_purchased as "isPurchased"` ,
        [itemId, input.isPurchased, sourceUserId()],
      );
      if (result.rowCount !== 1) { await writeClient.query("rollback"); transactionOpen = false; respond(response, 404, { error: "Shopping item was not found in the external database." }); return; }
      await writeClient.query("commit"); transactionOpen = false;
      respond(response, 200, { item: result.rows[0] });
    } catch (caught) {
      if (writeClient && transactionOpen) { try { await writeClient.query("rollback"); } catch { /* preserve original error */ } }
      const code = typeof caught === "object" && caught !== null && "code" in caught && typeof caught.code === "string" ? caught.code : "unknown";
      console.error("External shopping item update failed:", code);
      const safeCode = /^[A-Z0-9_]+$/.test(code) ? code : "unknown";
      respond(response, 503, { error: databaseFailureHint(safeCode) + " (code: " + safeCode + ")" });
    } finally { writeClient?.release(); }
    return;
  }
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET, POST");
    respond(response, 405, { error: "Only GET requests are supported." });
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
    const dataset = DATASETS[query.dataset];
    client = await sourcePool().connect();
    await client.query("begin read only");
    transactionOpen = true;
    const filterValues = [query.from, query.to, sourceUserId()];
    const where = `where ($1::date is null or ${dataset.date} >= $1::date)
                   and ($2::date is null or ${dataset.date} <= $2::date)
                   and ${dataset.userId} = $3::uuid`;
    const countResult = await client.query<{ count: string }>(
      `select count(*)::text as count from ${dataset.from} ${where}`,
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
