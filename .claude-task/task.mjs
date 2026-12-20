import fs from 'node:fs';

const file = 'server/asset-price-service.ts';
let src = fs.readFileSync(file, 'utf8');

const from = `  if (!validateData(rows[0].data)) {
    throw new Error("The shared asset records in Supabase are invalid; no prices were updated.");
  }
  return normalizeTrackerData(rows[0].data);`;

const to = `  // Price updates only read stocks and assets. Issue records are unrelated, and their custom types and
  // statuses are not part of the stored snapshot, so they must never block scheduled price updates.
  const priceData: Record<string, unknown> = { ...(rows[0].data as Record<string, unknown>) };
  delete priceData.issueRecords;
  if (!validateData(priceData)) {
    throw new Error("The shared asset records in Supabase are invalid; no prices were updated.");
  }
  return normalizeTrackerData(priceData);`;

const count = src.split(from).length - 1;
if (count !== 1) {
  console.log(`PATCH_FAIL: expected 1 match, found ${count}`);
  console.log('PATCH_ABORTED (file left unchanged)');
} else {
  fs.writeFileSync(file, src.replace(from, () => to));
  console.log('PATCH_OK');
}
