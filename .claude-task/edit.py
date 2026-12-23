def edit(path, pairs):
    s = open(path, encoding='utf-8').read()
    for old, new in pairs:
        assert s.count(old) == 1, (path, s.count(old), old[:100])
        s = s.replace(old, new)
    open(path, 'w', encoding='utf-8').write(s)

# ---------------- server: load linked lookup tables ----------------
SERVER_FN = '''const CODE_COLUMN_PATTERN = /(^|_)(type|category|kind|status|mode|method|class|state|priority|unit)(_id|_code)?$/;
const CODE_COLUMN_TYPES = new Set(["smallint", "integer", "bigint", "text", "character varying", "character"]);
const LOOKUP_LABEL_COLUMNS = ["name", "title", "label", "display_name", "type_name", "description", "text", "value"];
const LOOKUP_KEY_COLUMNS = ["id", "code", "key"];
const MAX_LOOKUP_TABLES = 40;
const MAX_LOOKUP_ROWS = 500;

async function readLookupTable(client: pg.PoolClient | pg.Client, table: string, keyColumn?: string): Promise<Record<string, string> | null> {
  await client.query("savepoint vehicle_lookup");
  try {
    const columns = await client.query(
      "select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position",
      [table],
    );
    const list = columns.rows as { column_name: string; data_type: string }[];
    const names = new Set(list.map((column) => column.column_name));
    const isText = (type: string) => type === "text" || type.startsWith("character");
    const key = keyColumn && names.has(keyColumn) ? keyColumn : LOOKUP_KEY_COLUMNS.find((name) => names.has(name));
    const label = LOOKUP_LABEL_COLUMNS.find((name) => name !== key && list.some((column) => column.column_name === name && isText(column.data_type)))
      ?? list.find((column) => isText(column.data_type) && column.column_name !== key)?.column_name;
    if (!key || !label) {
      await client.query("release savepoint vehicle_lookup");
      return null;
    }
    const result = await client.query(
      `select ${quoteIdentifier(key)} as code, ${quoteIdentifier(label)} as label from public.${quoteIdentifier(table)} limit ${MAX_LOOKUP_ROWS}`,
    );
    await client.query("release savepoint vehicle_lookup");
    const map: Record<string, string> = {};
    for (const row of result.rows as { code: unknown; label: unknown }[]) {
      if (row.code !== null && row.code !== undefined && typeof row.label === "string" && row.label.trim()) map[String(row.code).trim()] = row.label.trim();
    }
    return map;
  } catch {
    console.error("Vehicles lookup table read skipped.");
    try {
      await client.query("rollback to savepoint vehicle_lookup");
    } catch {
      console.error("Vehicles lookup savepoint rollback failed.");
    }
    return null;
  }
}

async function loadVehicleProfileLookups(
  client: pg.PoolClient | pg.Client,
  tables: { name: string; columns: { name: string; dataType: string }[] }[],
): Promise<Record<string, Record<string, string>>> {
  const mainTables = new Set<string>(VEHICLE_PROFILE_TABLES);
  const candidates = tables.flatMap((table) => table.columns
    .filter((column) => CODE_COLUMN_PATTERN.test(column.name.toLowerCase()) && CODE_COLUMN_TYPES.has(column.dataType))
    .map((column) => ({ table: table.name, column: column.name, key: `${table.name}.${column.name}`.toLowerCase() })));
  if (!candidates.length) return {};
  const foreignKeys = await client.query(
    `select src.relname as table_name, att.attname as column_name, ref.relname as ref_table, refatt.attname as ref_column
     from pg_catalog.pg_constraint con
     join pg_catalog.pg_class src on src.oid = con.conrelid
     join pg_catalog.pg_namespace srcns on srcns.oid = src.relnamespace
     join pg_catalog.pg_class ref on ref.oid = con.confrelid
     join pg_catalog.pg_namespace refns on refns.oid = ref.relnamespace
     join pg_catalog.pg_attribute att on att.attrelid = con.conrelid and att.attnum = con.conkey[1]
     join pg_catalog.pg_attribute refatt on refatt.attrelid = con.confrelid and refatt.attnum = con.confkey[1]
     where con.contype = 'f' and cardinality(con.conkey) = 1
       and srcns.nspname = 'public' and refns.nspname = 'public' and src.relname = any($1::text[])`,
    [tables.map((table) => table.name)],
  );
  const foreignTargets = new Map<string, { table: string; column: string }>();
  for (const row of foreignKeys.rows as { table_name: string; column_name: string; ref_table: string; ref_column: string }[]) {
    foreignTargets.set(`${row.table_name}.${row.column_name}`.toLowerCase(), { table: row.ref_table, column: row.ref_column });
  }
  const guessesByKey = new Map<string, string[]>();
  const allGuesses = new Set<string>();
  for (const candidate of candidates) {
    if (foreignTargets.has(candidate.key)) continue;
    const base = candidate.column.toLowerCase().replace(/(_id|_code)$/, "");
    const owner = candidate.table.replace(/s$/, "");
    const guesses = [`${base}s`, `${base}es`, `${base}_master`, `${base}_lookup`, base, `${owner}_${base}s`, `${owner}_${base}`]
      .filter((name) => !mainTables.has(name));
    guessesByKey.set(candidate.key, guesses);
    guesses.forEach((name) => allGuesses.add(name));
  }
  const existing = new Set<string>();
  if (allGuesses.size) {
    const found = await client.query(
      "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' and table_name = any($1::text[])",
      [[...allGuesses]],
    );
    for (const row of found.rows as { table_name: string }[]) existing.add(row.table_name);
  }
  const plans: { key: string; table: string; keyColumn?: string }[] = [];
  for (const candidate of candidates) {
    const target = foreignTargets.get(candidate.key);
    if (target) {
      if (!mainTables.has(target.table)) plans.push({ key: candidate.key, table: target.table, keyColumn: target.column });
      continue;
    }
    const table = guessesByKey.get(candidate.key)?.find((name) => existing.has(name));
    if (table) plans.push({ key: candidate.key, table });
  }
  const lookups: Record<string, Record<string, string>> = {};
  const cache = new Map<string, Record<string, string> | null>();
  for (const plan of plans.slice(0, MAX_LOOKUP_TABLES)) {
    const cacheKey = `${plan.table}|${plan.keyColumn ?? ""}`;
    if (!cache.has(cacheKey)) cache.set(cacheKey, await readLookupTable(client, plan.table, plan.keyColumn));
    const map = cache.get(cacheKey);
    if (map && Object.keys(map).length) lookups[plan.key] = map;
  }
  return lookups;
}

'''
edit('api/database.ts', [
 ('async function readSavedProfileVehicleModule(body: Record<string, unknown>, response: ApiResponse) {',
  SERVER_FN + 'async function readSavedProfileVehicleModule(body: Record<string, unknown>, response: ApiResponse) {'),
 ('    await profileClient.query("commit");\n    transactionOpen = false;\n    respond(response, 200, { profileId: body.profileId, tables });',
  '    let lookups: Record<string, Record<string, string>> = {};\n    try {\n      lookups = await loadVehicleProfileLookups(profileClient, tables);\n    } catch {\n      console.error("Vehicles linked-label lookup skipped.");\n      await profileClient.query("rollback");\n      await profileClient.query("begin read only");\n    }\n    await profileClient.query("commit");\n    transactionOpen = false;\n    respond(response, 200, { profileId: body.profileId, tables, lookups });'),
])

# ---------------- client types ----------------
edit('src/lib/databaseApi.ts', [
 ('export interface VehicleProfileData {\n  profileId: string;\n  tables: VehicleProfileTable[];\n}',
  'export interface VehicleProfileData {\n  profileId: string;\n  tables: VehicleProfileTable[];\n  /** Linked text for numeric code columns, keyed "table.column" then by code. */\n  lookups?: Record<string, Record<string, string>>;\n}'),
])

# ---------------- shared label/visibility context ----------------
p = 'src/lib/vehicleProfilePresentation.ts'
s = open(p, encoding='utf-8').read()
a = s.index('export function vehicleTypeLabel(value: unknown): string {')
b = s.index('export function isUserIdColumn')
new_type = '''export function vehicleTypeLabel(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  const label = String(value).trim();
  if (/^\\d+$/.test(label)) {
    for (const key of VEHICLE_TYPE_KEYS) {
      const text = codeContext.lookups[key]?.[label];
      if (text && !/^\\d+$/.test(text)) return vehicleTypeLabel(text);
    }
    return "—";
  }
  const normalized = label.toLocaleLowerCase().replace(/[_-]+/g, " ").replace(/\\s+/g, " ");
  if (/^(car|automobile|sedan|hatchback|suv)$/.test(normalized) || /four wheeler|4 wheeler/.test(normalized)) return "Car";
  if (/^(bike|motorbike|motorcycle|scooter)$/.test(normalized) || /two wheeler|2 wheeler/.test(normalized)) return "Bike";
  return label;
}

'''
s = s[:a] + new_type + s[b:]
c = s.index('export function fleetCategoryLabel(')
store = '''export type CodeLookups = Record<string, Record<string, string>>;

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
        values.length > 0 && values.every((value) => /^\\d+$/.test(String(value).trim()));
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
'''
s = s[:c] + store
open(p, 'w', encoding='utf-8').write(s)

IMPORT_OLD = 'import { fleetCategoryLabel, isUserIdColumn, monthTargetLabel, vehicleDisplayName, vehicleNameForId, vehicleTypeLabel } from "../lib/vehicleProfilePresentation";'

# ---------------- main Vehicles page ----------------
edit('src/components/VehiclesProfilePage.tsx', [
 (IMPORT_OLD, 'import { codeOptions, configureCodeLabels, fleetCategoryLabel, hasHiddenCodedColumns, isCodedColumnHidden, isUserIdColumn, monthTargetLabel, vehicleDisplayName, vehicleNameForId, vehicleTypeLabel } from "../lib/vehicleProfilePresentation";'),
 ('  return isUserIdColumn(column) || (tableName === "alerts" && column.name.toLocaleLowerCase() === "alert_type");',
  '  return isUserIdColumn(column) || (tableName === "alerts" && column.name.toLocaleLowerCase() === "alert_type") || isCodedColumnHidden(tableName, column.name);'),
 ('  const tableData = data?.tables ?? [];\n  const tableRows =',
  '  configureCodeLabels(data);\n  const tableData = data?.tables ?? [];\n  const tableRows ='),
 ('  const vehicleTypeColumn = findProfileColumn(vehiclesTable, ["vehicle_type", "type", "category", "vehicle_category"]);',
  '  const vehicleTypeColumnFound = findProfileColumn(vehiclesTable, ["vehicle_type", "type", "category", "vehicle_category"]);\n  const vehicleTypeColumn = vehicleTypeColumnFound && !isCodedColumnHidden("vehicles", vehicleTypeColumnFound.name) ? vehicleTypeColumnFound : undefined;'),
 ('  const typeColumn = findProfileColumn(table, ["vehicle_type", "type", "category", "vehicle_category"]);\n  const purchaseColumn',
  '  const typeColumnFound = findProfileColumn(table, ["vehicle_type", "type", "category", "vehicle_category"]);\n  const typeColumn = typeColumnFound && !isCodedColumnHidden("vehicles", typeColumnFound.name) ? typeColumnFound : undefined;\n  const purchaseColumn'),
 ('!isTechnicalTimestampColumn(column) && !isUserIdColumn(column));\n  const displayVehicleColumn',
  '!isTechnicalTimestampColumn(column) && !isUserIdColumn(column) && !isCodedColumnHidden("vehicles", column.name));\n  const displayVehicleColumn'),
 ('column.name !== typeColumn?.name && !isUserIdColumn(column)).map((column) => <option key={column.name} value={column.name}>{columnLabel(column.name)}</option>)}</Select></Field>\n          <Field label="Field value">',
  'column.name !== typeColumn?.name && !isUserIdColumn(column) && !isCodedColumnHidden("vehicles", column.name)).map((column) => <option key={column.name} value={column.name}>{columnLabel(column.name)}</option>)}</Select></Field>\n          <Field label="Field value">'),
 ('{(table?.columns ?? []).filter((column) => !table?.primaryKey.includes(column.name) && !isUserIdColumn(column)).map((column) => <option key={column.name} value={column.name}>{columnLabel(column.name)}</option>)}</Select></Field>',
  '{(table?.columns ?? []).filter((column) => !table?.primaryKey.includes(column.name) && !isUserIdColumn(column) && !isCodedColumnHidden("vehicles", column.name)).map((column) => <option key={column.name} value={column.name}>{columnLabel(column.name)}</option>)}</Select></Field>'),
 ('<div><span>Vehicle type</span><strong>{typeColumn ? vehicleTypeLabel(row[typeColumn.name]) : "Not recorded"}</strong></div>',
  '{typeColumn && <div><span>Vehicle type</span><strong>{vehicleTypeLabel(row[typeColumn.name])}</strong></div>}'),
 ('          if (isNumeric) return <Field key={column.name}',
  '          const linkedOptions = codeOptions(table.name, column.name);\n          if (linkedOptions.length) return <Field key={column.name} label={label}><Select required={required} value={values[column.name] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [column.name]: event.target.value }))}><option value="">Choose...</option>{linkedOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</Select></Field>;\n          if (isNumeric) return <Field key={column.name}'),
 ('<p className="section-description full">Numeric type codes are stored and shown as-is; RiderTracker does not expose a label map for them.</p>',
  '{hasHiddenCodedColumns(table.name) && <p className="section-description full">Some numeric code fields have no linked text in the database. They are hidden from the lists and kept as plain numbers here so saving still works.</p>}'),
])

# ---------------- Fleet Intelligence / reports ----------------
edit('src/components/VehicleFleetIntelligence.tsx', [
 (IMPORT_OLD, 'import { configureCodeLabels, fleetCategoryLabel, isCodedColumnHidden, isUserIdColumn, monthTargetLabel, vehicleDisplayName, vehicleNameForId, vehicleTypeLabel } from "../lib/vehicleProfilePresentation";'),
 ('  const categoryColumn = tables.get("vehicles")?.columns.find((column) => ["category", "type", "vehicle_type"].includes(column.name));',
  '  configureCodeLabels(data);\n  const categoryColumn = tables.get("vehicles")?.columns.find((column) => ["category", "type", "vehicle_type"].includes(column.name) && !isCodedColumnHidden("vehicles", column.name));'),
 ('const searchableColumns = (reportTable?.columns ?? []).filter((column) => !reportTable?.primaryKey.includes(column.name) && !column.name.endsWith("_at") && !isUserIdColumn(column));',
  'const searchableColumns = (reportTable?.columns ?? []).filter((column) => !reportTable?.primaryKey.includes(column.name) && !column.name.endsWith("_at") && !isUserIdColumn(column) && !isCodedColumnHidden(reportSource, column.name));'),
 ('const allReportColumns = reportTable?.columns.filter((column) => !reportTable.primaryKey.includes(column.name) && !column.name.endsWith("_at") && !isUserIdColumn(column)) ?? [];',
  'const allReportColumns = reportTable?.columns.filter((column) => !reportTable.primaryKey.includes(column.name) && !column.name.endsWith("_at") && !isUserIdColumn(column) && !isCodedColumnHidden(reportSource, column.name)) ?? [];'),
])

# ---------------- analytics ----------------
edit('src/lib/vehicleAnalytics.ts', [
 ('import { fleetCategoryLabel, vehicleDisplayName, vehicleTypeLabel } from "./vehicleProfilePresentation";',
  'import { configureCodeLabels, fleetCategoryLabel, isCodedColumnHidden, vehicleDisplayName, vehicleTypeLabel } from "./vehicleProfilePresentation";'),
 ('    type: table === "expenses" ? fleetCategoryLabel("expenses", "expense_type", row.expense_type) ?? (row.expense_type === undefined || row.expense_type === null || row.expense_type === "" ? undefined : String(row.expense_type)) : undefined,',
  '    type: table === "expenses" ? (() => { const label = fleetCategoryLabel("expenses", "expense_type", row.expense_type); return label && label !== "—" ? label : undefined; })() : undefined,'),
 ('export function computeVehicleAnalytics(data: VehicleProfileData, scope: AnalyticsScope): VehicleAnalytics {\n',
  'export function computeVehicleAnalytics(data: VehicleProfileData, scope: AnalyticsScope): VehicleAnalytics {\n  configureCodeLabels(data);\n'),
 ('.columns.find((column) => ["category", "type", "vehicle_type"].includes(column.name));\n  const lastServiceByVehicle',
  '.columns.find((column) => ["category", "type", "vehicle_type"].includes(column.name) && !isCodedColumnHidden("vehicles", column.name));\n  const lastServiceByVehicle'),
])
