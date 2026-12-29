export interface ExtractedStatementTransaction {
  rowIndex: number;
  transactionDate: string;
  direction: "debit" | "credit" | null;
  amount: number;
  description: string;
  sourceLine: string;
}

export class StatementPdfPasswordError extends Error {
  constructor() {
    super("The PDF requires a password or the supplied password is incorrect.");
    this.name = "StatementPdfPasswordError";
  }
}

const MAX_PDF_BYTES = 25 * 1024 * 1024;
const MAX_PDF_PAGES = 200;
const MAX_EXTRACTED_CHARACTERS = 100_000;
const STATEMENT_DATE = /(?:^|\s)(\d{4}[/-]\d{1,2}[/-]\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}[-\s]+[A-Za-z]{3,9}[-\s]+\d{2,4})\b/;
const AMOUNT_TOKEN = /(?:₹|INR|Rs\.?\s*)?(-?\(?\d[\d,]*(?:\.\d{1,2})?\)?)(?:\s*(CR|DR))?/gi;

interface PdfTextItem {
  str: string;
  transform: number[];
  width: number;
}

function isPdfTextItem(value: unknown): value is PdfTextItem {
  return typeof value === "object" && value !== null &&
    "str" in value && typeof value.str === "string" &&
    "transform" in value && Array.isArray(value.transform) &&
    "width" in value && typeof value.width === "number";
}

function dateToIso(value: string): string | null {
  const iso = value.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (iso) return checkedIso(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const numeric = value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (numeric) {
    const year = Number(numeric[3].length === 2 ? `20${numeric[3]}` : numeric[3]);
    return checkedIso(year, Number(numeric[2]), Number(numeric[1]));
  }
  const named = value.match(/^(\d{1,2})[-\s]+([A-Za-z]{3,9})[-\s]+(\d{2,4})$/);
  if (!named) return null;
  const month = new Date(`${named[2]} 1, 2000`).getMonth() + 1;
  if (!month) return null;
  const year = Number(named[3].length === 2 ? `20${named[3]}` : named[3]);
  return checkedIso(year, month, Number(named[1]));
}

function checkedIso(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

function parseTransactionLine(line: string, rowIndex: number): ExtractedStatementTransaction | null {
  const dateMatch = STATEMENT_DATE.exec(line);
  if (!dateMatch) return null;
  const transactionDate = dateToIso(dateMatch[1]);
  if (!transactionDate) return null;
  const remainder = line.slice((dateMatch.index ?? 0) + dateMatch[0].length).trim();
  const amounts = [...remainder.matchAll(AMOUNT_TOKEN)]
    .map((match) => {
      const raw = match[1];
      const amount = Number(raw.replace(/[(),]/g, ""));
      return {
        amount: Math.abs(amount),
        direction: match[2]?.toUpperCase() === "DR" ? "debit" as const :
          match[2]?.toUpperCase() === "CR" ? "credit" as const : null,
        negative: raw.startsWith("-") || raw.startsWith("("),
        index: match.index ?? 0,
      };
    })
    .filter((entry) => Number.isFinite(entry.amount) && entry.amount > 0 && entry.amount <= 1_000_000_000_000);
  if (!amounts.length) return null;

  const transactionAmount = amounts.length > 1 ? amounts[amounts.length - 2] : amounts[0];
  const description = remainder.slice(0, transactionAmount.index)
    .replace(/[|,;:\s-]+$/g, "").trim();
  const direction = transactionAmount.direction ??
    (transactionAmount.negative ? "debit" :
      /\b(credit(?:ed)?|deposit(?:ed)?|refund(?:ed)?|received)\b/i.test(description) ? "credit" :
        /\b(debit(?:ed)?|withdraw(?:n|al)?|paid|purchase|spent|transfer out)\b/i.test(description) ? "debit" : null);
  return {
    rowIndex,
    transactionDate,
    direction,
    amount: Math.round(transactionAmount.amount * 100) / 100,
    description: description || remainder.replace(AMOUNT_TOKEN, "").trim() || "Statement transaction",
    sourceLine: line.slice(0, 500),
  };
}

function linesFromItems(items: unknown[]): string[] {
  const rows: { y: number; items: { x: number; text: string }[] }[] = [];
  for (const item of items) {
    if (!isPdfTextItem(item) || !item.str.trim()) continue;
    const x = item.transform[4];
    const y = item.transform[5];
    if (typeof x !== "number" || typeof y !== "number") continue;
    let row = rows.find((candidate) => Math.abs(candidate.y - y) <= 2);
    if (!row) {
      row = { y, items: [] };
      rows.push(row);
    }
    row.items.push({ x, text: item.str });
  }
  return rows.sort((left, right) => right.y - left.y)
    .map((row) => row.items.sort((left, right) => left.x - right.x)
      .map((item) => item.text.trim()).filter(Boolean).join(" ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export async function extractStatementTransactions(
  bytes: Uint8Array,
  password?: string,
): Promise<{ transactions: ExtractedStatementTransaction[]; pageCount: number }> {
  if (!bytes.length || bytes.length > MAX_PDF_BYTES) {
    throw new Error("The statement PDF must be between 1 byte and 25 MB.");
  }
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  let pdf: Awaited<ReturnType<typeof pdfjs.getDocument>["promise"]> | null = null;
  try {
    pdf = await pdfjs.getDocument({
      data: bytes,
      password: password || undefined,
      useSystemFonts: true,
      isEvalSupported: false,
    }).promise;
  } catch (caught) {
    if (caught instanceof Error && caught.name === "PasswordException") throw new StatementPdfPasswordError();
    throw new Error("The PDF could not be opened. It may be damaged or use an unsupported encryption format.");
  }

  try {
    if (pdf.numPages > MAX_PDF_PAGES) {
      throw new Error(`This PDF has ${pdf.numPages} pages; statement extraction is limited to ${MAX_PDF_PAGES}.`);
    }
    const lines: string[] = [];
    let characterCount = 0;
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      for (const line of linesFromItems(content.items)) {
        if (characterCount + line.length > MAX_EXTRACTED_CHARACTERS) break;
        lines.push(line);
        characterCount += line.length;
      }
      if (characterCount >= MAX_EXTRACTED_CHARACTERS) break;
    }
    const transactions = lines.map((line, index) => parseTransactionLine(line, index + 1))
      .filter((transaction): transaction is ExtractedStatementTransaction => transaction !== null)
      .slice(0, 2_000);
    if (!transactions.length) {
      throw new Error("No transaction rows could be extracted from this PDF. Scanned or unsupported statement layouts need manual processing.");
    }
    return { transactions, pageCount: pdf.numPages };
  } finally {
    await pdf.destroy();
  }
}
