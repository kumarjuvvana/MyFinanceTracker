import type { VehicleProfileData, VehicleProfileRow } from "./databaseApi";
import { configureCodeLabels, fleetCategoryLabel, vehicleDisplayName } from "./vehicleProfilePresentation";

export type FleetCostKind = "Fuel" | "Maintenance" | "Other";
export interface FleetCost { kind: FleetCostKind; date: string; amount: number; vehicle: string; label: string }

const FUEL = /fuel|petrol|diesel|cng|lpg|gas\b|charging|ev charge/i;
const MAINTENANCE = /service|repair|maint|tyre|tire|battery|oil|wash|brake|spare|puncture|alignment|insurance claim/i;
const num = (value: unknown) => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
const day = (value: unknown) => String(value ?? "").slice(0, 10);

/**
 * Cost lines from the assigned RiderTracker profile, kept apart by what they are:
 * fuel fill-ups (and fuel-type expenses) are Fuel; services (and repair-type expenses) are Maintenance.
 */
export function fleetCosts(data: VehicleProfileData | null): { costs: FleetCost[]; vehicles: number } | null {
  if (!data) return null;
  configureCodeLabels(data);
  const rows = (name: string): VehicleProfileRow[] => data.tables.find((table) => table.name === name)?.rows ?? [];
  const vehicles = rows("vehicles");
  const names = new Map(vehicles.map((vehicle) => [String(vehicle.id), vehicleDisplayName(vehicle)]));
  const nameOf = (row: VehicleProfileRow) => names.get(String(row.vehicle_id)) ?? "Unassigned";
  const costs: FleetCost[] = [];
  for (const row of rows("fuel_consumptions")) {
    const amount = num(row.total_cost);
    if (amount > 0) costs.push({ kind: "Fuel", date: day(row.fill_date ?? row.date), amount, vehicle: nameOf(row), label: `${nameOf(row)} · fuel${num(row.fuel_quantity) ? ` · ${num(row.fuel_quantity)} L` : ""}` });
  }
  for (const row of rows("services")) {
    const amount = num(row.cost);
    const type = String(row.service_type ?? row.description ?? "Service");
    if (amount > 0) costs.push({ kind: "Maintenance", date: day(row.service_date ?? row.date), amount, vehicle: nameOf(row), label: `${nameOf(row)} · ${type}` });
  }
  for (const row of rows("expenses")) {
    const amount = num(row.amount);
    if (amount <= 0) continue;
    const category = fleetCategoryLabel("expenses", "expense_type", row.expense_type) ?? String(row.expense_type ?? "") ;
    const text = `${category} ${String(row.description ?? row.notes ?? "")}`;
    const kind: FleetCostKind = FUEL.test(text) ? "Fuel" : MAINTENANCE.test(text) ? "Maintenance" : "Other";
    costs.push({ kind, date: day(row.date), amount, vehicle: nameOf(row), label: `${nameOf(row)} · ${category || String(row.description ?? row.notes ?? "").trim() || "Expense"}` });
  }
  return { costs, vehicles: vehicles.length };
}
