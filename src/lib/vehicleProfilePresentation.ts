import type { VehicleProfileRow } from "./databaseApi";

const VEHICLE_NAME_FIELDS = ["name", "vehicle_name", "title"];
const VEHICLE_REGISTRATION_FIELDS = ["registration_number", "registration_no", "registration", "reg_number", "plate_number"];

export function vehicleDisplayName(vehicle: VehicleProfileRow): string {
  for (const field of VEHICLE_NAME_FIELDS) {
    const value = vehicle[field];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  const manufacturer = ["manufacturer", "make", "brand"].map((field) => vehicle[field])
    .find((value) => typeof value === "string" && value.trim());
  const model = ["model", "model_name", "vehicle_model"].map((field) => vehicle[field])
    .find((value) => typeof value === "string" && value.trim());
  if (manufacturer && model) return `${String(manufacturer).trim()} ${String(model).trim()}`;
  if (manufacturer) return String(manufacturer).trim();
  for (const field of VEHICLE_REGISTRATION_FIELDS) {
    const value = vehicle[field];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "Unnamed vehicle";
}

export function vehicleNameForId(vehicles: VehicleProfileRow[], id: unknown): string {
  if (id === null || id === undefined || id === "") return "—";
  const vehicle = vehicles.find((entry) => String(entry.id) === String(id));
  return vehicle ? vehicleDisplayName(vehicle) : "Vehicle not linked";
}

export function vehicleTypeLabel(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  const label = String(value).trim();
  if (/^\d+$/.test(label)) {
    for (const key of VEHICLE_TYPE_KEYS) {
      const text = codeContext.lookups[key]?.[label];
      if (text && !/^\d+$/.test(text)) return vehicleTypeLabel(text);
    }
    return "—";
  }
  const normalized = label.toLocaleLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
  if (/^(car|automobile|sedan|hatchback|suv)$/.test(normalized) || /four wheeler|4 wheeler/.test(normalized)) return "Car";
  if (/^(bike|motorbike|motorcycle|scooter)$/.test(normalized) || /two wheeler|2 wheeler/.test(normalized)) return "Bike";
  return label;
}

export function isUserIdColumn(column: { name: string }): boolean {
  return column.name.toLocaleLowerCase() === "user_id";
}

export function monthTargetLabel(value: unknown): string | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const month = Number(value);
  if (!Number.isInteger(month) || month < 1 || month > 12) return undefined;
  return new Intl.DateTimeFormat(undefined, { month: "long" }).format(new Date(2020, month - 1, 1));
}

export type CodeLookups = Record<string, Record<string, string>>;

interface CodeLabelData {
  lookups?: CodeLookups;
  tables: { name: string; columns: { name: string; dataType: string }[]; primaryKey?: string[]; rows: Record<string, unknown>[] }[];
}

const CODE_COLUMN_PATTERN = /(^|_)(type|category|kind|status|mode|method|class|state|priority|unit)(_id|_code)?$/;
const INTEGER_TYPES = new Set(["smallint", "integer", "bigint"]);
const BUILT_IN_CODE_LABELS: Record<string, Record<string, string>> = {
  "fuel_consumptions.fuel_type": { "1": "Petrol", "2": "Diesel" },
};
const VEHICLE_TYPE_KEYS = ["vehicle_type", "type", "category", "vehicle_category"].map((name) => `vehicles.${name}`);

let codeContext = { lookups: {} as CodeLookups, coded: new Set<string>(), hidden: new Set<string>() };
let configuredFor: unknown;

function codeKey(table: string, column: string): string {
  return `${table}.${column}`.toLocaleLowerCase();
}

/** Learns which numeric code columns have linked text. Safe to call on every render. */
export function configureCodeLabels(data: CodeLabelData | null | undefined): void {
  if (configuredFor === data) return;
  configuredFor = data;
  const next = { lookups: {} as CodeLookups, coded: new Set<string>(), hidden: new Set<string>() };
  for (const [key, map] of Object.entries(data?.lookups ?? {})) {
    if (map && Object.keys(map).length) next.lookups[key.toLocaleLowerCase()] = map;
  }
  for (const table of data?.tables ?? []) {
    for (const column of table.columns) {
      if (!CODE_COLUMN_PATTERN.test(column.name.toLocaleLowerCase()) || table.primaryKey?.includes(column.name)) continue;
      const values = table.rows.map((row) => row[column.name]).filter((value) => value !== null && value !== undefined && value !== "");
      const integerColumn = INTEGER_TYPES.has(column.dataType);
      const numericText = !integerColumn && (column.dataType === "text" || column.dataType.startsWith("character")) &&
        values.length > 0 && values.every((value) => /^\d+$/.test(String(value).trim()));
      if (!integerColumn && !numericText) continue;
      const key = codeKey(table.name, column.name);
      next.coded.add(key);
      if (!next.lookups[key] && !BUILT_IN_CODE_LABELS[key]) next.hidden.add(key);
    }
  }
  codeContext = next;
}

/** True for a numeric code column that has no linked text anywhere, so it should not be shown. */
export function isCodedColumnHidden(tableName: string | undefined, columnName: string): boolean {
  return Boolean(tableName) && codeContext.hidden.has(codeKey(tableName as string, columnName));
}

export function hasHiddenCodedColumns(tableName: string): boolean {
  const prefix = `${tableName.toLocaleLowerCase()}.`;
  return [...codeContext.hidden].some((key) => key.startsWith(prefix));
}

export function codeOptions(tableName: string, columnName: string): { value: string; label: string }[] {
  const key = codeKey(tableName, columnName);
  const map = codeContext.lookups[key] ?? BUILT_IN_CODE_LABELS[key] ?? {};
  return Object.entries(map).map(([value, label]) => ({ value, label }))
    .sort((left, right) => Number(left.value) - Number(right.value) || left.label.localeCompare(right.label));
}

/** Linked text for a numeric code column; undefined when the column is not a code column. */
export function fleetCategoryLabel(tableName: string, columnName: string, value: unknown): string | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const key = codeKey(tableName, columnName);
  if (!codeContext.coded.has(key)) return undefined;
  const code = String(value).trim();
  return codeContext.lookups[key]?.[code] ?? BUILT_IN_CODE_LABELS[key]?.[code] ?? "—";
}
