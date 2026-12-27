import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
import { isAuthenticated, isSameOrigin } from "../src/lib/dataAuth.js";
import { loadUnlockedDatabaseConnectionProfile, loadUnlockedDatabaseConnectionProfiles } from "../server/databaseConnections.js";
import { inspectSqlStatement, sqlConfirmationPhrase } from "./databaseSql.js";
import { isDocumentFileAttachment, isDocumentStoragePath, MAX_DOCUMENT_ATTACHMENTS, MAX_DOCUMENT_FILE_BYTES } from "../src/lib/documentFiles.js";
import { validateData } from "../src/lib/data.js";
import type { FamilyMember, FamilyRelationshipLink } from "../src/types.js";
import { getProfileStorageCredentials, measureBucketUsage } from "../server/documentStorage.js";

const { Client, Pool } = pg;
const PROTECTED_TABLES = new Set(["daybook_data", "daybook_state", "credential_vault", "database_connection_vault"]);
const VEHICLE_PROFILE_TABLES = [
  "vehicles",
  "alerts",
  "certificates",
  "expenses",
  "fuel_consumptions",
  "insurance_policies",
  "monthly_targets",
  "odometer_logs",
  "services",
  "travel_logs",
] as const;
const MAX_VEHICLE_PROFILE_ROWS = 1000;
const IDENTIFIER_PATTERN = /^[a-z_][a-z0-9_]*$/i;
const MAX_PAGE_SIZE = 50;
const MAX_DOCUMENT_MODULE_RECORDS = 5000;
const DOCUMENT_MODULES = ["Documents", "Personal Documents", "Account credentials"] as const;
const FAMILY_PROFILE_NAME = "kiran-families-manager";
const FAMILY_TABLES = ["family_members", "family_relationships"] as const;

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

let pool: pg.Pool | undefined;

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

function parseSupabaseConnectionString(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2000) return null;
  try {
    const url = new URL(value);
    const isSupabaseHost =
      /^db\.[a-z0-9-]+\.supabase\.co$/i.test(url.hostname) ||
      /^[a-z0-9-]+\.pooler\.supabase\.com$/i.test(url.hostname);
    if ((url.protocol !== "postgres:" && url.protocol !== "postgresql:") ||
      !isSupabaseHost || !["5432", "6543"].includes(url.port) ||
      !url.username || !url.password || !/^\/[^/]+$/.test(url.pathname) || url.hash) return null;

    if (url.search) {
      const options = new URLSearchParams(url.search);
      if ([...options.keys()].some((key) => key !== "sslmode") ||
        (options.has("sslmode") && !["require", "verify-full"].includes(options.get("sslmode") ?? ""))) return null;
      url.search = "";
    }
    return url.toString();
  } catch {
    return null;
  }
}

function parseSupabaseCaCertificate(value: unknown): string | null | undefined {
  if (value === undefined || (typeof value === "string" && !value.trim())) return undefined;
  if (typeof value !== "string" || value.length > 20000) return null;
  const certificate = value.trim();
  return certificate.startsWith("-----BEGIN CERTIFICATE-----") &&
    certificate.endsWith("-----END CERTIFICATE-----")
    ? certificate
    : null;
}

function connectionTestFailureMessage(error: unknown): string {
  const code = typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
    ? error.code
    : "unknown";
  const safeCode = /^[A-Z0-9_]+$/.test(code) ? code : "unknown";
  const hint = safeCode === "28P01" || safeCode === "28000"
    ? "Supabase rejected the username or password."
    : safeCode === "3D000"
      ? "The database name was not found."
      : safeCode === "ENOTFOUND"
        ? "The Supabase database host could not be resolved."
        : safeCode === "ETIMEDOUT" || safeCode === "ECONNREFUSED"
          ? "Could not reach the Supabase database endpoint."
          : safeCode === "SELF_SIGNED_CERT_IN_CHAIN" || safeCode === "UNABLE_TO_VERIFY_LEAF_SIGNATURE"
            ? "The database certificate is not trusted. Add the CA certificate downloaded from this Supabase project's SSL settings and try again."
          : "The connection could not be completed. Check the Supabase connection details.";
  console.error("Supabase connection test failed:", safeCode);
  return `${hint} (code: ${safeCode})`;
}

async function testSupabaseConnection(connectionString: string, caCertificate: string | undefined, response: ApiResponse) {
  const client = new Client({
    connectionString,
    ssl: { rejectUnauthorized: true, ...(caCertificate ? { ca: caCertificate } : {}) },
    connectionTimeoutMillis: 10000,
    query_timeout: 10000,
  });
  try {
    await client.connect();
    const result = await client.query<{ database_name: string }>("select current_database() as database_name");
    await client.end();
    respond(response, 200, { connected: true, database: result.rows[0]?.database_name ?? "" });
  } catch (caught) {
    try {
      await client.end();
    } catch (closeError) {
      const code = typeof closeError === "object" && closeError !== null && "code" in closeError &&
        typeof closeError.code === "string" ? closeError.code : "unknown";
      console.error("Supabase connection test cleanup failed:", /^[A-Z0-9_]+$/.test(code) ? code : "unknown");
    }
    respond(response, 503, { error: connectionTestFailureMessage(caught) });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function quoteIdentifier(value: string): string {
  if (!IDENTIFIER_PATTERN.test(value)) throw new Error("Invalid database identifier.");
  return `"${value}"`;
}

function projectRefFromSupabaseUrl(value: string): string | null {
  try {
    const url = new URL(value);
    const match = url.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i);
    return match?.[1]?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}

function projectRefFromDatabaseUrl(value: string): string | null {
  try {
    const url = new URL(value);
    const directMatch = url.hostname.match(/^db\.([a-z0-9-]+)\.supabase\.co$/i);
    if (directMatch) return directMatch[1].toLowerCase();
    if (/^[a-z0-9-]+\.pooler\.supabase\.com$/i.test(url.hostname)) {
      return decodeURIComponent(url.username).match(/^[^.]+\.([a-z0-9-]+)$/i)?.[1]?.toLowerCase() ?? null;
    }
    return null;
  } catch {
    return null;
  }
}

export function getPool(): pg.Pool {
  const databaseUrl = process.env.SUPABASE_DB_URL;
  const projectUrl = process.env.SUPABASE_URL;
  if (!databaseUrl || !projectUrl) {
    throw new Error("Set SUPABASE_DB_URL and SUPABASE_URL in the server environment to enable database inspection.");
  }
  const configuredRef = projectRefFromSupabaseUrl(projectUrl);
  const databaseRef = projectRefFromDatabaseUrl(databaseUrl);
  if (!configuredRef || configuredRef !== databaseRef) {
    throw new Error("SUPABASE_DB_URL must point to the same Supabase project as SUPABASE_URL.");
  }
  if (!pool) {
    const caCertificate = process.env.SUPABASE_DB_CA_CERT_BASE64
      ? Buffer.from(process.env.SUPABASE_DB_CA_CERT_BASE64, "base64").toString("utf8")
      : undefined;
    if (caCertificate && (!caCertificate.includes("-----BEGIN CERTIFICATE-----") ||
      !caCertificate.includes("-----END CERTIFICATE-----"))) {
      throw new Error("SUPABASE_DB_CA_CERT_BASE64 must contain a base64-encoded PEM certificate.");
    }
    pool = new Pool({
      connectionString: databaseUrl,
      ssl: { rejectUnauthorized: true, ...(caCertificate ? { ca: caCertificate } : {}) },
      max: 2,
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 10000,
      statement_timeout: 15000,
    });
  }
  return pool;
}

async function publicTableExists(client: pg.PoolClient | pg.Client, table: string): Promise<boolean> {
  if (!IDENTIFIER_PATTERN.test(table)) return false;
  const result = await client.query(
    "select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = $1 and c.relkind in ('r', 'p')",
    [table],
  );
  return result.rowCount === 1;
}

async function getPrimaryKey(client: pg.PoolClient | pg.Client, table: string): Promise<string[]> {
  const result = await client.query(
    `select a.attname as name
     from pg_catalog.pg_constraint con
     cross join lateral unnest(con.conkey) with ordinality as key_column(attnum, position)
     join pg_catalog.pg_attribute a on a.attrelid = con.conrelid and a.attnum = key_column.attnum
     where con.contype = 'p'
       and con.conrelid = (select c.oid from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = $1)
     order by key_column.position`,
    [table],
  );
  return result.rows.map((row: { name: string }) => row.name);
}

async function loadCatalog(client: pg.PoolClient) {
  const [tables, routines, triggers] = await Promise.all([
    client.query(
      `select c.relname as name,
              (select count(*)::integer from pg_catalog.pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped) as column_count,
              coalesce(s.n_live_tup, 0)::bigint as estimated_rows
       from pg_catalog.pg_class c
       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
       left join pg_catalog.pg_stat_user_tables s on s.relid = c.oid
       where n.nspname = 'public' and c.relkind in ('r', 'p')
         and c.relname <> all (array['daybook_data', 'daybook_state', 'credential_vault', 'database_connection_vault'])
       order by c.relname`,
    ),
    client.query(
      `select p.oid::text as id,
              p.proname as name,
              pg_catalog.pg_get_function_identity_arguments(p.oid) as arguments,
              case p.prokind when 'p' then 'procedure' when 'a' then 'aggregate' else 'function' end as kind,
              pg_catalog.pg_get_functiondef(p.oid) as definition
       from pg_catalog.pg_proc p
       join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prokind in ('f', 'p')
       order by p.proname`,
    ),
    client.query(
      `select t.tgname as name, c.relname as table_name,
              pg_catalog.pg_get_triggerdef(t.oid, true) as definition
       from pg_catalog.pg_trigger t
       join pg_catalog.pg_class c on c.oid = t.tgrelid
       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and not t.tgisinternal
       order by c.relname, t.tgname`,
    ),
  ]);
  return {
    tables: tables.rows,
    routines: routines.rows,
    triggers: triggers.rows,
  };
}

function validateTableName(value: string | null): value is string {
  return typeof value === "string" && IDENTIFIER_PATTERN.test(value) && !PROTECTED_TABLES.has(value);
}

function validProfileCredentials(body: Record<string, unknown>): body is Record<string, unknown> & {
  profileId: string;
  passphrase: string;
} {
  return typeof body.profileId === "string" && body.profileId.length > 0 && body.profileId.length <= 100 &&
    typeof body.passphrase === "string" && body.passphrase.length >= 16 && body.passphrase.length <= 256;
}

const CODE_COLUMN_PATTERN = /(^|_)(type|category|kind|status|mode|method|class|state|priority|unit)(_id|_code)?$/;
const CODE_COLUMN_TYPES = new Set(["smallint", "integer", "bigint", "text", "character varying", "character"]);
const LOOKUP_LABEL_COLUMNS = ["name", "title", "label", "display_name", "type_name", "description", "text", "value"];
const LOOKUP_KEY_COLUMNS = ["id", "code", "key"];
const MAX_LOOKUP_TABLES = 40;
const MAX_LOOKUP_ROWS = 500;

async function readLookupTable(client: pg.PoolClient | pg.Client, table: string, keyColumn?: string): Promise<Record<string, string> | null> {
  await client.query("savepoint vehicle_lookup");
  try {
    const columns = await client.query(
      "select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position",
      [table],
    );
    const list = columns.rows as { column_name: string; data_type: string }[];
    const names = new Set(list.map((column) => column.column_name));
    const isText = (type: string) => type === "text" || type.startsWith("character");
    const key = keyColumn && names.has(keyColumn) ? keyColumn : LOOKUP_KEY_COLUMNS.find((name) => names.has(name));
    const label = LOOKUP_LABEL_COLUMNS.find((name) => name !== key && list.some((column) => column.column_name === name && isText(column.data_type)))
      ?? list.find((column) => isText(column.data_type) && column.column_name !== key)?.column_name;
    if (!key || !label) {
      await client.query("release savepoint vehicle_lookup");
      return null;
    }
    const result = await client.query(
      `select ${quoteIdentifier(key)} as code, ${quoteIdentifier(label)} as label from public.${quoteIdentifier(table)} limit ${MAX_LOOKUP_ROWS}`,
    );
    await client.query("release savepoint vehicle_lookup");
    const map: Record<string, string> = {};
    for (const row of result.rows as { code: unknown; label: unknown }[]) {
      if (row.code !== null && row.code !== undefined && typeof row.label === "string" && row.label.trim()) map[String(row.code).trim()] = row.label.trim();
    }
    return map;
  } catch {
    console.error("Vehicles lookup table read skipped.");
    try {
      await client.query("rollback to savepoint vehicle_lookup");
    } catch {
      console.error("Vehicles lookup savepoint rollback failed.");
    }
    return null;
  }
}

async function loadVehicleProfileLookups(
  client: pg.PoolClient | pg.Client,
  tables: { name: string; columns: { name: string; dataType: string }[] }[],
): Promise<Record<string, Record<string, string>>> {
  const mainTables = new Set<string>(VEHICLE_PROFILE_TABLES);
  const candidates = tables.flatMap((table) => table.columns
    .filter((column) => CODE_COLUMN_PATTERN.test(column.name.toLowerCase()) && CODE_COLUMN_TYPES.has(column.dataType))
    .map((column) => ({ table: table.name, column: column.name, key: `${table.name}.${column.name}`.toLowerCase() })));
  if (!candidates.length) return {};
  const foreignKeys = await client.query(
    `select src.relname as table_name, att.attname as column_name, ref.relname as ref_table, refatt.attname as ref_column
     from pg_catalog.pg_constraint con
     join pg_catalog.pg_class src on src.oid = con.conrelid
     join pg_catalog.pg_namespace srcns on srcns.oid = src.relnamespace
     join pg_catalog.pg_class ref on ref.oid = con.confrelid
     join pg_catalog.pg_namespace refns on refns.oid = ref.relnamespace
     join pg_catalog.pg_attribute att on att.attrelid = con.conrelid and att.attnum = con.conkey[1]
     join pg_catalog.pg_attribute refatt on refatt.attrelid = con.confrelid and refatt.attnum = con.confkey[1]
     where con.contype = 'f' and cardinality(con.conkey) = 1
       and srcns.nspname = 'public' and refns.nspname = 'public' and src.relname = any($1::text[])`,
    [tables.map((table) => table.name)],
  );
  const foreignTargets = new Map<string, { table: string; column: string }>();
  for (const row of foreignKeys.rows as { table_name: string; column_name: string; ref_table: string; ref_column: string }[]) {
    foreignTargets.set(`${row.table_name}.${row.column_name}`.toLowerCase(), { table: row.ref_table, column: row.ref_column });
  }
  const guessesByKey = new Map<string, string[]>();
  const allGuesses = new Set<string>();
  for (const candidate of candidates) {
    if (foreignTargets.has(candidate.key)) continue;
    const base = candidate.column.toLowerCase().replace(/(_id|_code)$/, "");
    const owner = candidate.table.replace(/s$/, "");
    const guesses = [`${base}s`, `${base}es`, `${base}_master`, `${base}_lookup`, base, `${owner}_${base}s`, `${owner}_${base}`]
      .filter((name) => !mainTables.has(name));
    guessesByKey.set(candidate.key, guesses);
    guesses.forEach((name) => allGuesses.add(name));
  }
  const existing = new Set<string>();
  if (allGuesses.size) {
    const found = await client.query(
      "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' and table_name = any($1::text[])",
      [[...allGuesses]],
    );
    for (const row of found.rows as { table_name: string }[]) existing.add(row.table_name);
  }
  const plans: { key: string; table: string; keyColumn?: string }[] = [];
  for (const candidate of candidates) {
    const target = foreignTargets.get(candidate.key);
    if (target) {
      if (!mainTables.has(target.table)) plans.push({ key: candidate.key, table: target.table, keyColumn: target.column });
      continue;
    }
    const table = guessesByKey.get(candidate.key)?.find((name) => existing.has(name));
    if (table) plans.push({ key: candidate.key, table });
  }
  const lookups: Record<string, Record<string, string>> = {};
  const cache = new Map<string, Record<string, string> | null>();
  for (const plan of plans.slice(0, MAX_LOOKUP_TABLES)) {
    const cacheKey = `${plan.table}|${plan.keyColumn ?? ""}`;
    if (!cache.has(cacheKey)) cache.set(cacheKey, await readLookupTable(client, plan.table, plan.keyColumn));
    const map = cache.get(cacheKey);
    if (map && Object.keys(map).length) lookups[plan.key] = map;
  }
  return lookups;
}

async function readSavedProfileVehicleModule(body: Record<string, unknown>, response: ApiResponse) {
  if (!validProfileCredentials(body)) {
    respond(response, 400, { error: "Unlock the saved database profile to load the Vehicles module." });
    return;
  }
  const profileClient = await getSavedProfileClient(body.profileId, body.passphrase);
  let transactionOpen = false;
  try {
    await profileClient.query("begin read only");
    transactionOpen = true;
    const tables = [];
    for (const table of VEHICLE_PROFILE_TABLES) {
      const exists = await publicTableExists(profileClient, table);
      if (!exists) throw new Error(`The assigned profile is missing the required public table "${table}".`);
      const [columns, primaryKey, count, result] = await Promise.all([
        profileClient.query(
          `select column_name, data_type, udt_name, is_nullable, column_default
           from information_schema.columns
           where table_schema = 'public' and table_name = $1
           order by ordinal_position`,
          [table],
        ),
        getPrimaryKey(profileClient, table),
        profileClient.query(`select count(*)::text as count from public.${quoteIdentifier(table)}`),
        profileClient.query(
          `select * from public.${quoteIdentifier(table)} order by ${quoteIdentifier("id")} limit $1`,
          [MAX_VEHICLE_PROFILE_ROWS + 1],
        ),
      ]);
      tables.push({
        name: table,
        columns: columns.rows.map((column: {
          column_name: string;
          data_type: string;
          udt_name: string;
          is_nullable: "YES" | "NO";
          column_default: string | null;
        }) => ({
          name: column.column_name,
          dataType: column.data_type,
          udtName: column.udt_name,
          nullable: column.is_nullable === "YES",
          defaultValue: column.column_default,
        })),
        primaryKey,
        totalRows: count.rows[0].count,
        truncated: result.rows.length > MAX_VEHICLE_PROFILE_ROWS,
        rows: result.rows.slice(0, MAX_VEHICLE_PROFILE_ROWS),
      });
    }
    let lookups: Record<string, Record<string, string>> = {};
    try {
      lookups = await loadVehicleProfileLookups(profileClient, tables);
    } catch {
      console.error("Vehicles linked-label lookup skipped.");
      await profileClient.query("rollback");
      await profileClient.query("begin read only");
    }
    await profileClient.query("commit");
    transactionOpen = false;
    respond(response, 200, { profileId: body.profileId, tables, lookups });
  } finally {
    if (transactionOpen) {
      try {
        await profileClient.query("rollback");
      } catch {
        console.error("Vehicles profile read-only transaction rollback failed.");
      }
    }
    try {
      await profileClient.end();
    } catch (caught) {
      const code = typeof caught === "object" && caught !== null && "code" in caught && typeof caught.code === "string"
        ? caught.code : "unknown";
      console.error("Vehicles profile connection cleanup failed:", /^[A-Z0-9_]+$/.test(code) ? code : "unknown");
    }
  }
}

function hasAssignedDocumentModules(profile: Awaited<ReturnType<typeof loadUnlockedDatabaseConnectionProfile>>): boolean {
  const assigned = new Set(profile.modules.map((module) => module.trim().toLocaleLowerCase()));
  return profile.name === "mydocumentsmanager" &&
    DOCUMENT_MODULES.every((module) => assigned.has(module.toLocaleLowerCase()));
}

async function getDocumentModulesClient(profileId: string, passphrase: string): Promise<pg.Client> {
  const profile = await loadUnlockedDatabaseConnectionProfile(profileId, passphrase);
  if (!hasAssignedDocumentModules(profile)) {
    throw new Error("The selected saved profile must be named mydocumentsmanager and assigned to Documents, Personal Documents, and Account credentials.");
  }
  const connectionString = parseSupabaseConnectionString(profile.connectionString);
  const caCertificate = parseSupabaseCaCertificate(profile.caCertificate);
  if (!connectionString || caCertificate === null) {
    throw new Error("The saved document database connection profile is invalid.");
  }
  const profileClient = new Client({
    connectionString,
    ssl: { rejectUnauthorized: true, ...(caCertificate ? { ca: caCertificate } : {}) },
    connectionTimeoutMillis: 10000,
    query_timeout: 10000,
    statement_timeout: 15000,
  });
  await profileClient.connect();
  return profileClient;
}

async function readDocumentModulesData(client: pg.Client) {
  const [documents, personalDocuments, credentials, archivedCredentials, categories, credentialVault] = await Promise.all([
    client.query("select record from public.documents order by position, id limit $1", [MAX_DOCUMENT_MODULE_RECORDS + 1]),
    client.query("select record from public.personal_documents order by position, id limit $1", [MAX_DOCUMENT_MODULE_RECORDS + 1]),
    client.query("select record from public.account_credentials order by position, id limit $1", [MAX_DOCUMENT_MODULE_RECORDS + 1]),
    client.query("select record from public.archived_account_credentials order by position, id limit $1", [MAX_DOCUMENT_MODULE_RECORDS + 1]),
    client.query("select record from public.document_categories order by position, id limit $1", [MAX_DOCUMENT_MODULE_RECORDS + 1]),
    client.query("select vault from public.credential_vault where id = 'shared'"),
  ]);
  if ([documents, personalDocuments, credentials, archivedCredentials, categories]
    .some((result) => result.rows.length > MAX_DOCUMENT_MODULE_RECORDS)) {
    throw new Error(`The document database exceeds the supported ${MAX_DOCUMENT_MODULE_RECORDS} records per collection.`);
  }
  const activeCredentials = credentials.rows
    .map((row: { record: Record<string, unknown> }) => row.record)
    .filter((record: Record<string, unknown>) => record.isArchived !== true);
  const archivedCredentialRecords = [
    ...credentials.rows.map((row: { record: Record<string, unknown> }) => row.record)
      .filter((record: Record<string, unknown>) => record.isArchived === true),
    ...archivedCredentials.rows.map((row: { record: Record<string, unknown> }) => row.record),
  ];
  return {
    documents: documents.rows.map((row: { record: Record<string, unknown> }) => row.record),
    personalDocuments: personalDocuments.rows.map((row: { record: Record<string, unknown> }) => row.record),
    accountCredentials: activeCredentials,
    archivedAccountCredentials: archivedCredentialRecords,
    categories: categories.rows.map((row: { record: Record<string, unknown> }) => row.record),
    ...(credentialVault.rows[0] ? { credentialVault: credentialVault.rows[0].vault } : {}),
  };
}

async function readSavedProfileDocumentModules(body: Record<string, unknown>, response: ApiResponse) {
  if (!validProfileCredentials(body)) {
    respond(response, 400, { error: "Unlock the mydocumentsmanager profile to load document modules." });
    return;
  }
  const client = await getDocumentModulesClient(body.profileId, body.passphrase);
  let transactionOpen = false;
  try {
    await client.query("begin read only");
    transactionOpen = true;
    const data = await readDocumentModulesData(client);
    await client.query("commit");
    transactionOpen = false;
    respond(response, 200, data);
  } finally {
    if (transactionOpen) {
      try {
        await client.query("rollback");
      } catch {
        console.error("Document module read-only transaction rollback failed.");
      }
    }
    try {
      await client.end();
    } catch (caught) {
      const code = typeof caught === "object" && caught !== null && "code" in caught && typeof caught.code === "string"
        ? caught.code : "unknown";
      console.error("Document module database connection cleanup failed:", /^[A-Z0-9_]+$/.test(code) ? code : "unknown");
    }
  }
}

function isDocumentModuleCollection(value: unknown): value is "documents" | "personalDocuments" | "accountCredentials" | "categories" {
  return value === "documents" || value === "personalDocuments" || value === "accountCredentials" || value === "categories";
}

function isDocumentModuleAction(value: unknown): value is "upsert" | "archive" | "restore" | "delete" {
  return value === "upsert" || value === "archive" || value === "restore" || value === "delete";
}

function documentCollectionTable(collection: "documents" | "personalDocuments" | "accountCredentials" | "categories"): string {
  if (collection === "personalDocuments") return "personal_documents";
  if (collection === "accountCredentials") return "account_credentials";
  if (collection === "categories") return "document_categories";
  return "documents";
}

async function mutateSavedProfileDocumentModules(body: Record<string, unknown>, response: ApiResponse) {
  if (!validProfileCredentials(body)) {
    respond(response, 400, { error: "Unlock the mydocumentsmanager profile before changing document modules." });
    return;
  }
  if (body.collection === "credentialVault" && body.operation === "clear") {
    const client = await getDocumentModulesClient(body.profileId, body.passphrase);
    let transactionOpen = false;
    try {
      await client.query("begin");
      transactionOpen = true;
      await client.query("delete from public.credential_vault where id = 'shared'");
      await client.query(
        `insert into public.document_activity (id, module, record_id, action)
         values ($1, 'Account credentials', 'shared', 'credential-vault-cleared')`,
        [randomUUID()],
      );
      const data = await readDocumentModulesData(client);
      await client.query("commit");
      transactionOpen = false;
      respond(response, 200, data);
    } finally {
      if (transactionOpen) {
        try {
          await client.query("rollback");
        } catch {
          console.error("Document module mutation rollback failed.");
        }
      }
      try {
        await client.end();
      } catch {
        console.error("Document module database connection cleanup failed.");
      }
    }
    return;
  }
  if (!isDocumentModuleCollection(body.collection) || !isDocumentModuleAction(body.operation) ||
    (body.collection === "categories" && body.operation !== "upsert")) {
    respond(response, 400, { error: "Choose a supported document module collection and action." });
    return;
  }
  const collection = body.collection;
  const action = body.operation;
  const table = documentCollectionTable(collection);
  const id = action === "upsert" && isRecord(body.record) ? body.record.id : body.id;
  if (typeof id !== "string" || !id.trim() || id.length > 200) {
    respond(response, 400, { error: "A valid document record ID is required." });
    return;
  }
  if (action === "upsert" && (!isRecord(body.record) || JSON.stringify(body.record).length > 256000)) {
    respond(response, 400, { error: "Provide a valid document record no larger than 256 KB." });
    return;
  }
  if (action === "upsert" && collection === "categories") {
    const record = body.record as Record<string, unknown>;
    if (typeof record.name !== "string" || !record.name.trim() || record.name.length > 60 ||
      typeof record.description !== "string" || record.description.length > 240 ||
      typeof record.color !== "string" || !/^#[0-9a-f]{6}$/i.test(record.color)) {
      respond(response, 400, { error: "Provide a category name, description, and six-digit hex color." });
      return;
    }
  }
  if (action === "upsert" && collection === "documents") {
    const record = body.record as Record<string, unknown>;
    const storagePath = record.storagePath;
    if (typeof storagePath !== "string" || (storagePath !== "" && !isDocumentStoragePath(storagePath)) ||
      typeof record.sizeBytes !== "number" || !Number.isSafeInteger(record.sizeBytes) ||
      record.sizeBytes < 0 || record.sizeBytes > MAX_DOCUMENT_FILE_BYTES ||
      record.contentHash !== undefined && (typeof record.contentHash !== "string" || !/^[0-9a-f]{64}$/i.test(record.contentHash)) ||
      record.attachments !== undefined && (!Array.isArray(record.attachments) || record.attachments.length > MAX_DOCUMENT_ATTACHMENTS ||
        !record.attachments.every(isDocumentFileAttachment))) {
      respond(response, 400, { error: "The document attachment path or file size is invalid." });
      return;
    }
  }

  const client = await getDocumentModulesClient(body.profileId, body.passphrase);
  let transactionOpen = false;
  try {
    await client.query("begin");
    transactionOpen = true;
    let result: pg.QueryResult;
    if (action === "upsert") {
      if (collection === "categories") {
        const existingCategory = await client.query(
          "select record->>'isSystem' as is_system from public.document_categories where id = $1 for update",
          [id],
        );
        if (existingCategory.rows[0]?.is_system === "true") {
          throw new Error("Predefined document categories cannot be overwritten.");
        }
        const duplicateName = await client.query(
          "select 1 from public.document_categories where lower(record->>'name') = lower($1) and id <> $2 limit 1",
          [(body.record as Record<string, unknown>).name, id],
        );
        if (duplicateName.rowCount) throw new Error("A document category with that name already exists.");
      }
      result = await client.query(
        `insert into public.${table} (id, position, record)
         values ($1, coalesce((select max(position) + 1 from public.${table}), 1), $2::jsonb)
         on conflict (id) do update set record = excluded.record, updated_at = now()
         returning id`,
        [id, JSON.stringify(body.record)],
      );
    } else if (action === "archive") {
      result = await client.query(
        `update public.${table}
         set record = record || jsonb_build_object('isArchived', true, 'archivedAt', now()),
             updated_at = now()
         where id = $1 returning id`,
        [id],
      );
    } else if (action === "restore") {
      result = await client.query(
        `update public.${table}
         set record = record - 'isArchived' - 'archivedAt', updated_at = now()
         where id = $1 returning id`,
        [id],
      );
    } else {
      const existing = await client.query(
        `select record->>'isArchived' as archived${collection === "documents"
          ? ", record->>'storagePath' as storage_path, case when jsonb_typeof(record->'attachments') = 'array' then jsonb_array_length(record->'attachments') else 0 end as attachment_count"
          : ""}
         from public.${table} where id = $1 for update`,
        [id],
      );
      if (existing.rowCount !== 1 || existing.rows[0].archived !== "true") {
        throw new Error("Only archived records can be permanently deleted.");
      }
      if (collection === "documents" && (existing.rows[0].storage_path || existing.rows[0].attachment_count > 0)) {
        throw new Error("Detach the uploaded file before permanently deleting this record. The stored object is retained.");
      }
      result = await client.query(`delete from public.${table} where id = $1 returning id`, [id]);
    }
    if (result.rowCount !== 1) {
      throw new Error(result.rowCount ? "The document operation unexpectedly affected multiple records." : "The record was not found or could not be saved.");
    }
    const module = collection === "personalDocuments" ? "Personal Documents"
      : collection === "accountCredentials" ? "Account credentials" : "Documents";
    await client.query(
      `insert into public.document_activity (id, module, record_id, action)
       values ($1, $2, $3, $4)`,
      [randomUUID(), module, id, action],
    );
    const data = await readDocumentModulesData(client);
    await client.query("commit");
    transactionOpen = false;
    respond(response, 200, data);
  } finally {
    if (transactionOpen) {
      try {
        await client.query("rollback");
      } catch {
        console.error("Document module mutation rollback failed.");
      }
    }
    try {
      await client.end();
    } catch (caught) {
      const code = typeof caught === "object" && caught !== null && "code" in caught && typeof caught.code === "string"
        ? caught.code : "unknown";
      console.error("Document module database connection cleanup failed:", /^[A-Z0-9_]+$/.test(code) ? code : "unknown");
    }
  }
}

function isVehicleProfileTable(value: unknown): value is (typeof VEHICLE_PROFILE_TABLES)[number] {
  return typeof value === "string" && (VEHICLE_PROFILE_TABLES as readonly string[]).includes(value);
}

function isVehicleProfileOperation(value: unknown): value is "insert" | "update" | "delete" {
  return value === "insert" || value === "update" || value === "delete";
}

function isVehicleRecord(value: unknown): value is Record<string, string | number | boolean | null> {
  return isRecord(value) && Object.keys(value).length > 0 &&
    Object.values(value).every((entry) => entry === null || typeof entry === "string" ||
      typeof entry === "number" && Number.isFinite(entry) || typeof entry === "boolean");
}

async function mutateSavedProfileVehicleModule(body: Record<string, unknown>, response: ApiResponse) {
  if (!validProfileCredentials(body)) {
    respond(response, 400, { error: "Choose a valid Vehicles table and operation, and unlock its saved profile." });
    return;
  }
  const table = body.table;
  const operation = body.operation;
  if (!isVehicleProfileTable(table) || !isVehicleProfileOperation(operation)) {
    respond(response, 400, { error: "Choose a valid Vehicles table and operation, and unlock its saved profile." });
    return;
  }
  const profileClient = await getSavedProfileClient(body.profileId, body.passphrase);
  let transactionOpen = false;
  try {
    const schema = await profileClient.query(
      `select column_name from information_schema.columns
       where table_schema = 'public' and table_name = $1
       order by ordinal_position`,
      [table],
    );
    if (!schema.rowCount) throw new Error(`The assigned profile is missing the required public table "${table}".`);
    const columns = new Set(schema.rows.map((row: { column_name: string }) => row.column_name as string));
    const primaryKey = await getPrimaryKey(profileClient, table);
    if (primaryKey.length !== 1 || primaryKey[0] !== "id") {
      throw new Error(`The table "${table}" does not have the expected single-column id key.`);
    }

    await profileClient.query("begin");
    transactionOpen = true;
    let result: pg.QueryResult;
    if (operation === "insert") {
      if (!isVehicleRecord(body.values)) {
        throw new Error("Provide valid field values for the new record.");
      }
      const entries = Object.entries(body.values);
      if (entries.some(([column]) => !columns.has(column) || column === "id" || column === "created_at")) {
        throw new Error("The new record contains an unsupported or generated column.");
      }
      const names = entries.map(([column]) => quoteIdentifier(column)).join(", ");
      const placeholders = entries.map((_, index) => `$${index + 1}`).join(", ");
      result = await profileClient.query(
        `insert into public.${quoteIdentifier(table)} (${names}) values (${placeholders}) returning *`,
        entries.map(([, value]) => value),
      );
    } else {
      if (typeof body.id !== "number" || !Number.isSafeInteger(body.id) || body.id < 1) {
        throw new Error("A valid record ID is required.");
      }
      if (operation === "delete") {
        result = await profileClient.query(
          `delete from public.${quoteIdentifier(table)} where ${quoteIdentifier("id")} = $1 returning *`,
          [body.id],
        );
      } else {
        if (!isVehicleRecord(body.values)) {
          throw new Error("Provide valid field values to save.");
        }
        const entries = Object.entries(body.values);
        if (entries.some(([column]) => !columns.has(column) || column === "id" || column === "created_at")) {
          throw new Error("The updated record contains an unsupported or immutable column.");
        }
        const assignments = entries.map(([column], index) =>
          `${quoteIdentifier(column)} = $${index + 1}`);
        if (columns.has("updated_at") && !entries.some(([column]) => column === "updated_at")) {
          assignments.push(`${quoteIdentifier("updated_at")} = current_timestamp`);
        }
        result = await profileClient.query(
          `update public.${quoteIdentifier(table)} set ${assignments.join(", ")}
           where ${quoteIdentifier("id")} = $${entries.length + 1} returning *`,
          [...entries.map(([, value]) => value), body.id],
        );
      }
    }
    if (result.rowCount !== 1) {
      throw new Error(result.rowCount ? "The operation unexpectedly affected multiple records." : "The record was not found or could not be saved.");
    }
    await profileClient.query("commit");
    transactionOpen = false;
    respond(response, 200, { operation, table, row: result.rows[0] });
  } finally {
    if (transactionOpen) {
      try {
        await profileClient.query("rollback");
      } catch {
        console.error("Vehicles profile write transaction rollback failed.");
      }
    }
    try {
      await profileClient.end();
    } catch (caught) {
      const code = typeof caught === "object" && caught !== null && "code" in caught && typeof caught.code === "string"
        ? caught.code : "unknown";
      console.error("Vehicles profile write connection cleanup failed:", /^[A-Z0-9_]+$/.test(code) ? code : "unknown");
    }
  }
}

async function validateSqlTables(client: pg.PoolClient | pg.Client, tables: string[]) {
  for (const table of tables) {
    if (!validateTableName(table)) throw new Error("SQL may target eligible public tables only.");
    if (!(await publicTableExists(client, table))) throw new Error(`Public table "${table}" does not exist.`);
  }
}

async function getSavedProfileClient(
  profileId: string,
  passphrase: string,
  requireFamilyProfile = false,
): Promise<pg.Client> {
  const profile = await loadUnlockedDatabaseConnectionProfile(profileId, passphrase);
  if (requireFamilyProfile) {
    const modules = profile.modules.map((module) => module.trim().toLocaleLowerCase());
    if (profile.name.trim().toLocaleLowerCase() !== FAMILY_PROFILE_NAME ||
      modules.length !== 1 || modules[0] !== "family") {
      throw new Error("The selected saved database profile is not assigned exclusively to Family.");
    }
  }
  const connectionString = parseSupabaseConnectionString(profile.connectionString);
  const caCertificate = parseSupabaseCaCertificate(profile.caCertificate);
  if (!connectionString || caCertificate === null) {
    throw new Error("The saved database connection profile is invalid.");
  }
  const profileClient = new Client({
    connectionString,
    ssl: { rejectUnauthorized: true, ...(caCertificate ? { ca: caCertificate } : {}) },
    connectionTimeoutMillis: 10000,
    query_timeout: 10000,
    statement_timeout: 15000,
  });
  await profileClient.connect();
  return profileClient;
}

async function confirmFamilyTables(client: pg.Client) {
  const present = await Promise.all(FAMILY_TABLES.map((table) => publicTableExists(client, table)));
  const missing = FAMILY_TABLES.filter((_, index) => !present[index]);
  if (missing.length) {
    throw new Error(`The Family database is missing ${missing.join(", ")}. Run the Family migration SQL in the kiran-families project first.`);
  }
}

async function readSavedProfileFamilyData(body: Record<string, unknown>, response: ApiResponse) {
  if (!validProfileCredentials(body)) {
    respond(response, 400, { error: "Unlock the saved Family database profile before continuing." });
    return;
  }
  const profileClient = await getSavedProfileClient(body.profileId, body.passphrase, true);
  let transactionOpen = false;
  try {
    await profileClient.query("begin read only");
    transactionOpen = true;
    await confirmFamilyTables(profileClient);
    const [members, relationships] = await Promise.all([
      profileClient.query<{ id: string; record: FamilyMember }>(
        "select id, record from public.family_members order by position, id",
      ),
      profileClient.query<FamilyRelationshipLink>(
        `select source_person_id as "sourcePersonId",
                target_person_id as "targetPersonId",
                category,
                specific_role as "specificRole"
         from public.family_relationships
         order by position, source_person_id, target_person_id`,
      ),
    ]);
    await profileClient.query("commit");
    transactionOpen = false;
    respond(response, 200, {
      members: members.rows.map((row) => row.record),
      relationships: relationships.rows,
    });
  } finally {
    if (transactionOpen) {
      try {
        await profileClient.query("rollback");
      } catch {
        console.error("Family profile read transaction rollback failed.");
      }
    }
    try {
      await profileClient.end();
    } catch {
      console.error("Family profile read connection cleanup failed.");
    }
  }
}

function isValidFamilyPayload(body: Record<string, unknown>): body is Record<string, unknown> & {
  members: FamilyMember[];
  relationships: FamilyRelationshipLink[];
} {
  return Array.isArray(body.members) && Array.isArray(body.relationships) && validateData({
    version: 1,
    items: [],
    purchases: [],
    trips: [],
    familyMembers: body.members,
    familyRelationships: body.relationships,
  });
}

async function mutateSavedProfileFamilyData(body: Record<string, unknown>, response: ApiResponse) {
  if (!validProfileCredentials(body)) {
    respond(response, 400, { error: "Unlock the saved Family database profile before saving." });
    return;
  }
  if (!isValidFamilyPayload(body)) {
    respond(response, 400, { error: "The Family members or relationship links are invalid. No changes were saved." });
    return;
  }
  const profileClient = await getSavedProfileClient(body.profileId, body.passphrase, true);
  let transactionOpen = false;
  try {
    await profileClient.query("begin");
    transactionOpen = true;
    await confirmFamilyTables(profileClient);
    await profileClient.query("lock table public.family_members in exclusive mode");
    await profileClient.query("lock table public.family_relationships in exclusive mode");
    await profileClient.query("delete from public.family_relationships");
    await profileClient.query("delete from public.family_members");

    for (const [index, member] of body.members.entries()) {
      await profileClient.query(
        "insert into public.family_members (id, position, record) values ($1, $2, $3::jsonb)",
        [member.id, index + 1, JSON.stringify(member)],
      );
    }
    for (const [index, relationship] of body.relationships.entries()) {
      await profileClient.query(
        `insert into public.family_relationships
          (source_person_id, target_person_id, category, specific_role, position)
         values ($1, $2, $3, $4, $5)`,
        [
          relationship.sourcePersonId,
          relationship.targetPersonId,
          relationship.category,
          relationship.specificRole ?? "",
          index + 1,
        ],
      );
    }
    await profileClient.query("commit");
    transactionOpen = false;
    respond(response, 200, { saved: true });
  } finally {
    if (transactionOpen) {
      try {
        await profileClient.query("rollback");
      } catch {
        console.error("Family profile write transaction rollback failed.");
      }
    }
    try {
      await profileClient.end();
    } catch {
      console.error("Family profile write connection cleanup failed.");
    }
  }
}

async function loadSavedProfileHostingUsage(body: Record<string, unknown>, response: ApiResponse) {
  if (typeof body.passphrase !== "string" || body.passphrase.length < 16 || body.passphrase.length > 256) {
    respond(response, 400, { error: "Unlock the saved database connection vault to measure profile usage." });
    return;
  }
  const profiles = await loadUnlockedDatabaseConnectionProfiles(body.passphrase);
  const usage: Record<string, unknown>[] = [];
  for (let offset = 0; offset < profiles.length; offset += 4) {
    const batch = await Promise.all(profiles.slice(offset, offset + 4).map(async (profile) => {
      let databaseBytes: number | null = null;
      let databaseError = "";
      let storage: Awaited<ReturnType<typeof measureBucketUsage>> | null = null;
      let storageError = "";
      const connectionString = parseSupabaseConnectionString(profile.connectionString);
      const caCertificate = parseSupabaseCaCertificate(profile.caCertificate);
      if (!connectionString || caCertificate === null) {
        databaseError = "Saved database connection details are invalid.";
      } else {
        const client = new Client({
          connectionString,
          ssl: { rejectUnauthorized: true, ...(caCertificate ? { ca: caCertificate } : {}) },
          connectionTimeoutMillis: 10000,
          query_timeout: 10000,
          statement_timeout: 15000,
        });
        try {
          await client.connect();
          const result = await client.query("select pg_catalog.pg_database_size(pg_catalog.current_database())::text as database_bytes");
          const bytes = Number(result.rows[0]?.database_bytes);
          if (!Number.isSafeInteger(bytes) || bytes < 0) throw new Error("The database returned an invalid size.");
          databaseBytes = bytes;
        } catch {
          databaseError = "Database usage could not be measured for this profile.";
        } finally {
          try {
            await client.end();
          } catch {
            console.error("Saved-profile usage database connection cleanup failed.");
          }
        }
      }
      try {
        const storageCredentials = getProfileStorageCredentials(profile);
        if (storageCredentials) storage = await measureBucketUsage(storageCredentials);
        else storageError = "Storage is not configured for this profile.";
      } catch (caught) {
        storageError = caught instanceof Error ? caught.message : "Storage usage could not be measured for this profile.";
      }
      return {
        profileId: profile.id,
        profileName: profile.name,
        modules: profile.modules,
        databaseBytes,
        databaseError,
        storage,
        storageError,
      };
    }));
    usage.push(...batch);
  }
  respond(response, 200, { measuredAt: new Date().toISOString(), profiles: usage });
}

const BANK_SCANNER_PROJECT_REF = "doxjweykvybmwlhitacz";

function isBankScannerProfile(profile: { id: string; name: string; connectionString: string }, requestedId: unknown): boolean {
  if (typeof requestedId === "string" && requestedId) return profile.id === requestedId;
  const name = profile.name.toLocaleLowerCase();
  return /gmail.?banks?.?accounts?.?scanner/.test(name) || profile.connectionString.includes(BANK_SCANNER_PROJECT_REF);
}

/** Read-only monthly totals from the Gmail-BanksAccounts-Scanner profile (no account numbers or raw transaction rows leave the server). */
async function readSavedProfileBankAnalytics(body: Record<string, unknown>, response: ApiResponse) {
  if (typeof body.passphrase !== "string" || body.passphrase.length < 16 || body.passphrase.length > 256) {
    respond(response, 400, { error: "Unlock the saved database connection vault to load bank analytics." });
    return;
  }
  const profiles = await loadUnlockedDatabaseConnectionProfiles(body.passphrase);
  const profile = profiles.find((entry) => isBankScannerProfile(entry, body.profileId));
  if (!profile) {
    respond(response, 404, { error: "No saved database profile named Gmail-BanksAccounts-Scanner was found. Add it under Database connections first." });
    return;
  }
  const client = await getSavedProfileClient(profile.id, body.passphrase);
  try {
    await client.query("begin read only");
    const accounts = await client.query(
      `select a.id::text as id, a.bank, a.kind, a.data from public.bank_accounts a order by a.bank, a.id`,
    );
    const cube = await client.query(
      `select to_char(t.transaction_date at time zone 'Asia/Kolkata', 'YYYY-MM') as month,
              t.bank, t.account_id::text as "accountId", t.kind, t.currency,
              count(*)::int as count, sum(t.amount)::text as total
         from public.bank_transactions t
        group by 1, 2, 3, 4, 5
        order by 1, 2, 3`,
    );
    await client.query("commit");
    respond(response, 200, {
      profileId: profile.id,
      profileName: profile.name,
      loadedAt: new Date().toISOString(),
      accounts: accounts.rows,
      cube: cube.rows,
    });
  } catch (caught) {
    try { await client.query("rollback"); } catch { /* connection already closed */ }
    throw caught;
  } finally {
    try {
      await client.end();
    } catch {
      console.error("Saved-profile bank analytics connection cleanup failed.");
    }
  }
}

async function readSavedProfileDatabase(
  body: Record<string, unknown>,
  response: ApiResponse,
) {
  if (typeof body.profileId !== "string" || body.profileId.length > 100 ||
    typeof body.passphrase !== "string" || body.passphrase.length > 256) {
    respond(response, 400, { error: "Select a saved profile and unlock the connection vault first." });
    return;
  }

  const profileClient = await getSavedProfileClient(body.profileId, body.passphrase);
  let transactionOpen = false;
  try {
    await profileClient.query("begin read only");
    transactionOpen = true;
    if (body.action === "profile-catalog") {
      const [tables, routines, triggers] = await Promise.all([
        profileClient.query(
        `select c.relname as name,
                (select count(*)::integer from pg_catalog.pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped) as column_count,
                coalesce(s.n_live_tup, 0)::bigint as estimated_rows
         from pg_catalog.pg_class c
         join pg_catalog.pg_namespace n on n.oid = c.relnamespace
         left join pg_catalog.pg_stat_user_tables s on s.relid = c.oid
         where n.nspname = 'public' and c.relkind in ('r', 'p')
           and c.relname <> all (array['daybook_data', 'daybook_state', 'credential_vault', 'database_connection_vault'])
         order by c.relname`,
        ),
        profileClient.query(
          `select p.oid::text as id,
                  p.proname as name,
                  pg_catalog.pg_get_function_identity_arguments(p.oid) as arguments,
                  case p.prokind when 'p' then 'procedure' when 'a' then 'aggregate' else 'function' end as kind,
                  pg_catalog.pg_get_functiondef(p.oid) as definition
           from pg_catalog.pg_proc p
           join pg_catalog.pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind in ('f', 'p')
           order by p.proname`,
        ),
        profileClient.query(
          `select t.tgname as name, c.relname as table_name,
                  pg_catalog.pg_get_triggerdef(t.oid, true) as definition
           from pg_catalog.pg_trigger t
           join pg_catalog.pg_class c on c.oid = t.tgrelid
           join pg_catalog.pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and not t.tgisinternal
           order by c.relname, t.tgname`,
        ),
      ]);
      await profileClient.query("commit");
      transactionOpen = false;
      respond(response, 200, {
        tables: tables.rows,
        routines: routines.rows,
        triggers: triggers.rows,
      });
      return;
    }

    if (typeof body.table !== "string" || !validateTableName(body.table)) {
      respond(response, 400, { error: "Choose a valid public table." });
      return;
    }
    const table = body.table;
    const exists = await profileClient.query(
      "select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = $1 and c.relkind in ('r', 'p')",
      [table],
    );
    if (exists.rowCount !== 1) {
      respond(response, 404, { error: "That public table does not exist." });
      return;
    }

    const requestedOffset = typeof body.offset === "number" ? body.offset : 0;
    const offset = Number.isInteger(requestedOffset) ? Math.min(1000000, Math.max(0, requestedOffset)) : 0;
    const primaryKeyResult = await profileClient.query(
      `select a.attname as name
       from pg_catalog.pg_constraint con
       cross join lateral unnest(con.conkey) with ordinality as key_column(attnum, position)
       join pg_catalog.pg_attribute a on a.attrelid = con.conrelid and a.attnum = key_column.attnum
       where con.contype = 'p'
         and con.conrelid = (select c.oid from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = $1)
       order by key_column.position`,
      [table],
    );
    const primaryKey = primaryKeyResult.rows.map((row: { name: string }) => row.name);
    const columns = await profileClient.query(
      "select column_name, data_type, is_nullable from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position",
      [table],
    );
    const orderBy = primaryKey.length ? ` order by ${primaryKey.map(quoteIdentifier).join(", ")}` : "";
    const result = await profileClient.query(
      `select * from public.${quoteIdentifier(table)}${orderBy} limit $1 offset $2`,
      [MAX_PAGE_SIZE + 1, offset],
    );
    await profileClient.query("commit");
    transactionOpen = false;
    respond(response, 200, {
      table,
      columns: columns.rows,
      primaryKey,
      rows: result.rows.slice(0, MAX_PAGE_SIZE),
      hasMore: result.rows.length > MAX_PAGE_SIZE,
      offset,
    });
  } finally {
    if (transactionOpen) {
      try {
        await profileClient.query("rollback");
      } catch {
        console.error("Saved-profile read-only transaction rollback failed.");
      }
    }
    try {
      await profileClient.end();
    } catch (caught) {
      const code = typeof caught === "object" && caught !== null && "code" in caught && typeof caught.code === "string"
        ? caught.code : "unknown";
      console.error("Saved-profile database connection cleanup failed:", /^[A-Z0-9_]+$/.test(code) ? code : "unknown");
    }
  }
}

async function runSavedProfileSql(body: Record<string, unknown>, response: ApiResponse) {
  if (typeof body.profileId !== "string" || body.profileId.length > 100 ||
    typeof body.passphrase !== "string" || body.passphrase.length > 256 ||
    typeof body.sql !== "string") {
    respond(response, 400, { error: "Select a saved profile, unlock the connection vault, and enter SQL." });
    return;
  }
  const action = body.action;
  if (action !== "profile-review-sql" && action !== "profile-execute-sql") {
    respond(response, 400, { error: "Choose a supported saved-profile SQL action." });
    return;
  }

  const sql = body.sql;
  const statementHash = createHash("sha256").update(sql).digest("hex");
  const inspection = inspectSqlStatement(sql);
  const profileClient = await getSavedProfileClient(body.profileId, body.passphrase);
  let transactionOpen = false;
  try {
    await validateSqlTables(profileClient, inspection.tables);
    if (action === "profile-review-sql") {
      respond(response, 200, {
        command: inspection.command,
        tables: inspection.tables,
        requiresConfirmation: inspection.requiresConfirmation,
        confirmationPhrase: inspection.requiresConfirmation ? sqlConfirmationPhrase(inspection.command) : "",
        statementHash,
      });
      return;
    }
    if (body.statementHash !== statementHash) {
      respond(response, 409, { error: "This SQL differs from the reviewed statement. Review it again before execution." });
      return;
    }
    if (inspection.requiresConfirmation && body.confirmation !== sqlConfirmationPhrase(inspection.command)) {
      respond(response, 400, { error: `Type "${sqlConfirmationPhrase(inspection.command)}" to confirm this database change.` });
      return;
    }
    await profileClient.query(inspection.requiresConfirmation ? "begin" : "begin read only");
    transactionOpen = true;
    const result = await profileClient.query(sql);
    await profileClient.query("commit");
    transactionOpen = false;
    respond(response, 200, {
      command: inspection.command,
      rowCount: result.rowCount ?? result.rows.length,
      fields: result.fields.map((field) => field.name),
      rows: result.rows.slice(0, 100),
    });
  } finally {
    if (transactionOpen) {
      try {
        await profileClient.query("rollback");
      } catch {
        console.error("Saved-profile SQL transaction rollback failed.");
      }
    }
    try {
      await profileClient.end();
    } catch (caught) {
      const code = typeof caught === "object" && caught !== null && "code" in caught && typeof caught.code === "string"
        ? caught.code : "unknown";
      console.error("Saved-profile SQL connection cleanup failed:", /^[A-Z0-9_]+$/.test(code) ? code : "unknown");
    }
  }
}

async function databaseHandler(request: ApiRequest, response: ApiResponse) {
  if (!isAuthenticated(request)) {
    respond(response, 401, { error: "Your Daybook session expired. Enter the access password again." });
    return;
  }
  if (request.method !== "GET" && request.method !== "POST") {
    response.setHeader("Allow", "GET, POST");
    respond(response, 405, { error: "Only GET and POST requests are supported." });
    return;
  }
  if (request.method === "POST" && !isSameOrigin(request)) {
    respond(response, 403, { error: "This request must come from the Daybook site." });
    return;
  }
  let client: pg.PoolClient | undefined;
  let transactionOpen = false;
  try {
    if (request.method === "POST") {
      const body = requestBody(request);
      if (!isRecord(body) ||
        (body.action !== "review-sql" && body.action !== "execute-sql" && body.action !== "test-connection" &&
          body.action !== "profile-catalog" && body.action !== "profile-rows" &&
          body.action !== "profile-review-sql" && body.action !== "profile-execute-sql" &&
          body.action !== "profile-vehicles-data" && body.action !== "profile-vehicles-mutate" &&
          body.action !== "profile-document-modules-data" && body.action !== "profile-document-modules-mutate" &&
          body.action !== "profile-family-data-load" && body.action !== "profile-family-data-save" &&
          body.action !== "profile-hosting-usage" && body.action !== "profile-bank-analytics")) {
        respond(response, 400, { error: "Choose a supported database action." });
        return;
      }
      if (body.action === "profile-catalog" || body.action === "profile-rows") {
        await readSavedProfileDatabase(body, response);
        return;
      }
      if (body.action === "profile-review-sql" || body.action === "profile-execute-sql") {
        await runSavedProfileSql(body, response);
        return;
      }
      if (body.action === "profile-vehicles-data") {
        await readSavedProfileVehicleModule(body, response);
        return;
      }
      if (body.action === "profile-vehicles-mutate") {
        await mutateSavedProfileVehicleModule(body, response);
        return;
      }
      if (body.action === "profile-document-modules-data") {
        await readSavedProfileDocumentModules(body, response);
        return;
      }
      if (body.action === "profile-document-modules-mutate") {
        await mutateSavedProfileDocumentModules(body, response);
        return;
      }
      if (body.action === "profile-family-data-load") {
        await readSavedProfileFamilyData(body, response);
        return;
      }
      if (body.action === "profile-family-data-save") {
        await mutateSavedProfileFamilyData(body, response);
        return;
      }
      if (body.action === "profile-bank-analytics") {
        await readSavedProfileBankAnalytics(body, response);
        return;
      }
      if (body.action === "profile-hosting-usage") {
        await loadSavedProfileHostingUsage(body, response);
        return;
      }
      if (body.action === "test-connection") {
        const connectionString = parseSupabaseConnectionString(body.connectionString);
        const caCertificate = parseSupabaseCaCertificate(body.caCertificate);
        if (!connectionString) {
          respond(response, 400, {
            error: "Enter a valid Supabase PostgreSQL connection URI using a Supabase direct or pooler host.",
          });
          return;
        }
        if (caCertificate === null) {
          respond(response, 400, { error: "The optional CA certificate must be a PEM certificate." });
          return;
        }
        await testSupabaseConnection(connectionString, caCertificate, response);
        return;
      }
      if (typeof body.sql !== "string") {
        respond(response, 400, { error: "SQL must be provided as text." });
        return;
      }
      const sql = body.sql;
      const statementHash = createHash("sha256").update(sql).digest("hex");
      const inspection = inspectSqlStatement(sql);
      client = await getPool().connect();
      await validateSqlTables(client, inspection.tables);
      if (body.action === "review-sql") {
        respond(response, 200, {
          command: inspection.command,
          tables: inspection.tables,
          requiresConfirmation: inspection.requiresConfirmation,
          confirmationPhrase: inspection.requiresConfirmation ? sqlConfirmationPhrase(inspection.command) : "",
          statementHash,
        });
        return;
      }
      if (body.statementHash !== statementHash) {
        respond(response, 409, { error: "This SQL differs from the reviewed statement. Review it again before execution." });
        return;
      }
      if (inspection.requiresConfirmation && body.confirmation !== sqlConfirmationPhrase(inspection.command)) {
        respond(response, 400, { error: `Type "${sqlConfirmationPhrase(inspection.command)}" to confirm this database change.` });
        return;
      }
      if (inspection.requiresConfirmation) {
        await client.query("begin");
        transactionOpen = true;
      } else {
        await client.query("begin read only");
        transactionOpen = true;
      }
      const result = await client.query(sql);
      await client.query("commit");
      transactionOpen = false;
      respond(response, 200, {
        command: inspection.command,
        rowCount: result.rowCount ?? result.rows.length,
        fields: result.fields.map((field) => field.name),
        rows: result.rows.slice(0, 100),
      });
      return;
    }

    const requestUrl = new URL(request.url ?? "/", `https://${request.headers.host ?? "localhost"}`);
    const table = requestUrl.searchParams.get("table");
    const requestedOffset = Number(requestUrl.searchParams.get("offset") ?? 0);
    const requestedLimit = Number(requestUrl.searchParams.get("limit") ?? MAX_PAGE_SIZE);
    client = await getPool().connect();
    if (table === null) {
      const result = await loadCatalog(client);
      respond(response, 200, result);
      return;
    }
    if (!validateTableName(table)) {
      respond(response, 400, { error: "Choose an eligible public table." });
      return;
    }
    if (!(await publicTableExists(client, table))) {
      respond(response, 404, { error: "That public table does not exist." });
      return;
    }
    const primaryKey = await getPrimaryKey(client, table);
    const limit = Number.isInteger(requestedLimit) ? Math.max(1, Math.min(MAX_PAGE_SIZE, requestedLimit)) : MAX_PAGE_SIZE;
    const offset = Number.isInteger(requestedOffset) ? Math.min(1000000, Math.max(0, requestedOffset)) : 0;
    const columns = await client.query(
      "select column_name, data_type, is_nullable from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position",
      [table],
    );
    const orderBy = primaryKey.length ? ` order by ${primaryKey.map(quoteIdentifier).join(", ")}` : "";
    const result = await client.query(
      `select * from public.${quoteIdentifier(table)}${orderBy} limit $1 offset $2`,
      [limit + 1, offset],
    );
    respond(response, 200, {
      table,
      columns: columns.rows,
      primaryKey,
      rows: result.rows.slice(0, limit),
      hasMore: result.rows.length > limit,
      offset,
    });
  } catch (caught) {
    if (client && transactionOpen) {
      try {
        await client.query("rollback");
      } catch (rollbackError) {
        const rollbackCode = typeof rollbackError === "object" && rollbackError !== null && "code" in rollbackError
          ? rollbackError.code : "unknown";
        console.error("Database manager SQL rollback failed:", rollbackCode);
      }
    }
    const configError = caught instanceof Error &&
      (caught.message.startsWith("Set SUPABASE_DB_URL") || caught.message.startsWith("SUPABASE_DB_URL must"));
    if (caught instanceof Error && !("code" in caught) && !configError) {
      respond(response, 400, { error: caught.message });
      return;
    }
    const code = typeof caught === "object" && caught !== null && "code" in caught && typeof caught.code === "string"
      ? caught.code : undefined;
    console.error("Database manager request failed:", code ?? "unknown database error");
    respond(response, configError ? 503 : 500, {
      error: configError ? caught.message : "The database request failed. Check the server logs and database connection settings.",
    });
  } finally {
    client?.release();
  }
}

export default databaseHandler;
