// Read-only reconnaissance #3: daily log modal and planner pickers. No source files are modified.
import fs from "node:fs";

const app = fs.readFileSync("src/App.tsx", "utf8").split("\n");
const cut = (line, n) => line.length > n ? `${line.slice(0, n)}…` : line;

function range(from, to, n, label) {
  console.log(`\n=== ${label} (L${from}-L${to}) ===`);
  for (let i = from - 1; i < Math.min(to, app.length); i += 1) console.log(`L${i + 1}: ${cut(app[i], n)}`);
}

range(14564, 14567, 1200, "recipe modal row end (uncut)");
range(14781, 14978, 520, "CookingLogModal");

console.log("\n=== planner / plan card picker lines L14979-L15400 ===");
let shown = 0;
for (let i = 14978; i < 15400 && shown < 60; i += 1) {
  if (/<Select|inventoryMeasureId|inventoryItemId|type="number"|Quantity|quantity/.test(app[i])) {
    console.log(`L${i + 1}: ${cut(app[i], 300)}`);
    shown += 1;
  }
}
