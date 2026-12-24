// Styled Excel, PDF and CSV exports for report tables. Heavy libraries load on demand to keep the main bundle small.

import { exportCsvRows } from "./data";

type Cell = string | number | boolean | null | undefined | object;
type Tone = "good" | "bad" | "warn" | "info" | "";

export interface ReportSheet {
  name: string;
  rows: readonly object[];
  /** Optional one-line note shown under the sheet title. */
  note?: string;
}

interface Column {
  key: string;
  header: string;
  kind: "number" | "money" | "percent" | "date" | "text";
  sumable: boolean;
}

const BRAND = { dark: "2F6B4A", mid: "4B8B63", soft: "DDEBE0", faint: "F3F8F4", ink: "1F3A2B" };
const GOOD = /^(paid|completed|complete|done|active|received|success|succeeded|settled|ok|yes|true|on track|current|closed|resolved)$/i;
const BAD = /^(unpaid|overdue|failed|missed|cancelled|canceled|rejected|expired|error|no|false|late|loss|critical)$/i;
const WARN = /^(pending|due|due soon|partial|partially paid|upcoming|open|in progress|skipped|planned|stale|missing|review|warning)$/i;

export function humanizeColumn(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^./, (c) => c.toUpperCase());
}

function flatten(value: Cell): string | number | boolean {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (Array.isArray(value)) return value.map((item) => String(flatten(item as Cell))).join("; ");
  if (typeof value === "object") {
    return Object.entries(value as Record<string, Cell>)
      .filter(([, inner]) => inner !== null && inner !== undefined && inner !== "")
      .map(([key, inner]) => `${humanizeColumn(key)}: ${String(flatten(inner))}`)
      .join("; ");
  }
  return value;
}

function isoDate(value: unknown): boolean {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}(?:[T ][\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(value);
}

function prettyDate(value: string): string {
  const parsed = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function tone(value: unknown): Tone {
  if (typeof value === "boolean") return value ? "good" : "bad";
  if (typeof value !== "string") return "";
  const text = value.trim();
  if (GOOD.test(text)) return "good";
  if (BAD.test(text)) return "bad";
  if (WARN.test(text)) return "warn";
  return "";
}

function build(rows: readonly object[]) {
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const values = rows.map((row) => keys.map((key) => flatten(Reflect.get(row, key) as Cell)));
  const columns: Column[] = keys.map((key, index) => {
    const filled = values.map((row) => row[index]).filter((value) => value !== "");
    const numeric = filled.length > 0 && filled.every((value) => typeof value === "number");
    const dates = filled.length > 0 && filled.every(isoDate);
    const name = key.toLowerCase();
    const percent = numeric && /percent|%|rate\b|return|share|ratio|utili[sz]ation/.test(name);
    const money = numeric && !percent && /amount|price|total|value|spend|spent|balance|cost|invested|profit|loss|income|paid|due|emi|outstanding|budget|salary|fee|payment|saving|worth|p\/l|gain|change/.test(name);
    const identifier = /(^|[^a-z])(id|year|day|month|number|no|pin|phone|code)([^a-z]|$)/.test(name);
    const kind: Column["kind"] = dates ? "date" : percent ? "percent" : money ? "money" : numeric ? "number" : "text";
    return { key, header: humanizeColumn(key), kind, sumable: (kind === "money" || kind === "number") && !identifier };
  });
  return { columns, values };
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

function formatNumber(value: number, kind: Column["kind"]): string {
  if (kind === "percent") return `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;
  return value.toLocaleString(undefined, kind === "money" ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 2 });
}

function totalsFor(columns: readonly Column[], values: readonly (readonly (string | number | boolean)[])[]) {
  return columns.map((column, index) => column.sumable
    ? values.reduce((sum, row) => sum + (typeof row[index] === "number" ? row[index] : 0), 0)
    : null);
}

function columnLetter(index: number): string {
  let n = index + 1;
  let letter = "";
  while (n > 0) {
    const rest = (n - 1) % 26;
    letter = String.fromCharCode(65 + rest) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

const TONE_FILL: Record<Exclude<Tone, "">, { fill: string; font: string }> = {
  good: { fill: "D9F0E1", font: "1D6B3C" },
  bad: { fill: "FBDCDC", font: "A32626" },
  warn: { fill: "FFF0CC", font: "8A5A00" },
  info: { fill: "DCEBFA", font: "1F4F8A" },
};

function sheetName(name: string, used: Set<string>): string {
  let base = name.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 28) || "Sheet";
  let candidate = base;
  let n = 2;
  while (used.has(candidate.toLowerCase())) candidate = `${base.slice(0, 25)} ${n++}`;
  used.add(candidate.toLowerCase());
  base = candidate;
  return base;
}

/** One workbook, one styled sheet per entry, plus an overview sheet when there is more than one. */
export async function downloadReportWorkbook(label: string, title: string, sheets: readonly ReportSheet[], summary = ""): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "MyFinanceTracker";
  workbook.created = new Date();
  const used = new Set<string>();
  const usable = sheets.filter((sheet) => sheet.rows.length > 0);
  const list = usable.length ? usable : [{ name: "Report", rows: [{ Note: "No records matched the selected filters." }] } as ReportSheet];

  const overview = workbook.addWorksheet(sheetName("Overview", used), { views: [{ showGridLines: false }] });
  overview.columns = [{ width: 4 }, { width: 34 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }];
  overview.mergeCells("B2:F2");
  const head = overview.getCell("B2");
  head.value = title;
  head.font = { name: "Calibri", size: 20, bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${BRAND.dark}` } };
  head.alignment = { vertical: "middle", indent: 1 };
  overview.getRow(2).height = 40;
  overview.mergeCells("B3:F3");
  const sub = overview.getCell("B3");
  sub.value = summary || `Generated ${new Date().toLocaleString()}`;
  sub.font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF555F57" } };
  sub.alignment = { wrapText: true, vertical: "top", indent: 1 };
  sub.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${BRAND.faint}` } };
  overview.getRow(3).height = summary.length > 110 ? 44 : 28;

  let line = 5;
  const tableHead = overview.getRow(line);
  ["Sheet", "Records", "Columns"].forEach((text, i) => {
    const cell = tableHead.getCell(2 + i);
    cell.value = text;
    cell.font = { name: "Calibri", bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${BRAND.mid}` } };
    cell.alignment = { horizontal: i ? "right" : "left", indent: i ? 0 : 1 };
  });
  line += 1;
  const built = list.map((sheet) => ({ sheet, tab: sheetName(sheet.name, used), ...build(sheet.rows) }));
  built.forEach(({ sheet, tab, columns, values }, i) => {
    const row = overview.getRow(line + i);
    row.getCell(2).value = { text: sheet.name, hyperlink: `#'${tab}'!A1` } as import("exceljs").CellValue;
    row.getCell(2).font = { name: "Calibri", color: { argb: "FF1F5FA8" }, underline: true };
    row.getCell(2).alignment = { indent: 1 };
    row.getCell(3).value = values.length;
    row.getCell(3).numFmt = "#,##0";
    row.getCell(4).value = columns.length;
    [2, 3, 4].forEach((c) => {
      row.getCell(c).border = { bottom: { style: "hair", color: { argb: "FFC9D2CA" } } };
      if (i % 2) row.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${BRAND.faint}` } };
    });
  });
  line += built.length + 1;

  // KPI totals for the first (main) sheet
  const main = built[0];
  const totals = totalsFor(main.columns, main.values);
  const kpis = main.columns.map((column, index) => ({ column, total: totals[index] })).filter((item) => item.total !== null).slice(0, 8);
  if (kpis.length) {
    overview.getCell(line, 2).value = `Totals · ${main.sheet.name}`;
    overview.getCell(line, 2).font = { name: "Calibri", size: 12, bold: true, color: { argb: `FF${BRAND.ink}` } };
    line += 1;
    kpis.forEach(({ column, total }, i) => {
      const row = overview.getRow(line + i);
      const label2 = row.getCell(2);
      label2.value = column.header;
      label2.font = { name: "Calibri", color: { argb: "FF555F57" } };
      label2.alignment = { indent: 1 };
      const value = row.getCell(3);
      value.value = total;
      value.numFmt = column.kind === "money" ? "#,##0.00" : "#,##0.##";
      value.font = { name: "Calibri", bold: true, size: 12, color: { argb: `FF${BRAND.dark}` } };
      value.alignment = { horizontal: "right" };
      [2, 3].forEach((c) => {
        row.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${BRAND.soft}` } };
        row.getCell(c).border = { bottom: { style: "thin", color: { argb: "FFFFFFFF" } } };
      });
    });
    line += kpis.length + 1;
  }
  overview.getCell(line, 2).value = `Generated ${new Date().toLocaleString()} · MyFinanceTracker`;
  overview.getCell(line, 2).font = { name: "Calibri", size: 9, color: { argb: "FF7A857C" } };

  for (const { sheet, tab, columns, values } of built) {
    const ws = workbook.addWorksheet(tab, { views: [{ state: "frozen", ySplit: 3, showGridLines: false }] });
    const lastCol = Math.max(columns.length, 1);
    ws.mergeCells(1, 1, 1, lastCol);
    const banner = ws.getCell(1, 1);
    banner.value = built.length > 1 ? `${title} · ${sheet.name}` : title;
    banner.font = { name: "Calibri", size: 15, bold: true, color: { argb: "FFFFFFFF" } };
    banner.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${BRAND.dark}` } };
    banner.alignment = { vertical: "middle", indent: 1 };
    ws.getRow(1).height = 30;
    ws.mergeCells(2, 1, 2, lastCol);
    const note = ws.getCell(2, 1);
    note.value = `${sheet.note ?? summary} · ${values.length} rows · generated ${new Date().toLocaleString()}`.replace(/^ · /, "");
    note.font = { name: "Calibri", size: 9, italic: true, color: { argb: "FF555F57" } };
    note.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${BRAND.faint}` } };
    note.alignment = { wrapText: true, vertical: "middle", indent: 1 };
    ws.getRow(2).height = 30;

    const headRow = ws.getRow(3);
    columns.forEach((column, index) => {
      const cell = headRow.getCell(index + 1);
      cell.value = column.header;
      cell.font = { name: "Calibri", bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${BRAND.mid}` } };
      cell.alignment = { vertical: "middle", wrapText: true, horizontal: column.kind === "money" || column.kind === "number" || column.kind === "percent" ? "right" : "left" };
      cell.border = { bottom: { style: "medium", color: { argb: `FF${BRAND.dark}` } } };
    });
    headRow.height = 24;

    values.forEach((rowValues, rowIndex) => {
      const row = ws.getRow(4 + rowIndex);
      rowValues.forEach((value, colIndex) => {
        const column = columns[colIndex];
        const cell = row.getCell(colIndex + 1);
        cell.font = { name: "Calibri", size: 10 };
        cell.border = { bottom: { style: "hair", color: { argb: "FFC9D2CA" } } };
        cell.alignment = { vertical: "top", wrapText: typeof value === "string" && value.length > 40 };
        if (rowIndex % 2 === 1) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${BRAND.faint}` } };
        if (column.kind === "date" && typeof value === "string" && value) {
          const parsed = value.length === 10 ? new Date(Date.UTC(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10)))) : new Date(value);
          if (!Number.isNaN(parsed.getTime())) {
            cell.value = parsed;
            cell.numFmt = value.length === 10 ? "dd-mmm-yyyy" : "dd-mmm-yyyy hh:mm";
            cell.alignment = { horizontal: "left", vertical: "top" };
            return;
          }
        }
        cell.value = value as import("exceljs").CellValue;
        if (typeof value === "number") {
          cell.numFmt = column.kind === "money" ? "#,##0.00;[Red]-#,##0.00" : column.kind === "percent" ? '0.00"%";[Red]-0.00"%"' : Number.isInteger(value) ? "#,##0;[Red]-#,##0" : "#,##0.00;[Red]-#,##0.00";
          cell.alignment = { horizontal: "right", vertical: "top" };
        }
        const t = tone(value);
        if (t && typeof value !== "number") {
          const style = TONE_FILL[t];
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${style.fill}` } };
          cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: `FF${style.font}` } };
          cell.alignment = { horizontal: "center", vertical: "top" };
        }
      });
    });

    const totalIndexes = columns.map((column, index) => column.sumable ? index : -1).filter((index) => index >= 0);
    if (values.length > 1 && totalIndexes.length) {
      const totalRow = ws.getRow(4 + values.length);
      const first = totalRow.getCell(1);
      first.value = "Total";
      columns.forEach((column, index) => {
        const cell = totalRow.getCell(index + 1);
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${BRAND.soft}` } };
        cell.border = { top: { style: "medium", color: { argb: `FF${BRAND.dark}` } } };
        cell.font = { name: "Calibri", bold: true, color: { argb: `FF${BRAND.ink}` } };
        if (totalIndexes.includes(index)) {
          const letter = columnLetter(index);
          cell.value = { formula: `SUBTOTAL(109,${letter}4:${letter}${3 + values.length})`, result: totals[index] ?? 0 } as import("exceljs").CellValue;
          cell.numFmt = column.kind === "money" ? "#,##0.00;[Red]-#,##0.00" : "#,##0.##";
          cell.alignment = { horizontal: "right" };
        }
      });
      first.value = "Total";
      totalRow.height = 22;
    }

    columns.forEach((column, index) => {
      const longest = values.reduce((max, row) => Math.max(max, column.kind === "date" ? 12 : String(row[index] ?? "").length), column.header.length);
      ws.getColumn(index + 1).width = Math.min(46, Math.max(11, longest + 3));
    });
    if (values.length) ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3 + values.length, column: lastCol } };
    ws.pageSetup = { orientation: columns.length > 6 ? "landscape" : "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
    ws.headerFooter = { oddFooter: "&LMyFinanceTracker&CPage &P of &N&R&D" };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  save(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${fileBase(label)}.xlsx`);
}

export async function downloadReportXlsx(label: string, rows: readonly object[], summary: string): Promise<void> {
  await downloadReportWorkbook(label, reportTitle(label), [{ name: "Report", rows, note: summary }], summary);
}

export function downloadReportCsv(label: string, rows: readonly object[]): boolean {
  const { columns, values } = build(rows);
  if (!columns.length || !values.length) return false;
  const table = values.map((row) => Object.fromEntries(columns.map((column, index) => {
    const value = row[index];
    const shown = typeof value === "boolean" ? (value ? "Yes" : "No") : value;
    return [column.header, shown];
  })));
  const csv = exportCsvRows(table);
  save(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }), `${fileBase(label)}.csv`);
  return true;
}

export async function downloadReportPdf(label: string, rows: readonly object[], summary: string): Promise<void> {
  const [{ jsPDF }, autoTableModule] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const autoTable = autoTableModule.default;
  const { columns, values } = build(rows);
  const landscape = columns.length > 5;
  const doc = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "pt", format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const rgb = (hex: string): [number, number, number] => [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  const title = reportTitle(label);

  doc.setFillColor(...rgb(BRAND.dark));
  doc.rect(0, 0, width, 66, "F");
  doc.setFillColor(...rgb("8CC9A0"));
  doc.rect(0, 66, width, 3, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(19);
  doc.text(title, 36, 33);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(214, 233, 220);
  doc.text(`MyFinanceTracker  ·  ${new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}`, 36, 51);

  let y = 88;
  doc.setTextColor(85, 95, 87);
  doc.setFontSize(9);
  const lines = doc.splitTextToSize(summary, width - 72) as string[];
  doc.text(lines, 36, y);
  y += lines.length * 11 + 6;

  const totals = totalsFor(columns, values);
  const chips = [{ label: "Records", value: values.length.toLocaleString() }, ...columns
    .map((column, index) => ({ column, total: totals[index] }))
    .filter((item) => item.total !== null)
    .slice(0, 3)
    .map(({ column, total }) => ({ label: `${column.header} (total)`, value: formatNumber(total as number, column.kind) }))];
  const gap = 10;
  const chipWidth = (width - 72 - gap * (chips.length - 1)) / chips.length;
  chips.forEach((chip, index) => {
    const x = 36 + index * (chipWidth + gap);
    doc.setFillColor(...rgb(BRAND.faint));
    doc.setDrawColor(...rgb(BRAND.soft));
    doc.roundedRect(x, y, chipWidth, 38, 6, 6, "FD");
    doc.setFillColor(...rgb(BRAND.mid));
    doc.roundedRect(x, y, 4, 38, 2, 2, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(110, 122, 113);
    doc.text(doc.splitTextToSize(chip.label, chipWidth - 16)[0] as string, x + 12, y + 14);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(...rgb(BRAND.ink));
    doc.text(chip.value, x + 12, y + 31);
  });
  y += 38 + 14;

  const dense = columns.length > 9;
  const body = values.map((row) => row.map((cell, index) => {
    const column = columns[index];
    if (typeof cell === "number") return formatNumber(cell, column.kind);
    if (typeof cell === "boolean") return cell ? "Yes" : "No";
    if (column.kind === "date" && typeof cell === "string" && cell) return prettyDate(cell);
    return String(cell);
  }));
  const hasTotals = values.length > 1 && totals.some((total) => total !== null);
  autoTable(doc, {
    startY: y,
    head: [columns.map((column) => column.header)],
    body,
    foot: hasTotals ? [columns.map((column, index) => index === 0 && totals[0] === null ? "Total" : totals[index] === null ? "" : formatNumber(totals[index] as number, column.kind))] : undefined,
    showFoot: "lastPage",
    styles: { fontSize: dense ? 6.5 : 7.5, cellPadding: dense ? 2.5 : 3.5, overflow: "linebreak", textColor: [32, 43, 37], lineColor: [226, 233, 227], lineWidth: 0.3 },
    headStyles: { fillColor: rgb(BRAND.mid), textColor: [255, 255, 255], fontStyle: "bold", halign: "left" },
    footStyles: { fillColor: rgb(BRAND.soft), textColor: rgb(BRAND.ink), fontStyle: "bold" },
    alternateRowStyles: { fillColor: rgb(BRAND.faint) },
    columnStyles: Object.fromEntries(columns.map((column, index) => [index, column.kind === "money" || column.kind === "number" || column.kind === "percent" ? { halign: "right" as const } : {}])),
    margin: { left: 36, right: 36, bottom: 40 },
    didParseCell: (data) => {
      const column = columns[data.column.index];
      if (!column) return;
      if (data.section === "head" && (column.kind === "money" || column.kind === "number" || column.kind === "percent")) data.cell.styles.halign = "right";
      if (data.section === "body") {
        const raw = values[data.row.index]?.[data.column.index];
        const t = tone(raw);
        if (t && typeof raw !== "number") {
          const style = TONE_FILL[t];
          data.cell.styles.fillColor = rgb(style.fill);
          data.cell.styles.textColor = rgb(style.font);
          data.cell.styles.fontStyle = "bold";
          data.cell.styles.halign = "center";
        } else if (typeof raw === "number" && raw < 0) {
          data.cell.styles.textColor = [168, 38, 38];
        }
      }
    },
  });

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(...rgb(BRAND.soft));
    doc.line(36, height - 30, width - 36, height - 30);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(122, 133, 124);
    doc.text("MyFinanceTracker", 36, height - 16);
    doc.text(`Page ${page} of ${pages}`, width - 36, height - 16, { align: "right" });
  }
  doc.save(`${fileBase(label)}.pdf`);
}
