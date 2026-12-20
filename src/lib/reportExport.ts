// Styled Excel and PDF exports for report tables. Libraries load on demand to keep the main bundle small.

type Cell = string | number | boolean | null | undefined | object;

export function humanizeColumn(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^./, (c) => c.toUpperCase());
}

function matrix(rows: readonly object[]) {
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const values = rows.map((row) => keys.map((key) => {
    const value = Reflect.get(row, key) as Cell;
    if (value === null || value === undefined) return "";
    if (typeof value === "object") return JSON.stringify(value);
    return value;
  }));
  return { keys, headers: keys.map(humanizeColumn), values };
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

export async function downloadReportXlsx(label: string, rows: readonly object[], summary: string): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const { headers, values } = matrix(rows);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "MyFinanceTracker";
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("Report", { views: [{ state: "frozen", ySplit: 4 }] });
  const lastCol = Math.max(headers.length, 1);

  sheet.mergeCells(1, 1, 1, lastCol);
  const title = sheet.getCell(1, 1);
  title.value = reportTitle(label);
  title.font = { name: "Calibri", size: 16, bold: true, color: { argb: "FFFFFFFF" } };
  title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2F6B4A" } };
  title.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  sheet.getRow(1).height = 28;

  sheet.mergeCells(2, 1, 2, lastCol);
  const note = sheet.getCell(2, 1);
  note.value = summary;
  note.font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF555F57" } };
  note.alignment = { wrapText: true, vertical: "top", indent: 1 };
  sheet.getRow(2).height = 32;

  sheet.mergeCells(3, 1, 3, lastCol);
  sheet.getCell(3, 1).value = `Generated ${new Date().toLocaleString()} · ${values.length} rows`;
  sheet.getCell(3, 1).font = { name: "Calibri", size: 9, color: { argb: "FF7A857C" } };
  sheet.getCell(3, 1).alignment = { indent: 1 };

  const head = sheet.getRow(4);
  headers.forEach((text, index) => {
    const cell = head.getCell(index + 1);
    cell.value = text;
    cell.font = { name: "Calibri", bold: true, color: { argb: "FF1F3A2B" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDDEBE0" } };
    cell.border = { bottom: { style: "medium", color: { argb: "FF2F6B4A" } } };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
  head.height = 22;

  values.forEach((rowValues, rowIndex) => {
    const row = sheet.getRow(5 + rowIndex);
    rowValues.forEach((value, colIndex) => {
      const cell = row.getCell(colIndex + 1);
      cell.value = value as import("exceljs").CellValue;
      cell.font = { name: "Calibri", size: 10 };
      cell.border = { bottom: { style: "hair", color: { argb: "FFC9D2CA" } } };
      if (typeof value === "number") {
        cell.numFmt = Number.isInteger(value) ? "#,##0" : "#,##0.00";
        cell.alignment = { horizontal: "right" };
      }
      if (rowIndex % 2 === 1) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF6F9F6" } };
    });
  });

  headers.forEach((text, index) => {
    const longest = values.reduce((max, row) => Math.max(max, String(row[index] ?? "").length), text.length);
    sheet.getColumn(index + 1).width = Math.min(48, Math.max(11, longest + 3));
  });
  if (values.length) sheet.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + values.length, column: lastCol } };

  const buffer = await workbook.xlsx.writeBuffer();
  save(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${fileBase(label)}.xlsx`);
}

export async function downloadReportPdf(label: string, rows: readonly object[], summary: string): Promise<void> {
  const [{ jsPDF }, autoTableModule] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const autoTable = autoTableModule.default;
  const { headers, values } = matrix(rows);
  const landscape = headers.length > 5;
  const doc = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "pt", format: "a4" });
  const width = doc.internal.pageSize.getWidth();

  doc.setFillColor(47, 107, 74);
  doc.rect(0, 0, width, 54, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(reportTitle(label), 36, 34);

  doc.setTextColor(85, 95, 87);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  const lines = doc.splitTextToSize(summary, width - 72) as string[];
  doc.text(lines, 36, 72);
  const startY = 72 + lines.length * 11 + 6;
  doc.setTextColor(122, 133, 124);
  doc.text(`Generated ${new Date().toLocaleString()} · ${values.length} rows`, 36, startY);

  autoTable(doc, {
    startY: startY + 10,
    head: [headers],
    body: values.map((row) => row.map((cell) => typeof cell === "number" ? cell.toLocaleString(undefined, { maximumFractionDigits: 2 }) : String(cell))),
    styles: { fontSize: 7.5, cellPadding: 3, overflow: "linebreak", textColor: [32, 43, 37] },
    headStyles: { fillColor: [221, 235, 224], textColor: [31, 58, 43], fontStyle: "bold" },
    alternateRowStyles: { fillColor: [246, 249, 246] },
    margin: { left: 36, right: 36, bottom: 36 },
    didDrawPage: () => {
      const page = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(122, 133, 124);
      doc.text(`MyFinanceTracker · page ${page}`, 36, doc.internal.pageSize.getHeight() - 16);
    },
  });
  doc.save(`${fileBase(label)}.pdf`);
}
