import type { Currency, ImportantDate, ImportantDateCategory, Page, PersonalRecord, TrackerData } from "../types";
import type { FleetCost } from "./fleetCosts";

export type VizChart =
  | { kind: "area"; subtitle: string; points: { label: string; value: number }[]; money?: boolean }
  | { kind: "bars"; subtitle: string; items: { label: string; value: number }[]; money?: boolean }
  | { kind: "donut"; subtitle: string; items: { label: string; value: number }[] };
export interface ModuleViz {
  id: string; title: string; page: Page;
  headline: { value: string; label: string };
  kpis: { label: string; value: string }[];
  chart: VizChart | null;
}

export interface VizContext {
  data: TrackerData; currency: Currency; money: (value: number) => string; documentUploads: string[];
  fleet?: { costs: FleetCost[]; vehicles: number } | null;
  personalDocs?: PersonalRecord[] | null;
  importantDates?: { dates: ImportantDate[]; categories: ImportantDateCategory[] } | null;
}
type Ctx = VizContext;
const isoDay = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const count = (value: number) => value.toLocaleString();

function months(): { key: string; label: string }[] {
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - (5 - index));
    return { key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`, label: date.toLocaleDateString(undefined, { month: "short" }) };
  });
}
function series(entries: { date: string; value: number }[]): { label: string; value: number }[] {
  return months().map(({ key, label }) => ({ label, value: sum(entries.filter((entry) => (entry.date || "").slice(0, 7) === key).map((entry) => entry.value)) }));
}
function tally(values: string[], limit = 5): { label: string; value: number }[] {
  const map = new Map<string, number>();
  values.map((value) => value.trim() || "Other").forEach((value) => map.set(value, (map.get(value) ?? 0) + 1));
  return [...map.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, limit);
}
const thisMonth = () => new Date().toISOString().slice(0, 7);
const last = (points: { value: number }[]) => points[points.length - 1]?.value ?? 0;

export function buildModuleViz(id: string, ctx: Ctx): ModuleViz | null {
  const { data, currency, money } = ctx;
  const now = thisMonth();
  switch (id) {
    case "reminders": {
      const all = data.reminders ?? [];
      const open = all.filter((reminder) => !reminder.completed);
      const todayKey = new Date().toISOString().slice(0, 10);
      const soon = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
      const overdue = open.filter((reminder) => reminder.date < todayKey).length;
      const week = open.filter((reminder) => reminder.date >= todayKey && reminder.date <= soon).length;
      return { id, title: "Notes & reminders", page: "Notes & reminders", headline: { value: String(overdue + week), label: overdue ? `due soon · ${overdue} overdue` : "due in 7 days" },
        kpis: [{ label: "Open", value: String(open.length) }, { label: "Overdue", value: String(overdue) }, { label: "Next 7 days", value: String(week) }, { label: "Done", value: String(all.length - open.length) }],
        chart: open.length ? { kind: "bars", subtitle: "Open reminders by category", items: tally(open.map((reminder) => reminder.category ?? "General"), 6) } : null };
    }
    case "stocks": {
      const stocks = data.stocks ?? [];
      return { id, title: "Stocks", page: "Stocks", headline: { value: count(stocks.length), label: "stocks tracked" },
        kpis: [{ label: "NSE", value: String(stocks.filter((stock) => stock.exchange === "NSE").length) }, { label: "BSE", value: String(stocks.filter((stock) => stock.exchange === "BSE").length) }, { label: "Shares held", value: count(sum(stocks.map((stock) => num(stock.quantity)))) }],
        chart: stocks.some((stock) => num(stock.quantity) > 0) ? { kind: "bars", subtitle: "Top holdings by shares", items: [...stocks].sort((a, b) => num(b.quantity) - num(a.quantity)).slice(0, 6).map((stock) => ({ label: stock.symbol, value: num(stock.quantity) })) } : null };
    }
    case "assets": {
      const assets = (data.assets ?? []).filter((asset) => asset.currency === currency);
      const invested = sum(assets.map((asset) => num(asset.investedValue)));
      const current = sum(assets.map((asset) => num(asset.currentValue)));
      const byType = new Map<string, number>();
      assets.forEach((asset) => byType.set(asset.type, (byType.get(asset.type) ?? 0) + num(asset.currentValue)));
      return { id, title: "Asset manager", page: "Asset manager", headline: { value: money(current), label: "current value" },
        kpis: [{ label: "Invested", value: money(invested) }, { label: "Gain", value: invested > 0 ? `${current >= invested ? "+" : "−"}${Math.abs(((current - invested) / invested) * 100).toFixed(1)}%` : "—" }, { label: "Assets", value: String(assets.length) }],
        chart: byType.size ? { kind: "donut", subtitle: "Current value by type", items: [...byType.entries()].map(([label, value]) => ({ label, value })).filter((item) => item.value > 0).sort((a, b) => b.value - a.value).slice(0, 6) } : null };
    }
    case "learning": {
      const records = data.learningRecords ?? [];
      return { id, title: "Learning", page: "Learning", headline: { value: String(records.length), label: "topics" },
        kpis: [{ label: "Topics", value: String(new Set(records.map((record) => record.topic).filter(Boolean)).size) }, { label: "Providers", value: String(new Set(records.map((record) => record.provider).filter(Boolean)).size) }],
        chart: records.length ? { kind: "donut", subtitle: "By status", items: tally(records.map((record) => record.status)) } : null };
    }
    case "training": {
      const sessions = data.trainingSessions ?? [];
      const points = series(sessions.map((session) => ({ date: session.date, value: 1 })));
      return { id, title: "Training & classes", page: "Training & classes", headline: { value: String(last(points)), label: "sessions this month" },
        kpis: [{ label: "All sessions", value: String(sessions.length) }, { label: "Courses", value: String(new Set(sessions.map((session) => session.courseName)).size) }],
        chart: { kind: "area", subtitle: "Sessions per month", points } };
    }
    case "devotional": {
      const dates = [...(data.devotionalEntries ?? []).map((entry) => entry.date), ...(data.dailyBibleReadings ?? []).map((entry) => entry.date), ...(data.dailyPrayerLogs ?? []).map((entry) => entry.date), ...(data.devotionalSongs ?? []).map((entry) => entry.date)];
      const points = series(dates.map((date) => ({ date, value: 1 })));
      return { id, title: "Devotional", page: "Devotional", headline: { value: String(last(points)), label: "entries this month" },
        kpis: [{ label: "Bible readings", value: String((data.dailyBibleReadings ?? []).length) }, { label: "Prayers", value: String((data.dailyPrayerLogs ?? []).length) }, { label: "Ongoing requests", value: String((data.prayerRequests ?? []).filter((request) => request.status === "Ongoing").length) }],
        chart: { kind: "area", subtitle: "Entries, readings, prayers and songs per month", points } };
    }
    case "cooking": {
      const logs = data.cookingLogs ?? [];
      const points = series(logs.map((log) => ({ date: log.date, value: 1 })));
      const rated = logs.filter((log) => num(log.rating) > 0);
      return { id, title: "Cooking", page: "Cooking", headline: { value: String(last(points)), label: "cooked this month" },
        kpis: [{ label: "Logs", value: String(logs.length) }, { label: "Recipes", value: String((data.cookingRecipes ?? []).length) }, { label: "Avg rating", value: rated.length ? (sum(rated.map((log) => num(log.rating))) / rated.length).toFixed(1) : "—" }],
        chart: { kind: "area", subtitle: "Cooking logs per month", points } };
    }
    case "issues": {
      const issues = data.issueRecords ?? [];
      const open = issues.filter((issue) => issue.status !== "Resolved" && issue.status !== "Closed");
      return { id, title: "Issues & maintenance", page: "Issues & maintenance", headline: { value: String(open.length), label: "open issues" },
        kpis: [{ label: "Total", value: String(issues.length) }, { label: "Estimated", value: money(sum(open.map((issue) => num(issue.estimatedCost)))) }, { label: "Spent", value: money(sum(issues.map((issue) => num(issue.actualCost)))) }],
        chart: issues.length ? { kind: "donut", subtitle: "By status", items: tally(issues.map((issue) => issue.status)) } : null };
    }
    case "career": {
      const q = (data.professionalQualifications ?? []).length, w = (data.workExperiences ?? []).length, s = (data.professionalSkills ?? []).length, e = (data.personalEducation ?? []).length;
      return { id, title: "Education & careers", page: "Education & careers", headline: { value: String(s), label: "skills" },
        kpis: [{ label: "Qualifications", value: String(q) }, { label: "Roles", value: String(w) }, { label: "Education", value: String(e) }],
        chart: q + w + s + e ? { kind: "bars", subtitle: "Records by type", items: [{ label: "Skills", value: s }, { label: "Roles", value: w }, { label: "Quals", value: q }, { label: "Education", value: e }] } : null };
    }
    case "family": {
      const members = data.familyMembers ?? [];
      return { id, title: "Family", page: "Family", headline: { value: String(members.length), label: "members" },
        kpis: [{ label: "Relations", value: String((data.familyRelationships ?? []).length) }],
        chart: members.length ? { kind: "bars", subtitle: "Members by relationship", items: tally(members.map((member) => member.relationship === "Other" ? member.relationshipDetail || "Other" : member.relationship), 6) } : null };
    }
    case "schools": {
      const records = (data.educationRecords ?? []).filter((record) => record.currency === currency);
      const flows = records.flatMap((record) => [...(record.payments ?? []).map((payment) => ({ date: payment.date, value: num(payment.amount) })), ...(record.educationExpenses ?? []).map((expense) => ({ date: expense.date, value: num(expense.amount) }))]);
      const points = series(flows);
      const annual = sum(records.map((record) => num(record.annualFee))), paid = sum(records.map((record) => num(record.paidFee)));
      return { id, title: "Schools & Colleges", page: "Schools & Colleges", headline: { value: money(last(points)), label: "paid this month" },
        kpis: [{ label: "Students", value: String(new Set(records.map((record) => record.studentName)).size) }, { label: "Annual fees", value: money(annual) }, { label: "Fees paid", value: money(paid) }],
        chart: { kind: "area", subtitle: "Fee payments and expenses per month", points, money: true } };
    }
    case "vehicles": {
      if (ctx.fleet) {
        const { costs, vehicles } = ctx.fleet;
        const points = series(costs.map((cost) => ({ date: cost.date, value: cost.amount })));
        const monthOf = (kind: string) => sum(costs.filter((cost) => cost.kind === kind && cost.date.slice(0, 7) === now).map((cost) => cost.amount));
        return { id, title: "Vehicles", page: "Vehicles", headline: { value: money(last(points)), label: "spent this month" },
          kpis: [{ label: "Vehicles", value: String(vehicles) }, { label: "Fuel", value: money(monthOf("Fuel")) }, { label: "Maintenance", value: money(monthOf("Maintenance")) }, { label: "Other", value: money(monthOf("Other")) }],
          chart: { kind: "area", subtitle: "Fuel, maintenance and other vehicle spending per month", points, money: true } };
      }
      const maintenance = (data.vehicleMaintenance ?? []).map((entry) => ({ date: entry.date, value: num(entry.cost) }));
      const trips = (data.vehicleJourneys ?? []).map((entry) => ({ date: entry.date, value: num(entry.cost) }));
      const points = series([...maintenance, ...trips]);
      return { id, title: "Vehicles", page: "Vehicles", headline: { value: money(last(points)), label: "spent this month" },
        kpis: [{ label: "Vehicles", value: String((data.vehicles ?? []).length) }, { label: "Maintenance", value: money(sum(maintenance.filter((entry) => entry.date.slice(0, 7) === now).map((entry) => entry.value))) }, { label: "Trips", value: money(sum(trips.filter((entry) => entry.date.slice(0, 7) === now).map((entry) => entry.value))) }],
        chart: { kind: "area", subtitle: "Maintenance and trip cost per month · open Vehicles to load fuel", points, money: true } };
    }
    case "electricity": {
      const readings = data.electricityReadings ?? [];
      const points = series(readings.map((reading) => ({ date: reading.readingDate, value: num(reading.billAmount) })));
      const unpaid = readings.filter((reading) => !reading.paid && num(reading.billAmount) > 0);
      return { id, title: "Electricity", page: "Electricity", headline: { value: money(last(points)), label: "billed this month" },
        kpis: [{ label: "Unpaid bills", value: String(unpaid.length) }, { label: "Unpaid amount", value: money(sum(unpaid.map((reading) => num(reading.billAmount)))) }, { label: "Readings", value: String(readings.length) }],
        chart: { kind: "area", subtitle: "Electricity bills per month", points, money: true } };
    }
    case "mindfulness": {
      const logs = data.mindfulnessLogs ?? [];
      const points = series(logs.map((log) => ({ date: log.date, value: 1 })));
      return { id, title: "Mind & habits", page: "Mind & habits", headline: { value: String(last(points)), label: "reflections this month" },
        kpis: [{ label: "Habits", value: String((data.mindfulHabits ?? []).length) }, { label: "Reflections", value: String(logs.length) }, { label: "Avg intensity", value: logs.length ? (sum(logs.map((log) => num(log.intensity))) / logs.length).toFixed(1) : "—" }],
        chart: { kind: "area", subtitle: "Reflections per month", points } };
    }
    case "prompts": {
      const prompts = data.promptRecords ?? [];
      return { id, title: "AI Prompts", page: "AI Prompts", headline: { value: String(prompts.length), label: "saved prompts" },
        kpis: [{ label: "Tools", value: String(new Set(prompts.map((prompt) => prompt.tool).filter(Boolean)).size) }, { label: "Categories", value: String(new Set(prompts.map((prompt) => prompt.category).filter(Boolean)).size) }],
        chart: prompts.length ? { kind: "bars", subtitle: "Prompts by category", items: tally(prompts.map((prompt) => prompt.category), 6) } : null };
    }
    case "subscriptions": {
      const accounts = (data.subscriptions ?? []).filter((account) => account.currency === currency);
      const paid = accounts.flatMap((account) => account.transactions.filter((transaction) => transaction.paid).map((transaction) => ({ date: transaction.paymentDate || transaction.transactionDate, value: num(transaction.amount) })));
      const points = series(paid);
      const cutoff = isoDay(30), today = isoDay(0);
      const due = accounts.flatMap((account) => account.transactions.filter((transaction) => !transaction.paid && transaction.dueDate && transaction.dueDate <= cutoff));
      const overdue = due.filter((transaction) => transaction.dueDate < today);
      return { id, title: "Subscriptions & bills", page: "Subscriptions & bills", headline: { value: String(due.length), label: overdue.length ? `bills due · ${overdue.length} overdue` : "bills due in 30 days" },
        kpis: [{ label: "Amount due", value: money(sum(due.map((transaction) => num(transaction.amount)))) }, { label: "Paid this month", value: money(last(points)) }, { label: "Services", value: String(accounts.length) }],
        chart: { kind: "area", subtitle: "Paid bills and recharges per month", points, money: true } };
    }
    case "importantDates": {
      const all = ctx.importantDates?.dates ?? [];
      const names = new Map((ctx.importantDates?.categories ?? []).map((category) => [category.id, category.name]));
      const today = isoDay(0), week = isoDay(7), month = isoDay(30);
      const upcoming = all.filter((entry) => entry.date >= today);
      return { id, title: "Important dates", page: "Important dates", headline: { value: String(upcoming.filter((entry) => entry.date <= week).length), label: "in the next 7 days" },
        kpis: [{ label: "Today", value: String(all.filter((entry) => entry.date === today).length) }, { label: "Next 30 days", value: String(upcoming.filter((entry) => entry.date <= month).length) }, { label: "Upcoming", value: String(upcoming.length) }, { label: "All dates", value: String(all.length) }],
        chart: upcoming.length ? { kind: "bars", subtitle: "Upcoming dates by category", items: tally(upcoming.map((entry) => names.get(entry.categoryId) ?? "Other"), 6) } : null };
    }
    case "personalDocuments": {
      const records = (ctx.personalDocs ?? []).filter((record) => record.isArchived !== true);
      const today = isoDay(0);
      const overdue = records.filter((record) => record.dueDate && record.dueDate < today);
      const soon = records.filter((record) => record.dueDate && record.dueDate >= today && record.dueDate <= isoDay(Math.max(30, 0)));
      const later = records.filter((record) => record.dueDate && record.dueDate > isoDay(30));
      const none = records.filter((record) => !record.dueDate);
      return { id, title: "Personal documents", page: "Personal documents", headline: { value: String(overdue.length + soon.length), label: overdue.length ? `need attention · ${overdue.length} past due` : "due in 30 days" },
        kpis: [{ label: "Records", value: String(records.length) }, { label: "Past due", value: String(overdue.length) }, { label: "Due in 30 days", value: String(soon.length) }],
        chart: records.length ? { kind: "donut", subtitle: "Document dates", items: [{ label: "Past due", value: overdue.length }, { label: "Due in 30 days", value: soon.length }, { label: "Later", value: later.length }, { label: "No due date", value: none.length }].filter((item) => item.value > 0) } : null };
    }
    case "documents": {
      const points = series(ctx.documentUploads.map((date) => ({ date, value: 1 })));
      return { id, title: "Documents", page: "Documents", headline: { value: String(ctx.documentUploads.length), label: "documents" },
        kpis: [{ label: "This month", value: String(points.length ? last(points) : 0) }], chart: ctx.documentUploads.length ? { kind: "area", subtitle: "Uploads per month", points } : null };
    }
    default: void now; return null;
  }
}
