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

export interface StatementToolConfiguration {
  settings: StatementToolSettings;
  pdfKeys: StatementPdfKeySummary[];
  email: { connectedEmail: string | null };
}

export interface StatementAttachment {
  id: string;
  messageId: string;
  partId: string;
  filename: string;
  mimeType: string;
  size: number;
  subject: string;
  from: string;
  receivedAt: string;
  suggestedAccountId: string;
  availableAccountIds: string[];
}

export interface ExtractedStatementTransaction {
  rowIndex: number;
  transactionDate: string;
  direction: "debit" | "credit" | null;
  amount: number;
  description: string;
  sourceLine: string;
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

export class StatementPdfPasswordRequiredError extends Error {
  constructor() {
    super("This PDF needs a password.");
    this.name = "StatementPdfPasswordRequiredError";
  }
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(path, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    cache: "no-store",
    credentials: "same-origin",
  });
  if (!response.ok) {
    let message = `Statement tool settings request failed (${response.status}).`;
    try {
      const body: unknown = await response.json();
      if (typeof body === "object" && body !== null && "error" in body &&
        typeof body.error === "string") message = body.error;
    } catch {
      // Keep the HTTP status when the server does not return JSON.
    }
    throw new Error(message);
  }
  return response;
}

async function postAction(action: string, values: Record<string, unknown> = {}): Promise<Response> {
  return request("/api/statement-tool", {
    method: "POST",
    body: JSON.stringify({ action, ...values }),
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStatementSettings(value: unknown): value is StatementToolSettings {
  return isRecord(value) && Array.isArray(value.selectedAccountIds) &&
    value.selectedAccountIds.every((id) => typeof id === "string") &&
    typeof value.dateFrom === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.dateFrom) &&
    typeof value.dateTo === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.dateTo) &&
    (value.databaseSource === "primary" || value.databaseSource === "review");
}

function isPdfKeySummary(value: unknown): value is StatementPdfKeySummary {
  return isRecord(value) && typeof value.accountId === "string" &&
    (value.documentType === "bank-statement" || value.documentType === "credit-card-statement" ||
      value.documentType === "loan-statement" || value.documentType === "other") &&
    typeof value.updatedAt === "string";
}

export async function loadStatementToolConfiguration(): Promise<StatementToolConfiguration> {
  const result: unknown = await (await request("/api/statement-tool")).json();
  if (!isRecord(result)) {
    throw new Error("The server returned invalid statement tool settings.");
  }
  const settings = result.settings;
  const rawPdfKeys = result.pdfKeys;
  const email = result.email;
  if (!isStatementSettings(settings) || !Array.isArray(rawPdfKeys) ||
    !isRecord(email) ||
    !(email.connectedEmail === null || typeof email.connectedEmail === "string")) {
    throw new Error("The server returned invalid statement tool settings.");
  }
  const pdfKeys = rawPdfKeys.filter(isPdfKeySummary);
  if (pdfKeys.length !== rawPdfKeys.length) {
    throw new Error("The server returned invalid PDF key metadata.");
  }
  return { settings, pdfKeys, email: { connectedEmail: email.connectedEmail } };
}

export async function saveStatementToolConfiguration(settings: StatementToolSettings): Promise<StatementToolSettings> {
  const result: unknown = await (await request("/api/statement-tool", {
    method: "PUT",
    body: JSON.stringify(settings),
  })).json();
  if (!isRecord(result) || !isStatementSettings(result.settings)) {
    throw new Error("The server did not confirm the saved statement tool settings.");
  }
  return result.settings;
}

export async function saveStatementPdfKey(
  accountId: string,
  documentType: StatementDocumentType,
  password: string,
): Promise<StatementPdfKeySummary> {
  const result: unknown = await (await request("/api/statement-tool", {
    method: "POST",
    body: JSON.stringify({ action: "save-pdf-key", accountId, documentType, password }),
  })).json();
  if (!isRecord(result) || !isPdfKeySummary(result.pdfKey)) {
    throw new Error("The server did not confirm the saved PDF key.");
  }
  return result.pdfKey;
}

export async function deleteStatementPdfKey(accountId: string, documentType: StatementDocumentType): Promise<void> {
  await request("/api/statement-tool", {
    method: "POST",
    body: JSON.stringify({ action: "delete-pdf-key", accountId, documentType }),
  });
}

export async function startStatementGmailConnection(): Promise<string> {
  const result: unknown = await (await request("/api/statement-tool", {
    method: "POST",
    body: JSON.stringify({ action: "connect-email" }),
  })).json();
  if (!isRecord(result) || typeof result.authorizationUrl !== "string" ||
    !result.authorizationUrl.startsWith("https://accounts.google.com/")) {
    throw new Error("The server returned an invalid Google authorization URL.");
  }
  return result.authorizationUrl;
}

export async function fetchStatementAttachments(): Promise<{
  attachments: StatementAttachment[];
  truncated: boolean;
}> {
  const result: unknown = await (await postAction("fetch-statements")).json();
  if (!isRecord(result) || !Array.isArray(result.attachments) ||
    typeof result.truncated !== "boolean") {
    throw new Error("The server returned an invalid Gmail statement search result.");
  }
  const attachments = result.attachments.filter((entry): entry is StatementAttachment =>
    isRecord(entry) && typeof entry.id === "string" &&
    typeof entry.messageId === "string" && typeof entry.partId === "string" &&
    typeof entry.filename === "string" && typeof entry.mimeType === "string" &&
    typeof entry.size === "number" && typeof entry.subject === "string" &&
    typeof entry.from === "string" && typeof entry.receivedAt === "string" &&
    typeof entry.suggestedAccountId === "string" &&
    Array.isArray(entry.availableAccountIds) &&
    entry.availableAccountIds.every((id) => typeof id === "string"));
  if (attachments.length !== result.attachments.length) {
    throw new Error("The server returned invalid Gmail attachment metadata.");
  }
  return { attachments, truncated: result.truncated };
}

export async function extractStatementPdf(
  attachment: Pick<StatementAttachment, "messageId" | "partId">,
  accountId: string,
  documentType: StatementDocumentType,
  password?: string,
): Promise<{ transactions: ExtractedStatementTransaction[]; pageCount: number }> {
  const response = await fetch("/api/statement-tool", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "extract-statement",
      messageId: attachment.messageId,
      partId: attachment.partId,
      accountId,
      documentType,
      ...(password ? { password } : {}),
    }),
    cache: "no-store",
    credentials: "same-origin",
  });
  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new Error(`Statement extraction failed (${response.status}).`);
  }
  if (response.status === 428) throw new StatementPdfPasswordRequiredError();
  if (!response.ok) {
    const message = isRecord(result) && typeof result.error === "string"
      ? result.error : `Statement extraction failed (${response.status}).`;
    throw new Error(message);
  }
  if (!isRecord(result) || !Array.isArray(result.transactions) ||
    typeof result.pageCount !== "number") {
    throw new Error("The server returned invalid extracted statement details.");
  }
  const transactions = result.transactions.filter((entry): entry is ExtractedStatementTransaction =>
    isRecord(entry) && typeof entry.rowIndex === "number" &&
    typeof entry.transactionDate === "string" &&
    (entry.direction === "debit" || entry.direction === "credit" || entry.direction === null) &&
    typeof entry.amount === "number" && typeof entry.description === "string" &&
    typeof entry.sourceLine === "string");
  if (transactions.length !== result.transactions.length) {
    throw new Error("The server returned invalid statement transaction rows.");
  }
  return { transactions, pageCount: result.pageCount };
}

export async function saveStatementReviewQueue(
  transactions: StatementReviewTransaction[],
): Promise<number> {
  const result: unknown = await (await postAction("save-review-transactions", { transactions })).json();
  if (!isRecord(result) || typeof result.savedCount !== "number" ||
    result.savedCount !== transactions.length) {
    throw new Error("The server did not confirm all review-queue transactions.");
  }
  return result.savedCount;
}

export async function disconnectStatementGmail(): Promise<void> {
  await request("/api/statement-tool", { method: "DELETE" });
}
