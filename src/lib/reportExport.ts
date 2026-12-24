// Styled CSV, Excel and PDF exports shared by every report. Heavy libraries load on demand to keep the main bundle small.

type Cell = string | number | boolean | null | undefined | object;
type Kind = "text" | "money" | "number" | "percent" | "date";
type Tone = "good" | "warn" | "bad" | "muted";

interface Column {
  header: string;
  kind: Kind;
  signed: boolean;
  status: boolean;
  cells: (string | number | Date)[];
  total: number | null;
}

interface Prepared {
  columns: Column[];
  rowCount: number;
  currency: string;
  mixedCurrency: boolean;
}

const PALETTE = {
  primary: "FF2F6B4A",
  primaryDark: "FF1F4D36",
  tint: "FFDDEBE0",
  zebra: "FFF4F8F5",
  line: "FFC9D2CA",
  text: "FF202B25",
  muted: "FF7A857C",
  positive: "FF1E7A44",
  negative: "FFC0392B",
};

const TONES: Record<Tone, { fill: string; font: string }> = {
  good: { fill: "FFDCF0E2", font: "FF1E6B3A" },
  warn: { fill: "FFFFF1CC", font: "FF8A5A00" },
  bad: { fill: "FFFBE0E0", font: "FFB3261E" },
  muted: { fill: "FFECEFEC", font: "FF5B655E" },
};

const TEXT_ONLY_HEADER = /(^|\s)(id|ref|reference|number|no|phone|mobile|code|pin|zip|account|year|isin|symbol|folio|policy|date)(\s|$)/i;
const PERCENT_HEADER = /%|percent|return/i;
const MONEY_HEADER = /amount|price|value|invested|difference|profit|loss|total|cost|balance|spend|debit|credit|nav|salary|income|emi|premium|fee|paid|due|outflow|inflow|worth/i;
const SIGNED_HEADER = /profit|loss|difference|change|return|gain|variance|net|p\/l/i;
const STATUS_HEADER = /status|state|health/i;

export function humanizeColumn(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^./, (c) => c.toUpperCase());
}

function stamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function fileBase(label: string): string {
  return `${label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "report"}-${stamp()}`;
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function reportTitle(label: string): string {
  return humanizeColumn(label.replace(/-report$/, ""));
}

function flatten(value: Cell): string | number | boolean {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.map((entry) => String(flatten(entry as Cell))).filter(Boolean).join("; ");
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return Object.entries(value).map(([key, entry]) => `${humanizeColumn(key)}: ${String(flatten(entry as Cell))}`).join("; ");
}

function toNumber(value: string | number | boolean): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.replace(/[,\s₹$€£]/g, "").replace(/^\((.*)\)$/, "-$1");
  if (!text || !/^[-+]?\d+(\.\d+)?$/.test(text)) return null;
  return Number(text);
}

function toDate(value: string | number | boolean): Date | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(date.getTime()) ? null : date;
}

function tidyText(value: string | number | boolean): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value).replace(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})[^ ]*$/, "$1 $2");
}

function toneOf(text: string): Tone | null {
  const value = text.toLowerCase();
  if (/past due|overdue|unpaid|failed|cancel|reject|expired|missing|declin|error/.test(value)) return "bad";
  if (/due soon|pending|partial|processing|review|stale|warning|draft/.test(value)) return "warn";
  if (/paid|valid|active|received|settled|complete|success|ready|verified|^ok$/.test(value)) return "good";
  if (/archiv|inactive|closed|no due date|not applicable/.test(value)) return "muted";
  return null;
}

function prepare(rows: readonly object[]): Prepared {
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const currencyKey = keys.find((key) => humanizeColumn(key).toLowerCase() === "currency");
  const currencies = currencyKey
    ? [...new Set(rows.map((row) => String(Reflect.get(row, currencyKey) ?? "").trim()).filter(Boolean))]
    : [];
  const currency = currencies.length === 1 ? currencies[0] : "";
  const columns: Column[] = keys.map((key) => {
    const header = humanizeColumn(key);
    const raw = rows.map((row) => flatten(Reflect.get(row, key) as Cell));
    const filled = raw.filter((value) => value !== "");
    const dateShare = filled.length ? filled.filter((value) => toDate(value) !== null).length / filled.length : 0;
    const numeric = filled.map(toNumber);
    const numericShare = filled.length ? numeric.filter((value) => value !== null).length / filled.length : 0;
    let kind: Kind = "text";
    if (filled.length && dateShare >= 0.9) kind = "date";
    else if (filled.length && numericShare >= 0.9 && !TEXT_ONLY_HEADER.test(header)) {
      kind = PERCENT_HEADER.test(header) ? "percent" : MONEY_HEADER.test(header) ? "money" : "number";
    }
    const cells = raw.map((value) => {
      if (value === "") return "";
      if (kind === "date") return toDate(value) ?? tidyText(value);
      if (kind === "text") return tidyText(value);
      return toNumber(value) ?? tidyText(value);
    });
    const total = kind === "money"
      ? cells.reduce<number>((sum, cell) => sum + (typeof cell === "number" ? cell : 0), 0)
      : null;
    return {
      header,
      kind,
      signed: kind !== "text" && kind !== "date" && SIGNED_HEADER.test(header),
      status: kind === "text" && STATUS_HEADER.test(header),
      cells,
      total,
    };
  });
  return { columns, rowCount: rows.length, currency, mixedCurrency: currencies.length > 1 };
}

function symbolFor(code: string): string {
  if (!/^[A-Za-z]{3}$/.test(code)) return "";
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency: code.toUpperCase(), currencyDisplay: "narrowSymbol" })
      .formatToParts(0).find((part) => part.type === "currency")?.value ?? "";
  } catch {
    return "";
  }
}

function formatNumber(value: number, kind: Kind, currency: string): string {
  if (kind === "percent") return `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;
  const text = value.toLocaleString(undefined, kind === "money"
    ? { minimumFractionDigits: 2, maximumFractionDigits: 2 }
    : { maximumFractionDigits: 4 });
  if (kind !== "money" || !currency) return text;
  const symbol = symbolFor(currency);
  // PDF fonts only cover basic Latin symbols, so other currencies show their ISO code instead.
  return /^[$£€¥]$/.test(symbol) ? `${symbol}${text}` : `${currency.toUpperCase()} ${text}`;
}

function showsTotals(prepared: Prepared): boolean {
  return prepared.rowCount > 1 && !prepared.mixedCurrency && prepared.columns.some((column) => column.kind === "money");
}

// ---------- CSV ----------

function csvEscape(value: string | number): string {
  const text = String(value);
  const safe = typeof value === "string" && /^[\s\u0000-\u001f]*[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function reportCsvText(rows: readonly object[]): string {
  const { columns, rowCount } = prepare(rows);
  if (!columns.length || !rowCount) return "";
  const lines = [columns.map((column) => csvEscape(column.header)).join(",")];
  for (let index = 0; index < rowCount; index += 1) {
    lines.push(columns.map((column) => {
      const cell = column.cells[index];
      if (cell instanceof Date) return cell.toISOString().slice(0, 10);
      return csvEscape(cell === undefined ? "" : cell);
    }).join(","));
  }
  return lines.join("\r\n");
}

export function downloadReportCsv(label: string, rows: readonly object[]): boolean {
  const text = reportCsvText(rows);
  if (!text) return false;
  save(new Blob(["\uFEFF", text], { type: "text/csv;charset=utf-8" }), `${fileBase(label)}.csv`);
  return true;
}

// ---------- Excel ----------

export async function downloadReportXlsx(label: string, rows: readonly object[], summary: string): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const prepared = prepare(rows);
  const { columns, rowCount, currency } = prepared;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "MyFinanceTracker";
  workbook.title = reportTitle(label);
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("Report", {
    properties: { tabColor: { argb: PALETTE.primary } },
    views: [{ state: "frozen", ySplit: 4, showGridLines: false }],
    pageSetup: { orientation: columns.length > 6 ? "landscape" : "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9, printTitlesRow: "4:4" },
    headerFooter: { oddFooter: "&LMyFinanceTracker&CPage &P of &N&R&D" },
  });
  const lastCol = Math.max(columns.length, 1);
  const fill = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });

  sheet.mergeCells(1, 1, 1, lastCol);
  const title = sheet.getCell(1, 1);
  title.value = reportTitle(label);
  title.font = { name: "Calibri", size: 18, bold: true, color: { argb: "FFFFFFFF" } };
  title.fill = fill(PALETTE.primary);
  title.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  sheet.getRow(1).height = 34;

  sheet.mergeCells(2, 1, 2, lastCol);
  const note = sheet.getCell(2, 1);
  note.value = summary;
  note.font = { name: "Calibri", size: 10, italic: true, color: { argb: PALETTE.text } };
  note.fill = fill(PALETTE.tint);
  note.alignment = { wrapText: true, vertical: "middle", indent: 1 };
  sheet.getRow(2).height = Math.min(90, Math.max(30, 15 * Math.ceil(summary.length / Math.max(60, lastCol * 14))));

  sheet.mergeCells(3, 1, 3, lastCol);
  const meta = sheet.getCell(3, 1);
  const totalNote = showsTotals(prepared) ? "" : prepared.mixedCurrency ? " · Totals omitted: multiple currencies, never combined" : "";
  meta.value = `Generated ${new Date().toLocaleString()} · ${rowCount.toLocaleString()} rows${totalNote}`;
  meta.font = { name: "Calibri", size: 9, color: { argb: PALETTE.muted } };
  meta.alignment = { indent: 1, vertical: "middle" };

  const head = sheet.getRow(4);
  columns.forEach((column, index) => {
    const cell = head.getCell(index + 1);
    cell.value = column.header;
    cell.font = { name: "Calibri", bold: true, size: 11, color: { argb: "FFFFFFFF" } };
    cell.fill = fill(PALETTE.primaryDark);
    cell.border = { bottom: { style: "medium", color: { argb: PALETTE.primary } } };
    cell.alignment = { vertical: "middle", wrapText: true, horizontal: column.kind === "text" || column.kind === "date" ? "left" : "right" };
  });
  head.height = 26;

  const symbol = currency ? symbolFor(currency) : "";
  const moneyFormat = symbol ? `"${symbol}"#,##0.00;[Red]-"${symbol}"#,##0.00` : "#,##0.00;[Red]-#,##0.00";
  for (let index = 0; index < rowCount; index += 1) {
    const row = sheet.getRow(5 + index);
    columns.forEach((column, colIndex) => {
      const cell = row.getCell(colIndex + 1);
      const value = column.cells[index];
      cell.value = value === "" || value === undefined ? null : value;
      cell.font = { name: "Calibri", size: 10, color: { argb: PALETTE.text } };
      cell.border = { bottom: { style: "hair", color: { argb: PALETTE.line } } };
      cell.alignment = { vertical: "middle", wrapText: column.kind === "text" };
      if (index % 2 === 1) cell.fill = fill(PALETTE.zebra);
      if (typeof value === "number") {
        cell.alignment = { horizontal: "right", vertical: "middle" };
        cell.numFmt = column.kind === "money" ? moneyFormat
          : column.kind === "percent" ? '0.00"%";[Red]-0.00"%"'
            : Number.isInteger(value) ? "#,##0" : "#,##0.00##";
        if (column.signed && value !== 0) cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: value > 0 ? PALETTE.positive : PALETTE.negative } };
      } else if (value instanceof Date) {
        cell.numFmt = "dd-mmm-yyyy";
        cell.alignment = { horizontal: "left", vertical: "middle" };
      } else if (column.status && typeof value === "string") {
        const tone = toneOf(value);
        if (tone) {
          cell.fill = fill(TONES[tone].fill);
          cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: TONES[tone].font } };
          cell.alignment = { horizontal: "center", vertical: "middle" };
        }
      }
    });
  }

  if (showsTotals(prepared)) {
    const totalRow = sheet.getRow(5 + rowCount);
    totalRow.height = 22;
    columns.forEach((column, colIndex) => {
      const cell = totalRow.getCell(colIndex + 1);
      cell.fill = fill(PALETTE.tint);
      cell.border = { top: { style: "medium", color: { argb: PALETTE.primary } } };
      cell.font = { name: "Calibri", bold: true, size: 11, color: { argb: PALETTE.primaryDark } };
      if (colIndex === 0) cell.value = "Total";
      if (column.total !== null) {
        const letter = sheet.getColumn(colIndex + 1).letter;
        cell.value = { formula: `SUBTOTAL(109,${letter}5:${letter}${4 + rowCount})`, result: column.total };
        cell.numFmt = moneyFormat;
        cell.alignment = { horizontal: "right" };
      }
    });
  }

  columns.forEach((column, index) => {
    const longest = column.cells.reduce<number>((max, cell) => {
      const length = cell instanceof Date ? 11 : typeof cell === "number" ? formatNumber(cell, column.kind, "").length + 1 : String(cell ?? "").length;
      return Math.max(max, length);
    }, column.header.length);
    sheet.getColumn(index + 1).width = Math.min(46, Math.max(12, longest + 3));
  });
  if (rowCount) sheet.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + rowCount, column: lastCol } };

  const buffer = await workbook.xlsx.writeBuffer();
  save(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${fileBase(label)}.xlsx`);
}

// ---------- PDF ----------

type Rgb = [number, number, number];
const rgb = (argb: string): Rgb => [parseInt(argb.slice(2, 4), 16), parseInt(argb.slice(4, 6), 16), parseInt(argb.slice(6, 8), 16)];

export async function downloadReportPdf(label: string, rows: readonly object[], summary: string): Promise<void> {
  const [{ jsPDF }, autoTableModule] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const autoTable = autoTableModule.default;
  const prepared = prepare(rows);
  const { columns, rowCount, currency } = prepared;
  const landscape = columns.length > 5;
  const doc = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "pt", format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();

  doc.setFillColor(...rgb(PALETTE.primary));
  doc.rect(0, 0, width, 64, "F");
  doc.setFillColor(...rgb(PALETTE.primaryDark));
  doc.rect(0, 64, width, 4, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(19);
  doc.text(reportTitle(label), 36, 40);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text("MyFinanceTracker", width - 36, 28, { align: "right" });
  doc.text(new Date().toLocaleString(), width - 36, 42, { align: "right" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...rgb(PALETTE.text));
  const lines = doc.splitTextToSize(summary, width - 72) as string[];
  doc.text(lines, 36, 92);
  let cursor = 92 + lines.length * 11 + 8;

  const chips: { label: string; value: string }[] = [{ label: "Rows", value: rowCount.toLocaleString() }];
  if (showsTotals(prepared)) {
    columns.filter((column) => column.kind === "money" && column.total !== null).slice(0, 3)
      .forEach((column) => chips.push({ label: `Total ${column.header.toLowerCase()}`, value: formatNumber(column.total ?? 0, "money", currency) }));
  } else if (prepared.mixedCurrency) {
    chips.push({ label: "Totals", value: "Omitted (multiple currencies)" });
  }
  const chipWidth = Math.min(170, (width - 72 - (chips.length - 1) * 8) / chips.length);
  chips.forEach((chip, index) => {
    const x = 36 + index * (chipWidth + 8);
    doc.setFillColor(...rgb(PALETTE.tint));
    doc.roundedRect(x, cursor, chipWidth, 36, 5, 5, "F");
    doc.setFillColor(...rgb(PALETTE.primary));
    doc.rect(x, cursor + 6, 3, 24, "F");
    doc.setFontSize(7.5);
    doc.setTextColor(...rgb(PALETTE.muted));
    doc.text(chip.label.toUpperCase(), x + 10, cursor + 14, { maxWidth: chipWidth - 14 });
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(...rgb(PALETTE.primaryDark));
    doc.text(chip.value, x + 10, cursor + 29, { maxWidth: chipWidth - 14 });
    doc.setFont("helvetica", "normal");
  });
  cursor += 36 + 14;

  const body = Array.from({ length: rowCount }, (_, index) => columns.map((column) => {
    const cell = column.cells[index];
    if (cell instanceof Date) return cell.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
    if (typeof cell === "number") return formatNumber(cell, column.kind, column.kind === "money" ? currency : "");
    return cell === undefined ? "" : String(cell);
  }));
  const foot = showsTotals(prepared)
    ? [columns.map((column, index) => column.total !== null ? formatNumber(column.total, "money", currency) : index === 0 ? "Total" : "")]
    : undefined;
  const columnStyles = Object.fromEntries(columns.map((column, index) => [index, { halign: column.kind === "text" || column.kind === "date" ? "left" : "right" }]));

  autoTable(doc, {
    startY: cursor,
    head: [columns.map((column) => column.header)],
    body,
    foot,
    showFoot: "lastPage",
    styles: { fontSize: columns.length > 10 ? 6.5 : 7.5, cellPadding: 3.5, overflow: "linebreak", textColor: rgb(PALETTE.text), lineColor: rgb(PALETTE.line), lineWidth: 0 },
    headStyles: { fillColor: rgb(PALETTE.primaryDark), textColor: [255, 255, 255], fontStyle: "bold", lineWidth: 0 },
    footStyles: { fillColor: rgb(PALETTE.tint), textColor: rgb(PALETTE.primaryDark), fontStyle: "bold" },
    alternateRowStyles: { fillColor: rgb(PALETTE.zebra) },
    columnStyles: columnStyles as Record<number, { halign: "left" | "right" }>,
    margin: { left: 36, right: 36, top: 40, bottom: 40 },
    didParseCell: (data) => {
      if (data.section === "head" || data.section === "foot") {
        const kind = columns[data.column.index]?.kind;
        data.cell.styles.halign = kind === "text" || kind === "date" || kind === undefined ? "left" : "right";
        return;
      }
      if (data.section !== "body") return;
      const column = columns[data.column.index];
      const cell = column?.cells[data.row.index];
      if (!column) return;
      if (typeof cell === "number" && column.signed && cell !== 0) {
        data.cell.styles.textColor = rgb(cell > 0 ? PALETTE.positive : PALETTE.negative);
        data.cell.styles.fontStyle = "bold";
      } else if (column.status && typeof cell === "string") {
        const tone = toneOf(cell);
        if (tone) {
          data.cell.styles.fillColor = rgb(TONES[tone].fill);
          data.cell.styles.textColor = rgb(TONES[tone].font);
          data.cell.styles.fontStyle = "bold";
          data.cell.styles.halign = "center";
        }
      }
    },
  });

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(...rgb(PALETTE.line));
    doc.line(36, height - 28, width - 36, height - 28);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...rgb(PALETTE.muted));
    doc.text("MyFinanceTracker", 36, height - 16);
    doc.text(`Page ${page} of ${pages}`, width - 36, height - 16, { align: "right" });
  }
  doc.save(`${fileBase(label)}.pdf`);
}
