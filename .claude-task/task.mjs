// Patch: show on-hand stock and remaining quantity in Cooking item pickers (recipe, daily log, plan).
// UI-only. Reads data the screens already load. No API, schema, or database changes.
import fs from "node:fs";

const APP = "src/App.tsx";
const CSS = "src/styles.css";
let src = fs.readFileSync(APP, "utf8");

if (src.includes("function CookingStockNote(")) {
  console.log("Already patched; nothing to do.");
  process.exit(0);
}

const report = [];
const count = (text, find) => text.split(find).length - 1;

function replaceAll(name, find, replacement, expectAtLeast = 1) {
  const n = count(src, find);
  if (n < expectAtLeast) { report.push(`SKIPPED ${name}: ${n} matches`); return false; }
  src = src.split(find).join(replacement);
  report.push(`APPLIED ${name}: ${n} place(s)`);
  return true;
}

function replaceRegexOnce(name, regex, replacer) {
  const n = (src.match(new RegExp(regex.source, "g")) ?? []).length;
  if (n !== 1) { report.push(`SKIPPED ${name}: ${n} matches`); return false; }
  src = src.replace(regex, replacer);
  report.push(`APPLIED ${name}`);
  return true;
}

// 1. Helpers (inserted before cookingPlanIngredientPrice).
const helperAnchor = "function cookingPlanIngredientPrice(";
const helpers = [
  "function cookingStockUsed(quantity: number | null | undefined): number {",
  "  return typeof quantity === \"number\" && Number.isFinite(quantity) && quantity > 0 ? quantity : 0;",
  "}",
  "function cookingStockLabel(item: CookingInventoryItem): string {",
  "  const parts = item.measures.filter((measure) => measure.stockQuantity !== null).map((measure) => Math.round((measure.stockQuantity ?? 0) * 1000) / 1000 + \" \" + measure.unit);",
  "  return parts.length ? \" · Stock \" + parts.join(\", \") : \"\";",
  "}",
  "function loggedStockUsed(log: { dishes: CookedDish[] } | null | undefined, ingredient: CookingRecipeIngredient, measureId: string): number {",
  "  return (log?.dishes ?? []).reduce((total, dish) => total + (dish.actualIngredients ?? [])",
  "    .filter((entry) => entry.inventoryItemId === ingredient.inventoryItemId && entry.inventoryMeasureId === measureId)",
  "    .reduce((sum, entry) => sum + cookingStockUsed(entry.quantity), 0), 0);",
  "}",
  "function CookingStockNote({ onHand, unit, used }: { onHand: number | null; unit: string; used: number }) {",
  "  if (onHand === null) return <small className=\"cooking-stock-note\">Stock: not set</small>;",
  "  const shown = Math.round(onHand * 1000) / 1000;",
  "  const remaining = Math.round((onHand - used) * 1000) / 1000;",
  "  const tone = remaining < 0 ? \" is-negative\" : used > 0 && remaining === 0 ? \" is-low\" : \"\";",
  "  return <small className={\"cooking-stock-note\" + tone}>{\"Stock \" + shown + \" \" + unit + (used > 0 ? \" · Remaining \" + remaining + \" \" + unit : \"\")}</small>;",
  "}",
  "",
].join("\n");
if (count(src, helperAnchor) !== 1) {
  console.log(`ABORT: helper anchor matched ${count(src, helperAnchor)} times; nothing changed.`);
  process.exit(0);
}
src = src.replace(helperAnchor, () => helpers + helperAnchor);
report.push("APPLIED helpers");

// 2. Item dropdowns show stock on hand.
replaceAll(
  "recipe item options",
  "<option value={entry.id} key={entry.id}>{entry.name}</option>",
  "<option value={entry.id} key={entry.id}>{entry.name}{cookingStockLabel(entry)}</option>",
  0,
);
replaceAll(
  "log/plan item options",
  "<option key={item.id} value={item.id}>{item.name}</option>",
  "<option key={item.id} value={item.id}>{item.name}{cookingStockLabel(item)}</option>",
  0,
);

// 3. Measure dropdowns show stock for each unit.
const measureSuffix = "{measure.stockQuantity !== null ? \" · \" + Math.round(measure.stockQuantity * 1000) / 1000 + \" in stock\" : \"\"}";
replaceAll(
  "recipe measure options",
  "<option value={measure.id} key={measure.id}>{measure.unit}</option>",
  "<option value={measure.id} key={measure.id}>{measure.unit}" + measureSuffix + "</option>",
  0,
);
replaceAll(
  "log measure options",
  "<option key={measure.id} value={measure.id}>{measure.unit}</option>",
  "<option key={measure.id} value={measure.id}>{measure.unit}" + measureSuffix + "</option>",
  0,
);

// 4. Recipe modal: stock + remaining under each ingredient row.
replaceRegexOnce(
  "recipe ingredient row note",
  /(setInventoryIngredients\(\(current\) => current\.filter\(\(entry\) => entry\.id !== ingredient\.id\)\)\}><X size=\{14\} \/><\/button><\/div>)(\s*)<\/div>;/,
  (_match, head, gap) => head + gap + "  {item && selectedMeasure && <CookingStockNote onHand={selectedMeasure.stockQuantity} unit={selectedMeasure.unit} used={inventoryIngredients.filter((entry) => entry.inventoryItemId === ingredient.inventoryItemId && entry.inventoryMeasureId === selectedMeasure.id).reduce((total, entry) => total + cookingStockUsed(entry.quantity), 0)} />}" + gap + "</div>;",
);

// 5. Daily log modal: stock + remaining under each actual ingredient row.
// When editing a saved log, its earlier use is already deducted from stock, so add it back first.
replaceRegexOnce(
  "daily log ingredient row note",
  /(onClick=\{\(\) => removeActualIngredient\(dishIndex, ingredient\.id\)\}><X size=\{13\} \/><\/button>\s*<\/div>)(\s*)<\/div>;/,
  (_match, head, gap) => head + gap + "  {item && measure && <CookingStockNote onHand={measure.stockQuantity === null ? null : measure.stockQuantity + loggedStockUsed(initial, ingredient, measure.id)} unit={measure.unit} used={loggedStockUsed({ dishes }, ingredient, measure.id)} />}" + gap + "</div>;",
);

// 6. Plan card: stock + remaining in the ingredient cost cell.
replaceAll(
  "plan ingredient note",
  "<div className=\"cooking-plan-ingredient-cost\"><span>",
  "<div className=\"cooking-plan-ingredient-cost\">{item && measure && <CookingStockNote onHand={measure.stockQuantity} unit={measure.unit} used={cookingStockUsed(ingredient.quantity)} />}<span>",
  0,
);

fs.writeFileSync(APP, src);

// 7. Small compact style for the note.
const css = fs.readFileSync(CSS, "utf8");
if (!css.includes(".cooking-stock-note")) {
  fs.appendFileSync(CSS, [
    "",
    "/* Cooking: compact stock on hand / remaining note */",
    ".cooking-stock-note { display: block; grid-column: 1 / -1; margin: -2px 0 2px; font-size: 0.74rem; line-height: 1.25; color: var(--muted, #64748b); }",
    ".cooking-stock-note.is-low { color: #b45309; }",
    ".cooking-stock-note.is-negative { color: #dc2626; font-weight: 600; }",
    "",
  ].join("\n"));
  report.push("APPLIED css");
}

console.log("PATCH REPORT");
console.log(report.join("\n"));
