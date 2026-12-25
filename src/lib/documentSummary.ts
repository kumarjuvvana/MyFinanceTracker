// Builds a short, privacy-safe summary from text extracted by the local document scanner.
// Everything runs in the browser; identifiers are masked to their last four characters.

export type SummaryTone = "ok" | "warn" | "bad" | "info";

export interface SummaryDate { label: string; display: string; iso: string; relative: string; tone: SummaryTone }
export interface SummaryFact { label: string; value: string; raw?: string }
export interface ScanField { label: string; value: string; sensitive: boolean }
export interface ScanSummary {
  kind: string;
  headline: string;
  highlights: { text: string; tone: SummaryTone }[];
  facts: SummaryFact[];
  dates: SummaryDate[];
  amounts: SummaryFact[];
  identifiers: SummaryFact[];
  stats: SummaryFact[];
  fields: ScanField[];
  preamble: string;
  plain: string;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const MONTH_RE = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DATE_RE = `(\\d{4}[/-]\\d{1,2}[/-]\\d{1,2}|\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4}|\\d{1,2}(?:st|nd|rd|th)?[ -]${MONTH_RE}[a-z]*[ -,]*\\d{2,4}|${MONTH_RE}[a-z]*\\.? \\d{1,2}(?:st|nd|rd|th)?,? \\d{4})`;

const KINDS: { kind: string; test: RegExp }[] = [
  { kind: "Aadhaar card", test: /aadhaar|uidai|unique identification authority/i },
  { kind: "PAN card", test: /permanent account number|income tax department/i },
  { kind: "Passport", test: /passport|republic of india[\s\S]{0,80}nationality/i },
  { kind: "Demat account report (CML)", test: /client master|\bcml\b|depository|\bdp id\b|beneficiary owner|\bbo status\b/i },
  { kind: "Bank statement", test: /statement of account|opening balance|closing balance|account statement|\bifsc\b/i },
  { kind: "Insurance policy", test: /policy (?:no|number)|sum insured|premium|insurer|policyholder/i },
  { kind: "Driving licence / vehicle RC", test: /driving licen[cs]e|registration certificate|chassis|engine no/i },
  { kind: "Salary slip", test: /pay ?slip|salary slip|net pay|gross (?:salary|earnings)/i },
  { kind: "Invoice / receipt", test: /tax invoice|invoice (?:no|number|date)|receipt|\bgstin\b|bill (?:no|date)/i },
  { kind: "Certificate / marksheet", test: /certificate|marksheet|marks obtained|university|board of/i },
];

const clean = (value: string) => value.replace(/\s+/g, " ").trim();
const maskTail = (value: string) => { const v = value.replace(/[^A-Za-z0-9]/g, ""); return v.length > 4 ? `•••• ${v.slice(-4)}` : "••••"; };
const titleCase = (value: string) => value.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(Ltd|Llp)\b/g, (m) => m.toUpperCase() === "LTD" ? "Ltd" : "LLP");

function parseDate(raw: string): Date | null {
  const text = raw.trim().replace(/(\d)(?:st|nd|rd|th)/i, "$1");
  let y = 0, m = 0, d = 0;
  let match = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(text);
  if (match) { y = +match[1]; m = +match[2]; d = +match[3]; }
  else if ((match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(text))) {
    let a = +match[1], b = +match[2]; y = +match[3]; if (y < 100) y += 2000;
    if (a > 12) { d = a; m = b; } else if (b > 12) { m = a; d = b; } else { d = a; m = b; }
  } else if ((match = new RegExp(`^(\\d{1,2})[ -](${MONTH_RE})[a-z]*[ -,]*(\\d{2,4})$`, "i").exec(text))) {
    d = +match[1]; m = MONTHS[match[2].toLowerCase().slice(0, 4)] ?? MONTHS[match[2].toLowerCase().slice(0, 3)]; y = +match[3]; if (y < 100) y += 2000;
  } else if ((match = new RegExp(`^(${MONTH_RE})[a-z]*\\.? (\\d{1,2}),? (\\d{4})$`, "i").exec(text))) {
    m = MONTHS[match[1].toLowerCase().slice(0, 4)] ?? MONTHS[match[1].toLowerCase().slice(0, 3)]; d = +match[2]; y = +match[3];
  } else return null;
  const date = new Date(y, m - 1, d, 12);
  return y >= 1930 && y <= 2100 && date.getMonth() === m - 1 ? date : null;
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const show = (d: Date) => d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

function relative(date: Date, expiryLike: boolean): { text: string; tone: SummaryTone } {
  const days = Math.round((date.getTime() - new Date().setHours(12, 0, 0, 0)) / 864e5);
  const span = (n: number) => n >= 730 ? `${Math.floor(n / 365)} years` : n >= 60 ? `${Math.round(n / 30.4)} months` : `${n} days`;
  if (!expiryLike) return { text: days === 0 ? "today" : days > 0 ? `in ${span(days)}` : `${span(Math.abs(days))} ago`, tone: "info" };
  if (days < 0) return { text: `expired ${span(Math.abs(days))} ago`, tone: "bad" };
  if (days === 0) return { text: "expires today", tone: "bad" };
  if (days <= 30) return { text: `in ${days} days`, tone: "warn" };
  return { text: days > 365 ? `in ${(days / 365).toFixed(1)} years` : `in ${days} days`, tone: "ok" };
}

const DATE_LABELS: { label: string; re: string; expiry: boolean }[] = [
  { label: "Date of birth", re: "(?:date of birth|d\\.?o\\.?b\\.?)", expiry: false },
  { label: "Issue date", re: "(?:date of issue|issue date|issued on|issued)", expiry: false },
  { label: "Opening / start date", re: "(?:a\\/?c opening dt|account opening date|opening date|date of opening|policy start date|start date|commencement date|effective from|valid from)", expiry: false },
  { label: "Statement / invoice date", re: "(?:statement date|invoice date|bill date|receipt date|date of statement|generated on|as on|as of)", expiry: false },
  { label: "Expiry / valid until", re: "(?:date of expiry|expiry date|expires on|valid (?:till|until|upto|up to|thru)|validity|valid to)", expiry: true },
  { label: "Due / renewal date", re: "(?:due date|payment due|renewal date|next due|maturity date|date of maturity)", expiry: true },
  { label: "Closure / end date", re: "(?:a\\/?c closure dt|closure date|account closure|end date|policy end date|cancelled on)", expiry: true },
];

const AMOUNT_LABELS = ["Grand total", "Total amount", "Total", "Net payable", "Amount due", "Amount payable", "Premium", "Sum insured", "Closing balance", "Opening balance", "Balance", "Net pay", "Gross", "Amount"];

const ID_LABELS: { label: string; re: string }[] = [
  { label: "Policy number", re: "policy\\s*(?:no|number|#)" },
  { label: "Account number", re: "(?:a\\/c|account)\\s*(?:no|number)" },
  { label: "Client ID", re: "client\\s*id" },
  { label: "DP ID", re: "dp\\s*id" },
  { label: "Invoice number", re: "invoice\\s*(?:no|number)" },
  { label: "Certificate number", re: "certificate\\s*(?:no|number)" },
  { label: "Licence / registration number", re: "(?:licen[cs]e|registration)\\s*(?:no|number)" },
  { label: "Folio number", re: "folio\\s*(?:no|number)" },
];

export function summarizeScan(input: { text: string; fileName: string; totalPages: number; pagesProcessed: number; readability: string; confidence: number | null; textDetected: boolean; title?: string }): ScanSummary {
  const text = input.text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ");
  const flat = clean(text);
  const kind = KINDS.find((entry) => entry.test.test(flat))?.kind ?? "General document";
  const words = flat ? flat.split(" ").length : 0;

  const issuerMatch = /([A-Z][A-Za-z&.,' ]{3,60}?(?:LIMITED|LTD\.?|LLP|BANK|INSURANCE(?: COMPANY)?|CORPORATION|UNIVERSITY|COLLEGE|BOARD|DEPARTMENT|AUTHORITY|SERVICES|BROKERS))\b/.exec(flat.slice(0, 1200).toUpperCase() === flat.slice(0, 1200) ? flat : flat);
  const issuer = issuerMatch ? titleCase(clean(issuerMatch[1].replace(/^(?:PAGE \d+ )/i, ""))) : "";

  const nameMatch = /\b(?:name of (?:the )?(?:holder|insured|policy ?holder|account holder|customer|client|employee)|client name|account holder|customer name|insured name|holder name|employee name|student name|candidate name|name)\s*[:\-]?\s+([A-Z][A-Za-z.' ]{2,40}?)(?=\s{2,}|\s+(?:DOB|Date|Address|Father|Sex|Gender|PAN|Phone|Mobile|A\/C|Client|DP|Policy|Email|S\/O|D\/O|W\/O)\b|[,;\n]|$)/.exec(text);
  const holder = nameMatch ? titleCase(clean(nameMatch[1])) : "";

  const dates: SummaryDate[] = [];
  const seen = new Set<string>();
  for (const entry of DATE_LABELS) {
    const re = new RegExp(`${entry.re}[^\\d\\n]{0,28}?${DATE_RE}`, "ig");
    let match: RegExpExecArray | null;
    while ((match = re.exec(flat)) && dates.length < 10) {
      const parsed = parseDate(match[1]);
      if (!parsed) continue;
      const key = `${entry.label}|${iso(parsed)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const rel = relative(parsed, entry.expiry);
      dates.push({ label: entry.label, display: show(parsed), iso: iso(parsed), relative: rel.text, tone: rel.tone });
    }
  }
  if (dates.length < 3) {
    const loose = new RegExp(DATE_RE, "ig");
    let match: RegExpExecArray | null;
    while ((match = loose.exec(flat)) && dates.length < 6) {
      const parsed = parseDate(match[1]);
      if (!parsed || dates.some((d) => d.iso === iso(parsed))) continue;
      dates.push({ label: "Date found", display: show(parsed), iso: iso(parsed), relative: relative(parsed, false).text, tone: "info" });
    }
  }

  const amounts: SummaryFact[] = [];
  const amountRe = /(?:₹|rs\.?|inr)\s?([\d,]+(?:\.\d{1,2})?)/ig;
  let am: RegExpExecArray | null;
  while ((am = amountRe.exec(flat)) && amounts.length < 6) {
    const before = flat.slice(Math.max(0, am.index - 34), am.index).toLowerCase();
    const label = AMOUNT_LABELS.find((entry) => before.includes(entry.toLowerCase())) ?? "Amount";
    const value = `₹${am[1].replace(/,+$/, "")}`;
    if (!amounts.some((a) => a.value === value && a.label === label)) amounts.push({ label, value });
  }

  const identifiers: SummaryFact[] = [];
  const addId = (label: string, value: string) => { if (!identifiers.some((i) => i.label === label)) identifiers.push({ label, value: maskTail(value), raw: value }); };
  const pan = /\b[A-Z]{5}\d{4}[A-Z]\b/.exec(flat); if (pan) addId("PAN", pan[0]);
  const gst = /\b\d{2}[A-Z]{5}\d{4}[A-Z]\dZ[A-Z\d]\b/.exec(flat); if (gst) addId("GSTIN", gst[0]);
  const ifsc = /\b[A-Z]{4}0[A-Z0-9]{6}\b/.exec(flat); if (ifsc) identifiers.push({ label: "IFSC", value: ifsc[0] });
  for (const entry of ID_LABELS) {
    const m = new RegExp(`${entry.re}\\s*[:\\-]?\\s*([A-Z0-9][A-Z0-9\\-/]{4,23})`, "i").exec(flat);
    if (m && /\d/.test(m[1])) addId(entry.label, m[1]);
  }
  const emails = [...flat.matchAll(/[\w.+-]+@[\w-]+\.[\w.-]+/g)].map((hit) => hit[0]).filter((hit) => !/^email/i.test(hit));
  const email = emails.length ? [emails[emails.length - 1]] : null; if (email) identifiers.push({ label: "Email", value: email[0].replace(/^(.{2}).*(@.*)$/, "$1•••$2"), raw: email[0] });
  const phone = /(?:\+91[\s-]?)?\b[6-9]\d{9}\b/.exec(flat); if (phone) addId("Mobile", phone[0]);

  const facts: SummaryFact[] = [];
  if (issuer) facts.push({ label: "Issued by", value: issuer });
  if (holder) facts.push({ label: "Holder / name", value: holder });
  const statusMatch = /\b(?:a\/c|account|policy|status)\s*status\s*[:\-]?\s*([A-Za-z ]{3,24}?)(?=\s{2,}|\s+[A-Z][a-z]+:|\s+(?:A\/C|BO|DP|Client)|$)/i.exec(flat.replace(/\s+/g, " "));
  const statusWord = /\b(CLOSED|ACTIVE|ACTIVATED|INACTIVE|SUSPENDED|EXPIRED|LAPSED|CANCELLED|MATURED)\b/i.exec(flat);
  const status = statusMatch ? clean(statusMatch[1]) : statusWord ? statusWord[1] : "";
  if (status) facts.push({ label: "Status mentioned", value: titleCase(status.replace(/\s*(?:t\s*o\s*b\s*e\s*)/i, "")) });

  const highlights: ScanSummary["highlights"] = [];
  for (const d of dates.filter((entry) => entry.tone === "bad" || entry.tone === "warn")) highlights.push({ text: `${d.label}: ${d.display} (${d.relative})`, tone: d.tone });
  if (/\b(?:closed|closure)\b/i.test(flat) && kind.startsWith("Demat")) highlights.push({ text: "The report mentions a closed or closing account — confirm its status with the broker.", tone: "warn" });
  if (!input.textDetected) highlights.push({ text: "No text was detected; this may be a low-quality image. Try a clearer scan.", tone: "bad" });
  else if (input.confidence !== null && input.confidence < 60) highlights.push({ text: `OCR confidence is only ${input.confidence}% — verify extracted values against the original.`, tone: "warn" });

  const earliest = dates.find((d) => /opening|start|issue/i.test(d.label));
  const keyDate = dates.find((d) => /expiry|due|closure/i.test(d.label));
  const headline = [kind, issuer && `from ${issuer}`, holder && `for ${holder}`].filter(Boolean).join(" ")
    + (earliest ? ` · ${earliest.label.toLowerCase()} ${earliest.display}` : "")
    + (keyDate ? ` · ${keyDate.label.toLowerCase()} ${keyDate.display}` : "")
    + ".";

  const stats: SummaryFact[] = [
    { label: "Pages scanned", value: `${input.pagesProcessed} of ${input.totalPages}` },
    { label: "Words read", value: words.toLocaleString() },
    { label: "Readability", value: `${input.readability}${input.confidence !== null ? ` · ${input.confidence}%` : ""}` },
  ];

  const plain = [
    `Document summary — ${input.title || input.fileName}`,
    headline,
    ...facts.map((f) => `${f.label}: ${f.value}`),
    ...dates.map((d) => `${d.label}: ${d.display} (${d.relative})`),
    ...amounts.map((a) => `${a.label}: ${a.value}`),
    ...identifiers.map((i) => `${i.label}: ${i.value}`),
    ...highlights.map((h) => `Note: ${h.text}`),
  ].join("\n");

  const { fields, preamble } = extractFields(text);
  return { kind, headline, highlights, facts, dates, amounts, identifiers, stats, fields, preamble, plain };
}

// ---- Labelled field extraction -------------------------------------------------------------
const FIELD_LABELS = [
  "First Holder Name", "First Holder PAN", "Second Holder Name", "Second Holder PAN", "Third Holder Name", "Third Holder PAN",
  "Correspondence Address", "Permanent Address", "Nominee's Gaurdian Name", "Nominee's Guardian Name", "Nominee Name", "Nominee Type",
  "A/C Opening Dt", "A/C Closure Dt", "A/C Status", "A/C Category", "Bank A/C No.", "Bank A/C Type", "Bank Name", "A/C No",
  "BO Status", "BO SubStatus", "BO Freeze Status", "DP Int Ref No", "DP ID", "Client ID", "Closure Init By", "Purchase Waiver",
  "Registered For Easi", "Registered For Easiest SMS", "SMS Mobile No", "Email D/L Flag", "Annual Report Flag", "Electronic",
  "RBI Ref No", "RBI Approval Dt", "BSDA Flag", "RGESS Flag", "Pledge SI Flag", "Residual Sec Flag", "ECS Flag", "POA Details", "POA Master Id", "POA Name", "POA Reference",
  "Nationality", "Occupation", "Stmt Cycle", "End Of Month", "Phone/Fax", "MICR No.", "IFSC Code", "Date Of Birth", "Date of Issue", "Date of Expiry", "Valid Till",
  "Father's Name", "Mother's Name", "Husband's Name", "Policy Number", "Policy No", "Sum Insured", "Premium", "Account Number", "Account Name", "Customer ID", "Branch",
  "Invoice No", "Invoice Date", "GSTIN", "Vehicle No", "Registration No", "Chassis No", "Engine No", "Gender", "Address", "Aadhaar", "UID", "Sex", "Email", "Mobile", "Phone", "Name", "PAN",
].sort((a, b) => b.length - a.length);
const FIELD_RE = new RegExp(`(?<![A-Za-z])(${FIELD_LABELS.map((label) => [...label.replace(/\s+/g, "")].map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*")).join("|")})(?![A-Za-z])`, "gi");
const SENSITIVE_FIELD = /pan|uid|aadhaar|a\/c no|account|phone|mobile|email|birth|address|micr|client id|dp id|ref|policy|customer|chassis|engine|registration|gstin/i;

function extractFields(text: string): { fields: ScanField[]; preamble: string } {
  const flat = text.replace(/\bPage \d+\b/g, " ").replace(/\s+/g, " ").trim();
  const hits: { label: string; start: number; end: number }[] = [];
  let m: RegExpExecArray | null;
  FIELD_RE.lastIndex = 0;
  while ((m = FIELD_RE.exec(flat))) hits.push({ label: m[1], start: m.index, end: m.index + m[0].length });
  const fields: ScanField[] = [];
  hits.forEach((hit, index) => {
    const next = hits[index + 1]?.start ?? flat.length;
    let value = flat.slice(hit.end, next).replace(/^[\s:.\-–]+/, "").trim();
    const limit = /address/i.test(hit.label) ? 150 : 90;
    if (value.length > limit) value = value.slice(0, limit).replace(/\s+\S*$/, "");
    if (!value || /^[•\W]+$/.test(value)) return;
    const label = FIELD_LABELS.find((entry) => entry.replace(/\s+/g, "").toLowerCase() === hit.label.replace(/\s+/g, "").toLowerCase()) ?? hit.label.replace(/\s+/g, " ");
    if (fields.some((f) => f.label === label && f.value === value)) return;
    fields.push({ label, value, sensitive: SENSITIVE_FIELD.test(label) });
  });
  return { fields, preamble: hits.length ? flat.slice(0, hits[0].start).trim() : flat };
}

/** Masks a value for display: keeps the last four characters of long identifiers. */
export function maskFieldValue(label: string, value: string): string {
  if (/email/i.test(label)) return value.replace(/^(.{2}).*(@.*)$/, "$1•••$2");
  if (/address|birth|name/i.test(label) && !/bank name/i.test(label)) return "••••••";
  return maskTail(value);
}
