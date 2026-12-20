import fs from "node:fs";

const file = "src/App.tsx";
let s = fs.readFileSync(file, "utf8");

function replaceOnce(from, to) {
  const first = s.indexOf(from);
  if (first === -1 || s.indexOf(from, first + 1) !== -1) throw new Error("Anchor not found exactly once: " + from.slice(0, 80));
  s = s.slice(0, first) + to + s.slice(first + from.length);
}

// 1. Move the stock figure out of the quantity field into its own compact inline cell.
const oldHint =
  '/>{item && measure && (() => { const left = stockLeft(item, measure); if (left === null) return <span className="field-hint" style={{ display: "block", marginTop: 3, fontSize: 11 }}>Stock not set</span>; return <span className="field-hint" style={{ display: "block", marginTop: 3, fontSize: 11 }}>On hand {formatStockAmount(measure.stockQuantity ?? 0)} {measure.unit}{dish.recipeId ? <> · after this log <strong style={left < 0 ? { color: "#d97706" } : undefined}>{formatStockAmount(left)} {measure.unit}</strong></> : " · one-off dish, stock not deducted"}</span>; })()}</Field>';
const chip =
  '/></Field>{item && measure && (() => { const left = stockLeft(item, measure); const onHand = measure.stockQuantity ?? 0; const deducts = Boolean(dish.recipeId); const title = left === null ? "Stock on hand is not set for this item" : deducts ? `On hand ${formatStockAmount(onHand)} ${measure.unit}; after this log ${formatStockAmount(left)} ${measure.unit}` : `On hand ${formatStockAmount(onHand)} ${measure.unit}; one-off dishes do not deduct stock`; return <div className="field-wrap cooking-ingredient-stock"><span className="field-label">Stock · now → after</span><div className={`cooking-stock-chip${left !== null && deducts && left < 0 ? " is-low" : ""}`} title={title}>{left === null ? "Not set" : deducts ? <>{formatStockAmount(onHand)} → <strong>{formatStockAmount(left)}</strong> {measure.unit}</> : <>{formatStockAmount(onHand)} {measure.unit} · not deducted</>}</div></div>; })()}';
replaceOnce(oldHint, chip);

fs.writeFileSync(file, s);

// 2. Compact styles for the cooking log ingredient section (appended so they win ties).
const css = `
/* Cooking log: compact inline ingredient rows and stock cell */
.modal.cooking-log-modal .cooking-log-ingredients{gap:6px;padding:8px}
.modal.cooking-log-modal .cooking-log-ingredients .cooking-stock-heading{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px 12px;margin:0}
.modal.cooking-log-modal .cooking-log-ingredients .cooking-stock-heading strong{font-size:12px}
.modal.cooking-log-modal .cooking-log-ingredients .cooking-stock-heading>div>span{display:block;font-size:10.5px;line-height:1.3}
.modal.cooking-log-modal .cooking-log-ingredients .cooking-stock-heading .cooking-record-actions{display:flex;flex-direction:row;flex-wrap:wrap;align-items:center;gap:6px;margin:0}
.modal.cooking-log-modal .cooking-log-ingredients .cooking-stock-heading .cooking-record-actions .field{width:auto;min-width:180px;height:30px;min-height:0;padding:0 8px;font-size:11.5px;border-radius:7px}
.modal.cooking-log-modal .cooking-log-ingredients .cooking-stock-heading .cooking-record-actions .button{height:30px;padding:0 10px;font-size:11px}
.modal.cooking-log-modal .cooking-log-ingredient.cooking-compact-ingredient-row{padding:6px 8px;gap:6px 8px;align-items:end}
.modal.cooking-log-modal .cooking-log-ingredient.cooking-compact-ingredient-row>.field-wrap{gap:2px}
.modal.cooking-log-modal .cooking-log-ingredient.cooking-compact-ingredient-row .field-label{font-size:9.5px;font-weight:600;line-height:1.15}
.modal.cooking-log-modal .cooking-log-ingredient.cooking-compact-ingredient-row .field{height:30px;min-height:0;padding:0 7px;font-size:11.5px;border-radius:7px}
.modal.cooking-log-modal .cooking-log-ingredient.cooking-compact-ingredient-row select.field{padding-right:22px}
.modal.cooking-log-modal .cooking-log-ingredient.cooking-compact-ingredient-row .cooking-ingredient-cost{flex-wrap:nowrap;min-height:30px;gap:5px;font-size:9.5px}
.modal.cooking-log-modal .cooking-log-ingredient.cooking-compact-ingredient-row .cooking-ingredient-cost strong{font-size:11px}
.modal.cooking-log-modal .cooking-log-ingredient.cooking-compact-ingredient-row .cooking-ingredient-cost .button{height:26px;padding:0 7px;font-size:10px}
.cooking-stock-chip{box-sizing:border-box;height:30px;line-height:28px;padding:0 8px;border:1px dashed #cfd8cd;border-radius:7px;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#5e675f}
.cooking-stock-chip strong{color:#2f3a30;font-weight:700}
.cooking-stock-chip.is-low strong{color:#d97706}
.app-shell.dark .cooking-stock-chip{border-color:#46544a;color:#b5c2b6}
.app-shell.dark .cooking-stock-chip strong{color:#eef4ee}
.app-shell.dark .cooking-stock-chip.is-low strong{color:#f5a524}
@media(min-width:1101px){
  .modal.cooking-log-modal .cooking-log-ingredient.cooking-compact-ingredient-row{grid-template-columns:minmax(130px,1.2fr) minmax(90px,.7fr) minmax(80px,.6fr) minmax(130px,1fr) minmax(90px,.7fr) minmax(185px,1.1fr)}
  .modal.cooking-log-modal .cooking-log-ingredient.cooking-compact-ingredient-row .cooking-ingredient-stock{grid-column:4}
}
@media(max-width:1100px){
  .modal.cooking-log-modal .cooking-log-ingredient.cooking-compact-ingredient-row .cooking-ingredient-stock{grid-column:auto}
}
`;
const stylesFile = "src/styles.css";
const styles = fs.readFileSync(stylesFile, "utf8");
fs.writeFileSync(stylesFile, styles.replace(/\s*$/, "\n") + css);

console.log("APPLIED");
fs.rmSync(new URL(import.meta.url), { force: true });
