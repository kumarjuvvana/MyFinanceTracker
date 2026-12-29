import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { isAuthenticated, isSameOrigin } from "../src/lib/dataAuth.js";
import {
  deleteStatementEmailCredential,
  deleteStatementPdfKey,
  loadStatementEmailCredential,
  loadStatementEmailSummary,
  loadStatementAccountMetadata,
  loadStatementPdfKeySummaries,
  loadStatementToolSettings,
  loadStatementPdfPassword,
  saveStatementEmailCredential,
  saveStatementPdfKey,
  saveStatementReviewTransactions,
  saveStatementToolSettings,
  signStatementToolOAuthState,
  type StatementDatabaseSource,
  type StatementDocumentType,
  type StatementReviewTransaction,
  type StatementToolSettings,
  validateStatementToolEncryption,
} from "./statement-tool-storage.js";
import { extractStatementTransactions, StatementPdfPasswordError } from "./statement-pdf.js";

interface ApiRequest {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ApiResponse {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string | Uint8Array): void;
}

const DOCUMENT_TYPES: StatementDocumentType[] = [
  "bank-statement", "credit-card-statement", "loan-statement", "other",
];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function parseSettings(value: unknown): StatementToolSettings | null {
  if (!isRecord(value) || !Array.isArray(value.selectedAccountIds) ||
    value.selectedAccountIds.length > 100 ||
    !value.selectedAccountIds.every((id) =>
      typeof id === "string" && id.length > 0 && id.length <= 128 && !/[\u0000-\u001f]/.test(id)) ||
    new Set(value.selectedAccountIds).size !== value.selectedAccountIds.length ||
    !validDate(value.dateFrom) || !validDate(value.dateTo) || value.dateFrom > value.dateTo ||
    (value.databaseSource !== "primary" && value.databaseSource !== "review")) return null;
  return {
    selectedAccountIds: value.selectedAccountIds,
    dateFrom: value.dateFrom,
    dateTo: value.dateTo,
    databaseSource: value.databaseSource as StatementDatabaseSource,
  };
}

function parsePdfKey(value: unknown): { accountId: string; documentType: StatementDocumentType; password: string } | null {
  if (!isRecord(value) || typeof value.accountId !== "string" ||
    !value.accountId.trim() || value.accountId.length > 128 ||
    /[\u0000-\u001f]/.test(value.accountId) ||
    typeof value.documentType !== "string" || !DOCUMENT_TYPES.includes(value.documentType as StatementDocumentType) ||
    typeof value.password !== "string" || !value.password.trim() || value.password.length > 512) return null;
  return {
    accountId: value.accountId,
    documentType: value.documentType as StatementDocumentType,
    password: value.password,
  };
}

function parsePdfKeyIdentity(value: unknown): { accountId: string; documentType: StatementDocumentType } | null {
  if (!isRecord(value) || typeof value.accountId !== "string" ||
    !value.accountId.trim() || value.accountId.length > 128 ||
    /[\u0000-\u001f]/.test(value.accountId) ||
    typeof value.documentType !== "string" || !DOCUMENT_TYPES.includes(value.documentType as StatementDocumentType)) return null;
  return { accountId: value.accountId, documentType: value.documentType as StatementDocumentType };
}

function failed(response: ApiResponse, caught: unknown) {
  const error = caught instanceof Error ? caught : new Error("The statement tool request failed.");
  if (/HTTP 404|Could not find the .*table/i.test(error.message)) {
    respond(response, 503, {
      error: "Apply the statement-tool Supabase migrations documented for this feature, then retry.",
    });
    return;
  }
  const status = error.message.startsWith("Set ") || error.message.startsWith("STATEMENT_TOOL_") ||
    error.message.startsWith("STATEMENT_GMAIL_") ? 503 : 500;
  console.error("Statement tool request failed:", error.message);
  respond(response, status, { error: error.message });
}

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10).replace(/-/g, "/");
}

function decodeBase64Url(value: string): Buffer {
  return Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

async function statementGmailAccessToken(): Promise<string> {
  const connection = await loadStatementEmailCredential();
  if (!connection) throw new Error("Connect a Gmail account in Email Management before fetching statements.");
  const clientId = process.env.VITE_GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("Statement Gmail OAuth server configuration is incomplete.");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: connection.refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });
  const payload: unknown = await response.json();
  if (!response.ok || !isRecord(payload) || typeof payload.access_token !== "string") {
    throw new Error("Google could not refresh the saved Gmail authorization. Reconnect Gmail and try again.");
  }
  return payload.access_token;
}

async function gmailJson(path: string, accessToken: string): Promise<Record<string, unknown>> {
  const response = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  const payload: unknown = await response.json();
  if (!response.ok || !isRecord(payload)) {
    throw new Error(`Gmail could not complete the statement request (HTTP ${response.status}).`);
  }
  return payload;
}

interface GmailPdfPart {
  partId: string;
  filename: string;
  mimeType: string;
  size: number;
  attachmentId: string | null;
  data: string | null;
}

interface GmailStatementMessage {
  id: string;
  subject: string;
  from: string;
  receivedAt: string;
  parts: GmailPdfPart[];
}

function collectPdfParts(payload: unknown, parts: GmailPdfPart[] = [], fallbackPartId = "0"): GmailPdfPart[] {
  if (!isRecord(payload)) return parts;
  const filename = typeof payload.filename === "string" ? payload.filename : "";
  const mimeType = typeof payload.mimeType === "string" ? payload.mimeType : "";
  const partId = typeof payload.partId === "string" ? payload.partId : fallbackPartId;
  const body = isRecord(payload.body) ? payload.body : {};
  const isPdf = mimeType.toLocaleLowerCase() === "application/pdf" || /\.pdf$/i.test(filename);
  if (isPdf && filename && partId && partId.length <= 128) {
    parts.push({
      partId,
      filename: filename.slice(0, 255),
      mimeType: mimeType || "application/pdf",
      size: typeof body.size === "number" && Number.isFinite(body.size) ? body.size : 0,
      attachmentId: typeof body.attachmentId === "string" ? body.attachmentId : null,
      data: typeof body.data === "string" ? body.data : null,
    });
  }
  if (Array.isArray(payload.parts)) {
    payload.parts.forEach((part, index) => collectPdfParts(part, parts, `${partId}.${index + 1}`));
  }
  return parts;
}

function headerFromMessage(payload: unknown, name: string): string {
  if (!isRecord(payload) || !Array.isArray(payload.headers)) return "";
  const header = payload.headers.find((entry) => isRecord(entry) &&
    typeof entry.name === "string" && entry.name.toLowerCase() === name);
  return isRecord(header) && typeof header.value === "string" ? header.value.slice(0, 320) : "";
}

async function fetchStatementAttachments(response: ApiResponse) {
  const settings = await loadStatementToolSettings();
  if (!settings.selectedAccountIds.length) {
    respond(response, 400, { error: "Select at least one bank account in Statement Injection Tool settings." });
    return;
  }
  const accounts = await loadStatementAccountMetadata(settings.selectedAccountIds);
  if (accounts.length !== settings.selectedAccountIds.length) {
    throw new Error("One or more selected bank accounts no longer exist. Update the account selection and retry.");
  }
  const accountTerms = accounts.map((account) =>
    `"${account.bankName.replace(/["\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100)}"`);
  const accountQuery = accountTerms.length === 1 ? accountTerms[0] : `{${accountTerms.join(" ")}}`;
  const query = [
    `after:${settings.dateFrom.replace(/-/g, "/")}`,
    `before:${addDays(settings.dateTo, 1)}`,
    "has:attachment",
    "filename:pdf",
    accountQuery,
  ].join(" ");
  const accessToken = await statementGmailAccessToken();
  const listed = await gmailJson(`messages?${new URLSearchParams({ q: query, maxResults: "100" })}`, accessToken);
  const messages = Array.isArray(listed.messages) ? listed.messages.filter(isRecord) : [];
  const details: GmailStatementMessage[] = [];
  for (let offset = 0; offset < messages.length; offset += 5) {
    const batch = await Promise.all(messages.slice(offset, offset + 5).map(async (message) => {
      if (typeof message.id !== "string") return null;
      const full = await gmailJson(`messages/${encodeURIComponent(message.id)}?format=full`, accessToken);
      if (!isRecord(full.payload)) return null;
      const parts = collectPdfParts(full.payload);
      if (!parts.length) return null;
      const receivedAt = typeof full.internalDate === "string" && /^\d+$/.test(full.internalDate)
        ? new Date(Number(full.internalDate)).toISOString()
        : "";
      return {
        id: message.id,
        subject: headerFromMessage(full.payload, "subject"),
        from: headerFromMessage(full.payload, "from"),
        receivedAt,
        parts,
      };
    }));
    details.push(...batch.filter((entry): entry is GmailStatementMessage => entry !== null));
  }
  const attachments = details.flatMap((message) => message.parts.map((part) => {
    const searchText = `${message.subject} ${message.from} ${part.filename}`.toLocaleLowerCase();
    const matchedAccount = accounts.find((account) =>
      searchText.includes(account.bankName.toLocaleLowerCase()));
    return {
      id: `${message.id}:${part.partId}`,
      messageId: message.id,
      partId: part.partId,
      filename: part.filename,
      mimeType: part.mimeType,
      size: part.size,
      subject: message.subject,
      from: message.from,
      receivedAt: message.receivedAt,
      suggestedAccountId: matchedAccount?.id ?? (accounts.length === 1 ? accounts[0].id : ""),
      availableAccountIds: accounts.map((account) => account.id),
    };
  }));
  respond(response, 200, {
    attachments,
    search: { dateFrom: settings.dateFrom, dateTo: settings.dateTo, accountCount: accounts.length },
    truncated: typeof listed.nextPageToken === "string",
  });
}

async function gmailAttachmentBytes(
  messageId: string,
  partId: string,
  accessToken: string,
): Promise<Buffer> {
  const message = await gmailJson(`messages/${encodeURIComponent(messageId)}?format=full`, accessToken);
  const parts = collectPdfParts(message.payload);
  const part = parts.find((entry) => entry.partId === partId);
  if (!part) throw new Error("The selected PDF attachment is no longer available in Gmail.");
  if (part.size > 25 * 1024 * 1024) throw new Error("The selected PDF exceeds the 25 MB processing limit.");
  if (part.data) {
    const bytes = decodeBase64Url(part.data);
    if (!bytes.length || bytes.length > 25 * 1024 * 1024) {
      throw new Error("The selected PDF must be between 1 byte and 25 MB.");
    }
    if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
      throw new Error("The selected Gmail attachment is not a valid PDF.");
    }
    return bytes;
  }
  if (!part.attachmentId) throw new Error("Gmail did not provide downloadable PDF attachment data.");
  const attachment = await gmailJson(
    `messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(part.attachmentId)}`,
    accessToken,
  );
  if (typeof attachment.data !== "string") throw new Error("Gmail returned an invalid PDF attachment.");
  const bytes = decodeBase64Url(attachment.data);
  if (!bytes.length || bytes.length > 25 * 1024 * 1024) {
    throw new Error("The selected PDF must be between 1 byte and 25 MB.");
  }
  if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new Error("The selected Gmail attachment is not a valid PDF.");
  }
  return bytes;
}

async function extractStatementPdf(request: ApiRequest, response: ApiResponse) {
  const body = requestBody(request);
  if (!isRecord(body) || typeof body.messageId !== "string" || !/^[A-Za-z0-9_-]{1,200}$/.test(body.messageId) ||
    typeof body.partId !== "string" || !/^[A-Za-z0-9._-]{1,128}$/.test(body.partId) ||
    typeof body.accountId !== "string" || body.accountId.length > 128 ||
    typeof body.documentType !== "string" || !DOCUMENT_TYPES.includes(body.documentType as StatementDocumentType) ||
    (body.password !== undefined && (typeof body.password !== "string" || body.password.length > 512))) {
    respond(response, 400, { error: "Choose a valid Gmail PDF attachment and bank account." });
    return;
  }
  const settings = await loadStatementToolSettings();
  if (!settings.selectedAccountIds.includes(body.accountId)) {
    respond(response, 400, { error: "The selected account is no longer included in saved statement settings." });
    return;
  }
  const documentType = body.documentType as StatementDocumentType;
  const suppliedPassword = typeof body.password === "string" ? body.password : "";
  const savedPassword = suppliedPassword ? null : await loadStatementPdfPassword(body.accountId, documentType);
  const password = suppliedPassword || savedPassword || undefined;
  const accessToken = await statementGmailAccessToken();
  const bytes = await gmailAttachmentBytes(body.messageId, body.partId, accessToken);
  try {
    const extracted = await extractStatementTransactions(bytes, password);
    respond(response, 200, extracted as unknown as Record<string, unknown>);
  } catch (caught) {
    if (caught instanceof StatementPdfPasswordError) {
      if (suppliedPassword) {
        respond(response, 422, { passwordIncorrect: true, error: "That PDF password did not unlock the statement. Try again." });
      } else {
        respond(response, 428, { passwordRequired: true, error: "Enter the PDF open password to extract this statement." });
      }
      return;
    }
    throw caught;
  }
}

function parseReviewTransactions(value: unknown): StatementReviewTransaction[] | null {
  if (!Array.isArray(value) || value.length > 5_000) return null;
  const transactions: StatementReviewTransaction[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.messageId !== "string" ||
      !/^[A-Za-z0-9_-]{1,200}$/.test(entry.messageId) ||
      typeof entry.attachmentPartId !== "string" ||
      !/^[A-Za-z0-9._-]{1,128}$/.test(entry.attachmentPartId) ||
      typeof entry.accountId !== "string" || entry.accountId.length > 128 ||
      !validDate(entry.transactionDate) ||
      (entry.direction !== "debit" && entry.direction !== "credit") ||
      typeof entry.amount !== "number" || !Number.isFinite(entry.amount) ||
      entry.amount <= 0 || entry.amount > 1_000_000_000_000 ||
      typeof entry.description !== "string" || !entry.description.trim() ||
      entry.description.length > 300 ||
      (entry.resolution !== "new" && entry.resolution !== "overwrite" && entry.resolution !== "duplicate") ||
      !(entry.matchedTransactionId === null || (typeof entry.matchedTransactionId === "string" &&
        entry.matchedTransactionId.length <= 300))) return null;
    transactions.push({
      messageId: entry.messageId,
      attachmentPartId: entry.attachmentPartId,
      accountId: entry.accountId,
      transactionDate: entry.transactionDate,
      direction: entry.direction,
      amount: entry.amount,
      description: entry.description.trim(),
      resolution: entry.resolution,
      matchedTransactionId: entry.matchedTransactionId,
    });
  }
  return transactions;
}

async function saveReviewTransactions(request: ApiRequest, response: ApiResponse) {
  const body = requestBody(request);
  const transactions = isRecord(body) ? parseReviewTransactions(body.transactions) : null;
  if (!transactions || !transactions.length) {
    respond(response, 400, { error: "The review queue requires at least one valid statement transaction." });
    return;
  }
  const settings = await loadStatementToolSettings();
  if (settings.databaseSource !== "review" ||
    !transactions.every((transaction) => settings.selectedAccountIds.includes(transaction.accountId))) {
    respond(response, 409, { error: "The saved review destination or account selection changed. Reload settings and retry." });
    return;
  }
  const savedCount = await saveStatementReviewTransactions(transactions);
  respond(response, 200, { savedCount });
}

function redirectUri(): string {
  const configured = process.env.STATEMENT_GMAIL_OAUTH_REDIRECT_URI;
  if (!configured) {
    throw new Error("Set STATEMENT_GMAIL_OAUTH_REDIRECT_URI to the statement Gmail callback URL.");
  }
  const url = new URL(configured);
  if (url.pathname !== "/api/statement-tool-oauth-callback" || url.search || url.hash ||
    (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname))) {
    throw new Error("STATEMENT_GMAIL_OAUTH_REDIRECT_URI must point to /api/statement-tool-oauth-callback over HTTPS.");
  }
  return url.toString();
}

function oauthCookie(value: string, maxAge: number): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `statement_tool_gmail_oauth=${value}; Path=/api; HttpOnly; SameSite=Lax${secure}; Max-Age=${maxAge}`;
}

function startGmailOAuth(response: ApiResponse) {
  const clientId = process.env.VITE_GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId) throw new Error("Set VITE_GOOGLE_CLIENT_ID before connecting the statement Gmail account.");
  if (!clientSecret) throw new Error("Set GOOGLE_CLIENT_SECRET before connecting the statement Gmail account.");
  validateStatementToolEncryption();
  const redirect = redirectUri();
  const nonce = randomBytes(32).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const clientIdEncoded = Buffer.from(clientId, "utf8").toString("base64url");
  const statePayload = `${nonce}.${clientIdEncoded}`;
  const signature = signStatementToolOAuthState(statePayload);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const authorization = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorization.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirect,
    response_type: "code",
    scope: "openid email https://www.googleapis.com/auth/gmail.readonly",
    access_type: "offline",
    prompt: "consent select_account",
    include_granted_scopes: "false",
    state: `${statePayload}.${signature}`,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  response.setHeader("Set-Cookie", oauthCookie(`${nonce}.${verifier}.${clientIdEncoded}`, 600));
  respond(response, 200, { authorizationUrl: authorization.toString() });
}

function safeEqual(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

async function revokeStatementEmail(response: ApiResponse) {
  const connection = await loadStatementEmailCredential();
  if (!connection) {
    respond(response, 200, { disconnected: true });
    return;
  }
  const revoke = await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token: connection.refreshToken }),
    cache: "no-store",
  });
  if (!revoke.ok) {
    throw new Error(`Google could not revoke the statement Gmail authorization (HTTP ${revoke.status}).`);
  }
  await deleteStatementEmailCredential();
  respond(response, 200, { disconnected: true });
}

export default async function statementToolHandler(request: ApiRequest, response: ApiResponse) {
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
      const url = new URL(request.url ?? "/", `https://${header(request, "host") || "localhost"}`);
      if (url.searchParams.get("action") === "connect-email") {
        response.setHeader("Allow", "POST");
        respond(response, 405, { error: "Use POST to start statement Gmail authorization." });
        return;
      }
      const [settings, pdfKeys, email] = await Promise.all([
        loadStatementToolSettings(),
        loadStatementPdfKeySummaries(),
        loadStatementEmailSummary(),
      ]);
      respond(response, 200, { settings, pdfKeys, email });
      return;
    }
    if (request.method === "PUT") {
      const settings = parseSettings(requestBody(request));
      if (!settings) {
        respond(response, 400, { error: "Choose valid accounts, a valid date range, and a supported database destination." });
        return;
      }
      respond(response, 200, { settings: await saveStatementToolSettings(settings) });
      return;
    }
    if (request.method === "POST") {
      const body = requestBody(request);
      if (!isRecord(body) || typeof body.action !== "string") {
        respond(response, 400, { error: "Choose a supported statement tool action." });
        return;
      }
      if (body.action === "connect-email") {
        startGmailOAuth(response);
        return;
      }
      if (body.action === "fetch-statements") {
        await fetchStatementAttachments(response);
        return;
      }
      if (body.action === "extract-statement") {
        await extractStatementPdf(request, response);
        return;
      }
      if (body.action === "save-review-transactions") {
        await saveReviewTransactions(request, response);
        return;
      }
      if (body.action === "save-pdf-key") {
        const key = parsePdfKey(body);
        if (!key) {
          respond(response, 400, { error: "Choose a bank account and document type, and enter a PDF password of at most 512 characters." });
          return;
        }
        validateStatementToolEncryption();
        const pdfKey = await saveStatementPdfKey(key.accountId, key.documentType, key.password);
        respond(response, 200, { pdfKey });
        return;
      }
      if (body.action === "delete-pdf-key") {
        const key = parsePdfKeyIdentity(body);
        if (!key) {
          respond(response, 400, { error: "Choose a valid bank account and document type." });
          return;
        }
        await deleteStatementPdfKey(key.accountId, key.documentType);
        respond(response, 200, { deleted: true });
        return;
      }
      respond(response, 400, { error: "Choose a supported statement tool action." });
      return;
    }
    if (request.method === "DELETE") {
      await revokeStatementEmail(response);
      return;
    }
    response.setHeader("Allow", "GET, PUT, POST, DELETE");
    respond(response, 405, { error: "Only GET, PUT, POST, and DELETE requests are supported." });
  } catch (caught) {
    failed(response, caught);
  }
}

export async function statementToolOAuthCallbackHandler(request: ApiRequest, response: ApiResponse) {
  let origin = "https://myfinance-tracker-lac.vercel.app";
  try {
    const redirect = redirectUri();
    origin = new URL(redirect).origin;
  } catch {
    oauthResultPage(response, false, "Statement Gmail OAuth is not configured.", origin);
    return;
  }
  const url = new URL(request.url ?? "/", `https://${header(request, "host") || "localhost"}`);
  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  const callbackError = url.searchParams.get("error");
  const cookie = header(request, "cookie").split(";").map((part) => part.trim())
    .find((part) => part.startsWith("statement_tool_gmail_oauth="))?.slice("statement_tool_gmail_oauth=".length) ?? "";
  const [cookieNonce, verifier, clientIdEncoded, cookieExtra] = cookie.split(".");
  const [nonce, encodedClientId, signature, stateExtra] = state.split(".");
  const statePayload = `${nonce ?? ""}.${encodedClientId ?? ""}`;
  try {
    validateStatementToolEncryption();
  } catch {
    oauthResultPage(response, false, "Statement Gmail OAuth encryption is not configured.", origin);
    return;
  }
  if (request.method !== "GET" || callbackError || !code || !cookieNonce || !verifier ||
    !clientIdEncoded || cookieExtra !== undefined || !nonce || !encodedClientId ||
    !signature || stateExtra !== undefined || !safeEqual(cookieNonce, nonce) ||
    !safeEqual(clientIdEncoded, encodedClientId) ||
    !safeEqual(signature, signStatementToolOAuthState(statePayload))) {
    oauthResultPage(response, false, "Statement Gmail authorization was cancelled or its security state expired.", origin);
    return;
  }
  const clientId = Buffer.from(clientIdEncoded, "base64url").toString("utf8");
  if (Buffer.from(clientId, "utf8").toString("base64url") !== clientIdEncoded) {
    oauthResultPage(response, false, "Statement Gmail authorization returned an invalid client.", origin);
    return;
  }
  try {
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    if (!clientSecret) throw new Error("Google OAuth server settings are incomplete.");
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri(),
        grant_type: "authorization_code",
        code_verifier: verifier,
      }),
      cache: "no-store",
    });
    const tokens: unknown = await tokenResponse.json();
    if (!tokenResponse.ok || !isRecord(tokens) ||
      typeof tokens.access_token !== "string" || typeof tokens.refresh_token !== "string" ||
      typeof tokens.scope !== "string" ||
      !tokens.scope.split(/\s+/).includes("https://www.googleapis.com/auth/gmail.readonly")) {
      throw new Error("Google did not return reusable Gmail authorization. Reconnect and approve read-only Gmail access.");
    }
    const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      cache: "no-store",
    });
    const profile: unknown = await profileResponse.json();
    if (!profileResponse.ok || !isRecord(profile) || typeof profile.email !== "string" ||
      !EMAIL_PATTERN.test(profile.email) || profile.email_verified !== true) {
      throw new Error("Google did not return a verified Gmail address.");
    }
    validateStatementToolEncryption();
    await saveStatementEmailCredential(profile.email, tokens.refresh_token);
    oauthResultPage(response, true, profile.email, origin);
  } catch (caught) {
    console.error("Statement Gmail OAuth callback failed:", caught instanceof Error ? caught.message : "unknown error");
    oauthResultPage(response, false, caught instanceof Error ? caught.message : "Could not save the statement Gmail connection.", origin);
  }
}

function oauthResultPage(response: ApiResponse, success: boolean, message: string, origin: string) {
  const payload = JSON.stringify({
    type: "daybook-statement-gmail-oauth",
    success,
    email: success ? message : null,
  }).replace(/</g, "\\u003c");
  const fallbackUrl = new URL("/", origin);
  fallbackUrl.searchParams.set("page", "Statement Injection Tool");
  response.statusCode = success ? 200 : 400;
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; frame-ancestors 'none'");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Set-Cookie", oauthCookie("", 0));
  response.end(`<!doctype html><meta charset="utf-8"><title>Statement Gmail authorization</title><p>${success ? "Statement Gmail access connected. You can close this window." : "Statement Gmail access could not be connected."}</p><script>if(window.opener){window.opener.postMessage(${payload},${JSON.stringify(origin)});window.close()}else{window.location.replace(${JSON.stringify(fallbackUrl.toString())})}</script>`);
}
