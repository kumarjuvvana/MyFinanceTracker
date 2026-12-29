import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

export type StatementDatabaseSource = "primary" | "review";
export type StatementDocumentType = "bank-statement" | "credit-card-statement" | "loan-statement" | "other";

export interface StatementToolSettings {
  selectedAccountIds: string[];
  dateFrom: string;
  dateTo: string;
  databaseSource: StatementDatabaseSource;
}

export interface StatementPdfKeySummary {
  accountId: string;
  documentType: StatementDocumentType;
  updatedAt: string;
}

export interface StatementAccountMetadata {
  id: string;
  bankName: string;
  accountType: string;
}

export interface StatementReviewTransaction {
  messageId: string;
  attachmentPartId: string;
  accountId: string;
  transactionDate: string;
  direction: "debit" | "credit";
  amount: number;
  description: string;
  resolution: "new" | "overwrite" | "duplicate";
  matchedTransactionId: string | null;
}

const SETTINGS_TABLE = "statement_tool_settings";
const PDF_KEYS_TABLE = "statement_tool_pdf_keys";
const EMAIL_TABLE = "statement_tool_email_connections";
const REVIEW_TRANSACTIONS_TABLE = "statement_tool_review_transactions";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDocumentType(value: unknown): value is StatementDocumentType {
  return value === "bank-statement" || value === "credit-card-statement" ||
    value === "loan-statement" || value === "other";
}

function databaseCredentials(): { baseUrl: string; key: string } {
  const configuredUrl = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!configuredUrl || !key) {
    throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the server environment.");
  }
  const url = new URL(configuredUrl);
  if ((url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname)) ||
    url.pathname !== "/" || url.search || url.hash) {
    throw new Error("SUPABASE_URL must be the HTTPS origin of the Supabase project.");
  }
  return { baseUrl: url.origin, key };
}

function encryptionKey(): Buffer {
  const encoded = process.env.STATEMENT_TOOL_ENCRYPTION_KEY;
  if (!encoded) {
    throw new Error("Set STATEMENT_TOOL_ENCRYPTION_KEY to a Base64-encoded random 32-byte key.");
  }
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32 || key.toString("base64") !== encoded) {
    throw new Error("STATEMENT_TOOL_ENCRYPTION_KEY must be canonical Base64 for exactly 32 bytes.");
  }
  return key;
}

export function validateStatementToolEncryption(): void {
  encryptionKey();
}

export function signStatementToolOAuthState(value: string): string {
  const stateKey = createHmac("sha256", encryptionKey()).update("statement-tool-oauth-state:v1").digest();
  return createHmac("sha256", stateKey).update(value).digest("hex");
}

async function supabaseRequest(path: string, init?: RequestInit): Promise<Response> {
  const { baseUrl, key } = databaseCredentials();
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
    console.error("Statement tool Supabase request failed:", response.status);
    throw new Error(`Statement tool database request failed (HTTP ${response.status}).`);
  }
  return response;
}

async function readRows(path: string): Promise<Record<string, unknown>[]> {
  const response = await supabaseRequest(path);
  const result: unknown = await response.json();
  if (!Array.isArray(result) || !result.every(isRecord)) {
    throw new Error("Supabase returned invalid statement tool settings.");
  }
  return result;
}

function currentMonthRange(): Pick<StatementToolSettings, "dateFrom" | "dateTo"> {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0));
  return { dateFrom: start.toISOString().slice(0, 10), dateTo: end.toISOString().slice(0, 10) };
}

function settingsFromRow(row: Record<string, unknown>): StatementToolSettings {
  if (!Array.isArray(row.selected_account_ids) ||
    !row.selected_account_ids.every((id) => typeof id === "string" && id.length <= 128) ||
    typeof row.date_from !== "string" || typeof row.date_to !== "string" ||
    row.date_from > row.date_to ||
    (row.database_source !== "primary" && row.database_source !== "review")) {
    throw new Error("Statement tool settings in Supabase are invalid.");
  }
  return {
    selectedAccountIds: row.selected_account_ids,
    dateFrom: row.date_from,
    dateTo: row.date_to,
    databaseSource: row.database_source,
  };
}

export async function loadStatementToolSettings(): Promise<StatementToolSettings> {
  const rows = await readRows(`${SETTINGS_TABLE}?select=id,selected_account_ids,date_from,date_to,database_source&id=eq.primary&limit=1`);
  if (rows[0]) return settingsFromRow(rows[0]);
  const defaults = { selectedAccountIds: [], ...currentMonthRange(), databaseSource: "primary" as const };
  return saveStatementToolSettings(defaults);
}

export async function loadStatementAccountMetadata(accountIds: string[]): Promise<StatementAccountMetadata[]> {
  if (!accountIds.length) return [];
  const quotedIds = accountIds.map((id) => `"${id.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`);
  const query = new URLSearchParams({
    select: "id,bank_name,account_type",
    id: `in.(${quotedIds.join(",")})`,
  });
  const rows = await readRows(`bank_accounts?${query}`);
  return rows.map((row) => {
    if (typeof row.id !== "string" || typeof row.bank_name !== "string" ||
      typeof row.account_type !== "string") {
      throw new Error("A selected bank account in Supabase is invalid.");
    }
    return { id: row.id, bankName: row.bank_name, accountType: row.account_type };
  });
}

export async function saveStatementReviewTransactions(
  transactions: StatementReviewTransaction[],
): Promise<number> {
  if (!transactions.length) return 0;
  const rows = transactions.map((transaction) => ({
    gmail_message_id: transaction.messageId,
    attachment_part_id: transaction.attachmentPartId,
    bank_account_id: transaction.accountId,
    transaction_date: transaction.transactionDate,
    direction: transaction.direction,
    amount: transaction.amount,
    description: transaction.description,
    resolution: transaction.resolution,
    matched_transaction_id: transaction.matchedTransactionId,
  }));
  const response = await supabaseRequest(`${REVIEW_TRANSACTIONS_TABLE}?select=id`, {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(rows),
  });
  const result: unknown = await response.json();
  if (!Array.isArray(result) || result.length !== transactions.length ||
    !result.every((row) => isRecord(row) && typeof row.id === "string")) {
    throw new Error("Supabase did not confirm all review-queue transactions.");
  }
  return result.length;
}

export async function saveStatementToolSettings(settings: StatementToolSettings): Promise<StatementToolSettings> {
  const response = await supabaseRequest(`${SETTINGS_TABLE}?on_conflict=id&select=id,selected_account_ids,date_from,date_to,database_source`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify({
      id: "primary",
      selected_account_ids: settings.selectedAccountIds,
      date_from: settings.dateFrom,
      date_to: settings.dateTo,
      database_source: settings.databaseSource,
      updated_at: new Date().toISOString(),
    }),
  });
  const rows: unknown = await response.json();
  if (!Array.isArray(rows) || rows.length !== 1 || !isRecord(rows[0])) {
    throw new Error("Supabase did not confirm the saved statement tool settings.");
  }
  return settingsFromRow(rows[0]);
}

function encrypt(value: string, context: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(`statement-tool:${context}`, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
}

function decrypt(value: string, context: string): string {
  const [version, iv, tag, ciphertext, extra] = value.split(".");
  if (version !== "v1" || !iv || !tag || !ciphertext || extra !== undefined) {
    throw new Error("Stored statement tool credentials use an unsupported encrypted format.");
  }
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64url"));
    decipher.setAAD(Buffer.from(`statement-tool:${context}`, "utf8"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertext, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new Error("Could not decrypt a stored statement tool credential. Check STATEMENT_TOOL_ENCRYPTION_KEY.");
  }
}

function pdfKeyContext(accountId: string, documentType: StatementDocumentType): string {
  return `pdf-key:${accountId}:${documentType}`;
}

export async function loadStatementPdfKeySummaries(): Promise<StatementPdfKeySummary[]> {
  const rows = await readRows(`${PDF_KEYS_TABLE}?select=bank_account_id,document_type,updated_at&order=bank_account_id.asc`);
  return rows.map((row) => {
    if (typeof row.bank_account_id !== "string" || !isDocumentType(row.document_type) ||
      typeof row.updated_at !== "string") {
      throw new Error("A PDF key mapping in Supabase is invalid.");
    }
    return { accountId: row.bank_account_id, documentType: row.document_type, updatedAt: row.updated_at };
  });
}

export async function saveStatementPdfKey(
  accountId: string,
  documentType: StatementDocumentType,
  password: string,
): Promise<StatementPdfKeySummary> {
  const context = pdfKeyContext(accountId, documentType);
  const response = await supabaseRequest(`${PDF_KEYS_TABLE}?on_conflict=bank_account_id,document_type&select=bank_account_id,document_type,updated_at`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify({
      bank_account_id: accountId,
      document_type: documentType,
      encrypted_password: encrypt(password, context),
      updated_at: new Date().toISOString(),
    }),
  });
  const rows: unknown = await response.json();
  if (!Array.isArray(rows) || rows.length !== 1 || !isRecord(rows[0]) ||
    typeof rows[0].updated_at !== "string") {
    throw new Error("Supabase did not confirm the saved PDF key.");
  }
  return { accountId, documentType, updatedAt: rows[0].updated_at };
}

export async function deleteStatementPdfKey(accountId: string, documentType: StatementDocumentType): Promise<void> {
  const query = new URLSearchParams({ bank_account_id: `eq.${accountId}`, document_type: `eq.${documentType}` });
  await supabaseRequest(`${PDF_KEYS_TABLE}?${query}`, { method: "DELETE" });
}

export async function loadStatementEmailSummary(): Promise<{ connectedEmail: string | null }> {
  const rows = await readRows(`${EMAIL_TABLE}?select=id,google_email&id=eq.primary&limit=1`);
  if (!rows[0]) return { connectedEmail: null };
  if (typeof rows[0].google_email !== "string") {
    throw new Error("The saved statement Gmail connection is invalid.");
  }
  return { connectedEmail: rows[0].google_email };
}

export async function loadStatementEmailCredential(): Promise<{ email: string; refreshToken: string } | null> {
  const rows = await readRows(`${EMAIL_TABLE}?select=id,google_email,encrypted_refresh_token&id=eq.primary&limit=1`);
  if (!rows[0]) return null;
  if (typeof rows[0].google_email !== "string" || typeof rows[0].encrypted_refresh_token !== "string") {
    throw new Error("The saved statement Gmail credential is invalid.");
  }
  return {
    email: rows[0].google_email,
    refreshToken: decrypt(rows[0].encrypted_refresh_token, "gmail-refresh-token:primary"),
  };
}

export async function saveStatementEmailCredential(email: string, refreshToken: string): Promise<void> {
  await supabaseRequest(`${EMAIL_TABLE}?on_conflict=id`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      id: "primary",
      google_email: email,
      encrypted_refresh_token: encrypt(refreshToken, "gmail-refresh-token:primary"),
      updated_at: new Date().toISOString(),
    }),
  });
}

export async function deleteStatementEmailCredential(): Promise<void> {
  await supabaseRequest(`${EMAIL_TABLE}?id=eq.primary`, { method: "DELETE" });
}

export async function loadStatementPdfPassword(
  accountId: string,
  documentType: StatementDocumentType,
): Promise<string | null> {
  const query = new URLSearchParams({
    select: "encrypted_password",
    bank_account_id: `eq.${accountId}`,
    document_type: `eq.${documentType}`,
    limit: "1",
  });
  const rows = await readRows(`${PDF_KEYS_TABLE}?${query}`);
  const row = rows[0];
  if (!row) return null;
  if (typeof row.encrypted_password !== "string") throw new Error("The saved PDF key is invalid.");
  return decrypt(row.encrypted_password, pdfKeyContext(accountId, documentType));
}
