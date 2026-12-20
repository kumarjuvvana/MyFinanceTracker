import fs from "node:fs";

const file = "src/App.tsx";
let s = fs.readFileSync(file, "utf8");

function replaceOnce(from, to) {
  const first = s.indexOf(from);
  if (first === -1 || s.indexOf(from, first + 1) !== -1) throw new Error("Anchor not found exactly once: " + from.slice(0, 80));
  s = s.slice(0, first) + to + s.slice(first + from.length);
}

// 1. Helpers placed before the cooking log modal.
replaceOnce(
  "function CookingLogModal({ initial, isCopy = false, recipes,",
  [
    "// Mirrors the database rule: only recipe-based dishes deduct kitchen stock, using ingredients that have a quantity and a stock unit.",
    "function cookingStockUse(dishes: CookedDish[]): Record<string, number> {",
    "  const totals: Record<string, number> = {};",
    "  for (const dish of dishes) {",
    "    if (!dish.recipeId) continue;",
    "    for (const ingredient of dish.actualIngredients ?? []) {",
    "      if (!ingredient.inventoryItemId || !ingredient.inventoryMeasureId || ingredient.quantity === null || !(ingredient.quantity > 0)) continue;",
    "      const key = `${ingredient.inventoryItemId}::${ingredient.inventoryMeasureId}`;",
    "      totals[key] = (totals[key] ?? 0) + ingredient.quantity;",
    "    }",
    "  }",
    "  return totals;",
    "}",
    "const formatStockAmount = (value: number) => String(Math.round(value * 1000) / 1000);",
    "",
    "function CookingLogModal({ initial, isCopy = false, recipes,",
  ].join("\n"),
);

// 2. Live stock figures inside the modal (display only, never blocks saving).
replaceOnce(
  '  const [error, setError] = useState("");\n  const [saving, setSaving] = useState(false);\n\n  function addRecipe() {',
  [
    '  const [error, setError] = useState("");',
    "  const [saving, setSaving] = useState(false);",
    "  // Display only. Stock on hand already has this log's saved usage deducted, so add that back, then subtract what is typed now.",
    "  const savedStockUse = useMemo(() => (initial && !isCopy ? cookingStockUse(initial.dishes) : {}), [initial, isCopy]);",
    "  const currentStockUse = cookingStockUse(dishes);",
    "  function stockLeft(item: CookingInventoryItem, measure: CookingStockMeasure): number | null {",
    "    if (measure.stockQuantity === null) return null;",
    "    const key = `${item.id}::${measure.id}`;",
    "    return Math.round((measure.stockQuantity + (savedStockUse[key] ?? 0) - (currentStockUse[key] ?? 0)) * 1000) / 1000;",
    "  }",
    "",
    "  function addRecipe() {",
  ].join("\n"),
);

// 3. Stock chooser: show what is left next to each kitchen item.
replaceOnce(
  '<option value="">Choose kitchen stock</option>{inventory.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}',
  '<option value="">Choose kitchen stock</option>{inventory.map((item) => { const left = item.measures.flatMap((measure) => { const amount = stockLeft(item, measure); return amount === null ? [] : [`${formatStockAmount(amount)} ${measure.unit}`]; }); return <option key={item.id} value={item.id}>{item.name}{left.length ? ` · ${left.join(", ")} left` : ""}</option>; })}',
);

// 4. Per-row hint under Actual quantity.
const marker = 'label="Actual quantity"';
const at = s.indexOf(marker);
if (at === -1 || s.indexOf(marker, at + 1) !== -1) throw new Error("Actual quantity field not found exactly once");
const closeTag = "/></Field>";
const closeAt = s.indexOf(closeTag, at);
if (closeAt === -1 || closeAt - at > 600) throw new Error("Actual quantity field end not found");
const hint =
  '/>{item && measure && (() => { const left = stockLeft(item, measure); if (left === null) return <span className="field-hint" style={{ display: "block", marginTop: 3, fontSize: 11 }}>Stock not set</span>; return <span className="field-hint" style={{ display: "block", marginTop: 3, fontSize: 11 }}>On hand {formatStockAmount(measure.stockQuantity ?? 0)} {measure.unit}{dish.recipeId ? <> · after this log <strong style={left < 0 ? { color: "#d97706" } : undefined}>{formatStockAmount(left)} {measure.unit}</strong></> : " · one-off dish, stock not deducted"}</span>; })()}</Field>';
s = s.slice(0, closeAt) + hint + s.slice(closeAt + closeTag.length);

fs.writeFileSync(file, s);
console.log("APPLIED");
fs.rmSync(new URL(import.meta.url), { force: true });
