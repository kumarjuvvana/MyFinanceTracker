import fs from 'node:fs';

let failed = false;
const files = {};
const read = (path) => (files[path] ??= fs.readFileSync(path, 'utf8'));

function replaceOnce(path, from, to, label) {
  const src = read(path);
  const count = src.split(from).length - 1;
  if (count !== 1) {
    console.log(`PATCH_FAIL ${label}: expected 1 match, found ${count}`);
    failed = true;
    return;
  }
  files[path] = src.replace(from, () => to);
  console.log(`patched ${label}`);
}

const SERVICE = 'server/asset-price-service.ts';
const API = 'api/asset-prices.ts';
const APP = 'src/App.tsx';
const CSS = 'src/styles.css';

/* ---------- Server: validate only what prices need (fallback only) ---------- */
replaceOnce(SERVICE,
  'export async function loadAssetPriceData(): Promise<TrackerData> {',
  [
    'function isPlainRecord(value: unknown): value is Record<string, unknown> {',
    '  return typeof value === "object" && value !== null && !Array.isArray(value);',
    '}',
    '',
    '// Price updates only read stocks and assets. This validates just those two sections.',
    'function priceInputsOnly(raw: Record<string, unknown>): TrackerData | null {',
    '  const { stocks, assets } = raw;',
    '  const stocksOk = stocks === undefined || (Array.isArray(stocks) && stocks.every((stock) =>',
    '    isPlainRecord(stock) && typeof stock.id === "string" && typeof stock.name === "string" &&',
    '    typeof stock.symbol === "string" && typeof stock.exchange === "string"));',
    '  const assetsOk = assets === undefined || (Array.isArray(assets) && assets.every((asset) =>',
    '    isPlainRecord(asset) && typeof asset.id === "string" && typeof asset.name === "string" &&',
    '    typeof asset.type === "string" && typeof asset.reference === "string" && typeof asset.institution === "string" &&',
    '    (asset.npsSchemes === undefined || (Array.isArray(asset.npsSchemes) && asset.npsSchemes.every((scheme) =>',
    '      isPlainRecord(scheme) && typeof scheme.schemeName === "string" &&',
    '      (scheme.schemeId === undefined || typeof scheme.schemeId === "string"))))));',
    '  if (!stocksOk || !assetsOk) return null;',
    '  return { stocks: stocks ?? [], assets: assets ?? [] } as unknown as TrackerData;',
    '}',
    '',
    'export async function loadAssetPriceData(): Promise<TrackerData> {',
  ].join('\n'),
  'service: priceInputsOnly helper');

replaceOnce(SERVICE,
  [
    '  const priceData: Record<string, unknown> = { ...(rows[0].data as Record<string, unknown>) };',
    '  delete priceData.issueRecords;',
    '  if (!validateData(priceData)) {',
    '    throw new Error("The shared asset records in Supabase are invalid; no prices were updated.");',
    '  }',
    '  return normalizeTrackerData(priceData);',
  ].join('\n'),
  [
    '  const rawData = rows[0].data as Record<string, unknown>;',
    '  const priceData: Record<string, unknown> = { ...rawData };',
    '  delete priceData.issueRecords;',
    '  if (validateData(priceData)) return normalizeTrackerData(priceData);',
    '  // The full snapshot failed validation (for example a newer module saved data this job does not know).',
    '  // Fall back to checking only the stocks and assets that price updates actually read.',
    '  const priceInputs = priceInputsOnly(rawData);',
    '  if (!priceInputs) {',
    '    throw new Error("The shared asset records in Supabase are invalid; no prices were updated.");',
    '  }',
    '  console.warn("Asset price update: full data snapshot failed validation; using validated stocks and assets only.");',
    '  return priceInputs;',
  ].join('\n'),
  'service: tolerant loader');

/* ---------- Server: latest run per asset type (additive field) ---------- */
replaceOnce(SERVICE,
  'export async function loadPriceDashboardData(query: PriceDashboardQuery) {',
  [
    'async function loadLatestRuns(): Promise<unknown[]> {',
    '  const rows = await Promise.all(ASSET_TYPES.map(async (assetType) => {',
    '    try {',
    '      const response = await supabaseRequest(`asset_price_update_runs?select=*&asset_type=eq.${encodeURIComponent(assetType)}&order=started_at.desc&limit=1`);',
    '      const result: unknown = await response.json();',
    '      return Array.isArray(result) && result.length ? result[0] as unknown : null;',
    '    } catch {',
    '      return null;',
    '    }',
    '  }));',
    '  return rows.filter((row) => row !== null);',
    '}',
    '',
    'export async function loadPriceDashboardData(query: PriceDashboardQuery) {',
  ].join('\n'),
  'service: loadLatestRuns');
replaceOnce(SERVICE,
  '    runsTotal: runsResponse.total,\n  };',
  '    runsTotal: runsResponse.total,\n    latestRuns: await loadLatestRuns(),\n  };',
  'service: latestRuns in payload');

/* ---------- API: optional assetTypes for manual retry ---------- */
replaceOnce(API,
  'async function runManualUpdates() {\n  const enabled = (await loadPriceSettings()).filter((setting) => setting.enabled);',
  [
    'function requestedAssetTypes(request: ApiRequest): AutomatedPriceAssetType[] | undefined {',
    '  const body = requestBody(request);',
    '  if (typeof body !== "object" || body === null || !("assetTypes" in body) || !Array.isArray(body.assetTypes)) return undefined;',
    '  return body.assetTypes.filter(isSupportedAssetType);',
    '}',
    '',
    'async function runManualUpdates(assetTypes?: AutomatedPriceAssetType[]) {',
    '  const enabled = (await loadPriceSettings()).filter((setting) =>',
    '    setting.enabled && (!assetTypes || assetTypes.includes(setting.asset_type)));',
  ].join('\n'),
  'api: manual retry filter');
replaceOnce(API,
  'respond(response, 200, await runManualUpdates());',
  'respond(response, 200, await runManualUpdates(requestedAssetTypes(request)));',
  'api: pass requested types');

/* ---------- Client: App.tsx ---------- */
replaceOnce(APP,
  'function AssetPriceAutomation({ assets, stocks }: { assets: AssetRecord[]; stocks: TrackedStock[] }) {',
  [
    '// The weekly cron in vercel.json is "30 17 * * 5" (Friday 17:30 UTC = 23:00 India time).',
    'function nextWeeklyPriceRun(now = new Date()): Date {',
    '  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 17, 30));',
    '  next.setUTCDate(next.getUTCDate() + ((5 - next.getUTCDay() + 7) % 7));',
    '  if (next.getTime() <= now.getTime()) next.setUTCDate(next.getUTCDate() + 7);',
    '  return next;',
    '}',
    '',
    'function formatNextPriceRun(value: Date): string {',
    '  return value.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }) + " IST";',
    '}',
    '',
    'function AssetPriceAutomation({ assets, stocks }: { assets: AssetRecord[]; stocks: TrackedStock[] }) {',
  ].join('\n'),
  'app: next run helpers');

replaceOnce(APP,
  'const [runs, setRuns] = useState<AssetPriceUpdateRun[]>([]);',
  'const [runs, setRuns] = useState<AssetPriceUpdateRun[]>([]);\n  const [latestRuns, setLatestRuns] = useState<AssetPriceUpdateRun[]>([]);',
  'app: latestRuns state');
replaceOnce(APP,
  'setRunsTotal(payload.runsTotal);',
  'setRunsTotal(payload.runsTotal);\n    setLatestRuns(Array.isArray(payload.latestRuns) ? payload.latestRuns.filter(isAssetPriceUpdateRun) : []);',
  'app: store latestRuns');
replaceOnce(APP,
  'async function runNow() {',
  'async function runNow(assetTypes?: AssetPriceSchedule["assetType"][]) {',
  'app: runNow signature');
replaceOnce(APP,
  'body: JSON.stringify({ action: "run-now" }),',
  'body: JSON.stringify(assetTypes ? { action: "run-now", assetTypes } : { action: "run-now" }),',
  'app: runNow body');
replaceOnce(APP,
  'const historyPageCount = Math.max(1, Math.ceil(historyTotal / historyPageSize));',
  [
    'const needsAttention = latestRuns.filter((run) => (run.status === "failed" || run.status === "partial") &&',
    '    schedules.some((schedule) => schedule.assetType === run.asset_type && schedule.enabled));',
    '  const latestRunFor = (assetType: AssetPriceSchedule["assetType"]) => latestRuns.find((run) => run.asset_type === assetType);',
    '  const nextPriceRun = schedules.some((schedule) => schedule.enabled) ? nextWeeklyPriceRun() : null;',
    '  const historyPageCount = Math.max(1, Math.ceil(historyTotal / historyPageSize));',
  ].join('\n'),
  'app: derived values');

replaceOnce(APP,
  'The provider’s latest available market/NAV date is saved.</span></div>',
  [
    'The provider’s latest available market/NAV date is saved.</span></div>',
    '    <div className="asset-price-next-run"><Clock3 size={13} /><span>{nextPriceRun ? <>Next scheduled run: <strong>{formatNextPriceRun(nextPriceRun)}</strong></> : "No asset types are enabled, so nothing is scheduled."}</span></div>',
    '    {needsAttention.length > 0 && <div className="alert alert-error asset-price-attention" role="alert">',
    '      <div><strong>{needsAttention.some((run) => run.status === "failed") ? "Latest price update failed" : "Latest price update was partial"}</strong> for {needsAttention.map((run) => run.asset_type).join(", ")}. {needsAttention[0].details[0] ?? ""}</div>',
    '      <Button type="button" size="sm" variant="outline" disabled={running || loading} onClick={() => void runNow(needsAttention.map((run) => run.asset_type))}>Retry failed types</Button>',
    '    </div>}',
  ].join('\n'),
  'app: next run line and failure banner');

replaceOnce(APP,
  '<p className="section-description">Last run: {formatDateTime(schedule.lastRunAt)}</p>',
  '<p className="section-description">Last run: {formatDateTime(schedule.lastRunAt)}{latestRunFor(schedule.assetType) && <> · <span className={"asset-price-run-status " + latestRunFor(schedule.assetType)?.status}>{latestRunFor(schedule.assetType)?.status}</span></>}</p>',
  'app: status badge on schedule cards');

replaceOnce(APP,
  '{run.details.length > 0 && <ul>{run.details.map((detail) => <li key={`${run.id}:${detail}`}>{detail}</li>)}</ul>}',
  [
    '{run.details.length > 0 && <details className="asset-price-run-details"><summary>{run.details.length} message{run.details.length === 1 ? "" : "s"}</summary><ul>{run.details.map((detail) => <li key={run.id + ":" + detail}>{detail}</li>)}</ul></details>}',
    '            {(run.status === "failed" || run.status === "partial") && <Button type="button" size="sm" variant="outline" className="asset-price-run-retry" disabled={running || loading} onClick={() => void runNow([run.asset_type])}>Retry {run.asset_type}</Button>}',
  ].join('\n'),
  'app: collapsible messages and retry on run cards');

/* ---------- CSS (additive) ---------- */
const css = `
/* Price automation: next run, failure banner, collapsible job messages */
.asset-price-next-run{display:flex;align-items:center;gap:6px;color:var(--text-muted,#778077);font-size:11px}
.asset-price-next-run strong{color:var(--text,#303830)}
.asset-price-attention{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.asset-price-run-details{grid-column:1/-1;font-size:10px;color:var(--text-muted,#778077)}
.asset-price-run-details summary{cursor:pointer;width:max-content}
.asset-price-run-details ul{margin:4px 0 0}
.asset-price-run-retry{grid-column:1/-1;justify-self:start}
.asset-price-schedule-card .asset-price-run-status{font-weight:700;text-transform:capitalize;font-size:10px}
`;
files[CSS] = read(CSS).replace(/\s*$/, '\n') + css;
console.log('appended css');

if (failed) {
  console.log('PATCH_ABORTED (files left unchanged)');
} else {
  for (const [path, content] of Object.entries(files)) fs.writeFileSync(path, content);
  console.log('PATCH_OK');
}
