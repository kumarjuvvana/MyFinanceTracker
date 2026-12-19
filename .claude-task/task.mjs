// Read-only reconnaissance: locate cooking daily-log / inventory code. Does not modify any source file.
import fs from "node:fs";

const app = fs.readFileSync("src/App.tsx", "utf8").split("\n");
const types = fs.readFileSync("src/types.ts", "utf8").split("\n");
console.log(`App.tsx lines: ${app.length}`);

function grep(lines, pattern, limit, label) {
  console.log(`\n=== ${label} (${pattern}) ===`);
  let shown = 0;
  let total = 0;
  lines.forEach((line, index) => {
    if (pattern.test(line)) {
      total += 1;
      if (shown < limit) {
        console.log(`L${index + 1}: ${line.trim().slice(0, 170)}`);
        shown += 1;
      }
    }
  });
  console.log(`-- ${total} matches, ${shown} shown`);
}

function block(lines, startPattern, count, label) {
  const index = lines.findIndex((line) => startPattern.test(line));
  console.log(`\n=== ${label} ===`);
  if (index < 0) {
    console.log("not found");
    return;
  }
  console.log(lines.slice(index, index + count).map((line, i) => `L${index + i + 1}: ${line}`).join("\n"));
}

block(types, /interface CookingInventoryItem/, 30, "types: CookingInventoryItem");
block(types, /interface CookingInventoryUsage/, 30, "types: CookingInventoryUsage");
grep(app, /CookingInventory|cookingInventory/, 70, "inventory identifiers");
grep(app, /daily ?log/i, 70, "daily log");
grep(app, /cooking/i, 60, "cooking");
grep(app, /remaining|\bstock\b/i, 50, "stock / remaining");
