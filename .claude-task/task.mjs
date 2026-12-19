// Read-only reconnaissance #2: how stock quantity is stored and where items are picked. No source files are modified.
import fs from "node:fs";

const app = fs.readFileSync("src/App.tsx", "utf8").split("\n");
const types = fs.readFileSync("src/types.ts", "utf8").split("\n");
const cut = (line, n = 330) => line.length > n ? `${line.slice(0, n)}…` : line;

function range(from, to, label) {
  console.log(`\n=== ${label} (L${from}-L${to}) ===`);
  for (let i = from - 1; i < Math.min(to, app.length); i += 1) console.log(`L${i + 1}: ${cut(app[i])}`);
}

function typeBlock(pattern, count, label) {
  const index = types.findIndex((line) => pattern.test(line));
  console.log(`\n=== ${label} ===`);
  if (index < 0) { console.log("not found"); return; }
  console.log(types.slice(index, index + count).map((line, i) => `L${index + i + 1}: ${line}`).join("\n"));
}

typeBlock(/interface CookingStockMeasure/, 22, "types: CookingStockMeasure");
typeBlock(/interface CookingLog\b|interface CookingLog /, 18, "types: CookingLog");
typeBlock(/interface CookingPlan\b|interface CookingPlan /, 22, "types: CookingPlan");

console.log("\n=== component declarations between L14400 and L15700 ===");
for (let i = 14399; i < Math.min(15700, app.length); i += 1) {
  if (/^(export )?function [A-Z]/.test(app[i])) console.log(`L${i + 1}: ${cut(app[i], 160)}`);
}

console.log("\n=== usage / available / remaining mentions L14400-L15700 ===");
let shown = 0;
for (let i = 14399; i < Math.min(15700, app.length) && shown < 70; i += 1) {
  if (/inventoryUsage|usage\b|available|onHand|remaining|stockQuantity|quantityOnHand|balance|currentStock|stockOf/i.test(app[i])) {
    console.log(`L${i + 1}: ${cut(app[i], 260)}`);
    shown += 1;
  }
}

range(14461, 14473, "recipe modal: selectInventoryItem");
range(14544, 14564, "recipe modal: ingredient row");
range(14671, 14712, "inventory item card");
