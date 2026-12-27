import type { Currency, Page, TrackerData } from "../types";
import type { FleetCost } from "./fleetCosts";

export interface SpendDetail { label: string; amount: number; date: string }
export interface SpendRow { id: string; title: string; page: Page; month: number; prior: number; count: number; note: string; details: SpendDetail[]; series: number[] }

const monthOf = (date: string) => (date || "").slice(0, 7);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);

function previousMonth(month: string): string {
  const [year, mon] = month.split("-").map(Number);
  const date = new Date(year, mon - 2, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function lastSixMonths(month: string): string[] {
  const keys = [month];
  while (keys.length < 6) keys.unshift(previousMonth(keys[0]));
  return keys;
}

function row(id: string, title: string, page: Page, month: string, entries: SpendDetail[], note = ""): SpendRow {
  const prior = previousMonth(month);
  const current = entries.filter((entry) => monthOf(entry.date) === month && entry.amount > 0);
  return {
    id, title, page, note,
    month: sum(current.map((entry) => entry.amount)),
    prior: sum(entries.filter((entry) => monthOf(entry.date) === prior).map((entry) => entry.amount)),
    count: current.length,
    series: lastSixMonths(month).map((key) => sum(entries.filter((entry) => monthOf(entry.date) === key && entry.amount > 0).map((entry) => entry.amount))),
    details: [...current].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5),
  };
}

/** Money going out this month from the main modules (excluding shopping, which has its own live source). */
export function buildModuleSpend(data: TrackerData, month: string, currency: Currency, vehicleNames: Map<string, string>, fleet: FleetCost[] | null = null): SpendRow[] {
  const rows: SpendRow[] = [];

  const bills: SpendDetail[] = [];
  for (const account of data.subscriptions ?? []) {
    if (account.currency !== currency) continue;
    for (const transaction of account.transactions) {
      const amount = num(transaction.amount);
      if (!transaction.paid || amount <= 0) continue;
      bills.push({ label: `${account.name} · ${transaction.type}`, amount, date: transaction.paymentDate || transaction.transactionDate });
    }
  }
  rows.push(row("bills", "Subscriptions & bills", "Subscriptions & bills", month, bills, "Paid recharges, bills and renewals"));

  const power = (data.electricityReadings ?? []).filter((entry) => entry.paid && num(entry.billAmount) > 0)
    .map((entry) => ({ label: `${entry.meterName}${entry.location ? ` · ${entry.location}` : ""}`, amount: num(entry.billAmount), date: entry.paidDate || entry.readingDate }));
  rows.push(row("electricity", "Electricity", "Electricity", month, power, "Paid electricity bills"));

  if (fleet) {
    const lines = (kind: FleetCost["kind"]) => fleet.filter((cost) => cost.kind === kind).map((cost) => ({ label: cost.label, amount: cost.amount, date: cost.date }));
    rows.push(row("fuel", "Vehicle fuel", "Vehicles", month, lines("Fuel"), "Fuel fill-ups and fuel expenses"));
    rows.push(row("maintenance", "Vehicle maintenance", "Vehicles", month, lines("Maintenance"), "Services, repairs and spares"));
    const other = lines("Other");
    if (other.length) rows.push(row("vehicle-other", "Vehicle other expenses", "Vehicles", month, other, "Tolls, parking, fines and other vehicle expenses"));
  } else {
    const vehicle: SpendDetail[] = [
      ...(data.vehicleMaintenance ?? []).map((entry) => ({ label: `${vehicleNames.get(entry.vehicleId) ?? "Vehicle"} · ${entry.type}${entry.description ? ` · ${entry.description}` : ""}`, amount: num(entry.cost), date: entry.date })),
      ...(data.vehicleJourneys ?? []).map((entry) => ({ label: `${vehicleNames.get(entry.vehicleId) ?? "Vehicle"} · trip${entry.purpose ? ` · ${entry.purpose}` : ""}`, amount: num(entry.cost), date: entry.date })),
    ];
    rows.push(row("vehicles", "Vehicles", "Vehicles", month, vehicle, "Services, repairs and trip costs"));
  }

  const education: SpendDetail[] = [];
  for (const record of data.educationRecords ?? []) {
    if (record.currency !== currency) continue;
    for (const payment of record.payments ?? []) education.push({ label: `${record.studentName} · ${payment.feeType ?? "Fee"} payment`, amount: num(payment.amount), date: payment.date });
    for (const expense of record.educationExpenses ?? []) education.push({ label: `${record.studentName} · ${expense.type}${expense.description ? ` · ${expense.description}` : ""}`, amount: num(expense.amount), date: expense.date });
  }
  rows.push(row("schools", "Schools & Colleges", "Schools & Colleges", month, education, "Fee payments and education expenses"));

  const issues = (data.issueRecords ?? []).map((entry) => ({ label: entry.title, amount: num(entry.actualCost), date: entry.dateReported }));
  rows.push(row("issues", "Issues & maintenance", "Issues & maintenance", month, issues, "Actual cost of repairs and fixes"));

  const assets = (data.assets ?? []).filter((asset) => asset.currency === currency);
  const invested = sum(assets.map((asset) => num(asset.investedValue)));
  const current = sum(assets.map((asset) => num(asset.currentValue)));
  const assetRow = row("assets", "Assets invested", "Asset manager", month,
    assets.filter((asset) => num(asset.investedValue) > 0 && asset.startDate).map((asset) => ({ label: `${asset.name} · ${asset.type}`, amount: num(asset.investedValue), date: asset.startDate })),
    invested > 0 ? `Portfolio ${current.toLocaleString()} vs invested ${invested.toLocaleString()} (${current >= invested ? "+" : "−"}${Math.abs(((current - invested) / invested) * 100).toFixed(1)}%)` : "New investments started this month");
  rows.push(assetRow);

  return rows;
}
