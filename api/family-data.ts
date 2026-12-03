import pg from "pg";
import { loadUnlockedDatabaseConnectionProfile } from "../server/databaseConnections.js";
import { isAuthenticated, isSameOrigin } from "../src/lib/dataAuth.js";
import { validateData } from "../src/lib/data.js";
import type { FamilyMember, FamilyRelationshipLink } from "../src/types.js";

const { Client } = pg;
const PROFILE_NAME = "kiran-families-manager";
const REQUIRED_TABLES = ["family_members", "family_relationships"] as const;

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

function parseBody(request: ApiRequest): unknown {
  if (typeof request.body !== "string") return request.body;
  try {
    return JSON.parse(request.body) as unknown;
  } catch {
    return null;
  }
}

function validCredentials(body: Record<string, unknown>): body is Record<string, unknown> & {
  profileId: string;
  passphrase: string;
} {
  return typeof body.profileId === "string" && body.profileId.length > 0 && body.profileId.length <= 100 &&
    typeof body.passphrase === "string" && body.passphrase.length >= 16 && body.passphrase.length <= 256;
}

function profileIsAssignedToFamily(profile: Awaited<ReturnType<typeof loadUnlockedDatabaseConnectionProfile>>) {
  const modules = profile.modules.map((module) => module.trim().toLocaleLowerCase());
  return profile.name.trim().toLocaleLowerCase() === PROFILE_NAME &&
    modules.length === 1 && modules[0] === "family";
}

function parseConnectionString(value: string): string | null {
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

function parseCertificate(value: string): string | undefined | null {
  if (!value.trim()) return undefined;
  const certificate = value.trim();
  return certificate.startsWith("-----BEGIN CERTIFICATE-----") &&
    certificate.endsWith("-----END CERTIFICATE-----")
    ? certificate
    : null;
}

async function openFamilyDatabase(profileId: string, passphrase: string): Promise<pg.Client> {
  const profile = await loadUnlockedDatabaseConnectionProfile(profileId, passphrase);
  if (!profileIsAssignedToFamily(profile)) {
    throw new Error("The selected saved database profile is not assigned exclusively to Family.");
  }
  const connectionString = parseConnectionString(profile.connectionString);
  const caCertificate = parseCertificate(profile.caCertificate);
  if (!connectionString || caCertificate === null) {
    throw new Error("The saved Family database connection details are invalid.");
  }
  const client = new Client({
    connectionString,
    ssl: { rejectUnauthorized: true, ...(caCertificate ? { ca: caCertificate } : {}) },
    connectionTimeoutMillis: 10000,
    query_timeout: 10000,
    statement_timeout: 15000,
  });
  await client.connect();
  return client;
}

async function confirmFamilyTables(client: pg.Client) {
  const result = await client.query<{ table_name: string }>(
    `select table_name from information_schema.tables
     where table_schema = 'public' and table_name = any($1::text[])`,
    [REQUIRED_TABLES],
  );
  const present = new Set(result.rows.map((row) => row.table_name));
  const missing = REQUIRED_TABLES.filter((table) => !present.has(table));
  if (missing.length) {
    throw new Error(`The Family database is missing ${missing.join(", ")}. Run the Family migration SQL in the kiran-families project first.`);
  }
}

async function loadFamilyData(client: pg.Client) {
  await confirmFamilyTables(client);
  const [members, relationships] = await Promise.all([
    client.query<{ id: string; record: FamilyMember }>(
      "select id, record from public.family_members order by position, id",
    ),
    client.query<FamilyRelationshipLink>(
      `select source_person_id as "sourcePersonId",
              target_person_id as "targetPersonId",
              category,
              specific_role as "specificRole"
       from public.family_relationships
       order by position, source_person_id, target_person_id`,
    ),
  ]);
  return {
    members: members.rows.map((row) => row.record),
    relationships: relationships.rows,
  };
}

function validateFamilyPayload(body: Record<string, unknown>): body is Record<string, unknown> & {
  members: FamilyMember[];
  relationships: FamilyRelationshipLink[];
} {
  if (!Array.isArray(body.members) || !Array.isArray(body.relationships)) return false;
  return validateData({
    version: 1,
    items: [],
    purchases: [],
    trips: [],
    familyMembers: body.members,
    familyRelationships: body.relationships,
  });
}

async function replaceFamilyData(
  client: pg.Client,
  members: FamilyMember[],
  relationships: FamilyRelationshipLink[],
) {
  await confirmFamilyTables(client);
  await client.query("begin");
  try {
    await client.query("lock table public.family_members in exclusive mode");
    await client.query("lock table public.family_relationships in exclusive mode");
    await client.query("delete from public.family_relationships");
    await client.query("delete from public.family_members");

    for (const [index, member] of members.entries()) {
      await client.query(
        "insert into public.family_members (id, position, record) values ($1, $2, $3::jsonb)",
        [member.id, index + 1, JSON.stringify(member)],
      );
    }
    for (const [index, relationship] of relationships.entries()) {
      await client.query(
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
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
}

export default async function familyDataHandler(request: ApiRequest, response: ApiResponse) {
  if (!isAuthenticated(request)) {
    respond(response, 401, { error: "Your Daybook session expired. Enter the access password again." });
    return;
  }
  if (request.method !== "POST" || !isSameOrigin(request)) {
    response.setHeader("Allow", "POST");
    respond(response, request.method !== "POST" ? 405 : 403, {
      error: request.method !== "POST"
        ? "Only POST requests are supported."
        : "This request must come from the Daybook site.",
    });
    return;
  }

  const body = parseBody(request);
  if (!isRecord(body) || !validCredentials(body)) {
    respond(response, 400, { error: "Unlock the saved Family database profile before continuing." });
    return;
  }

  let client: pg.Client | undefined;
  try {
    client = await openFamilyDatabase(body.profileId, body.passphrase);
    if (body.action === "load") {
      const data = await loadFamilyData(client);
      respond(response, 200, data);
      return;
    }
    if (body.action === "save") {
      if (!validateFamilyPayload(body)) {
        respond(response, 400, { error: "The Family members or relationship links are invalid. No changes were saved." });
        return;
      }
      await replaceFamilyData(client, body.members, body.relationships);
      respond(response, 200, { saved: true });
      return;
    }
    respond(response, 400, { error: "Choose a valid Family database action." });
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : "The Family database request failed.";
    const code = typeof caught === "object" && caught !== null && "code" in caught && typeof caught.code === "string"
      ? caught.code : "";
    console.error("Family database request failed:", /^[A-Z0-9_]+$/.test(code) ? code : "unknown");
    respond(response, message.includes("missing family_members") || message.startsWith("The Family database is missing")
      ? 409
      : message.includes("not assigned exclusively") || message.includes("connection details are invalid")
        ? 400
        : 500, {
        error: message.startsWith("The Family database is missing") ||
          message.includes("not assigned exclusively") || message.includes("connection details are invalid")
          ? message
          : "The Family database request failed. Check the saved profile and server logs.",
      });
  } finally {
    if (client) {
      try {
        await client.end();
      } catch {
        console.error("Family database connection cleanup failed.");
      }
    }
  }
}
