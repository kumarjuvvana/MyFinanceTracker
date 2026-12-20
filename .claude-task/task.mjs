import fs from "node:fs";

const file = "src/App.tsx";
let s = fs.readFileSync(file, "utf8");

function replaceOnce(from, to) {
  const first = s.indexOf(from);
  if (first === -1 || s.indexOf(from, first + 1) !== -1) throw new Error("Anchor not found exactly once: " + from.slice(0, 80));
  s = s.slice(0, first) + to + s.slice(first + from.length);
}

replaceOnce(
  "function CookingLogModal({ initial, recipes, inventory, stockSaving, onAddStock, onClose, onSave }: {\n  initial: CookingLog | null;\n",
  "function CookingLogModal({ initial, isCopy = false, recipes, inventory, stockSaving, onAddStock, onClose, onSave }: {\n  initial: CookingLog | null;\n  isCopy?: boolean;\n",
);
replaceOnce(
  '<Modal title={initial ? "Edit daily cooking log" : "Add daily cooking log"} onClose={onClose} wide className="cooking-log-modal">',
  '<Modal title={isCopy ? "Copy daily cooking log" : initial ? "Edit daily cooking log" : "Add daily cooking log"} onClose={onClose} wide className="cooking-log-modal">\n    {isCopy && <p className="field-hint" style={{ margin: "0 0 12px" }}>This is a copy. Review the date and details, then save to create a new log. The original stays unchanged.</p>}',
);
replaceOnce(
  '{saving ? "Saving…" : initial ? "Save changes" : "Save daily log"}',
  '{saving ? "Saving…" : isCopy ? "Save copy" : initial ? "Save changes" : "Save daily log"}',
);
const stateLine = "  const [logEditor, setLogEditor] = useState<CookingLog | null | undefined>(undefined);\n";
replaceOnce(
  stateLine,
  stateLine +
    "  const [logCopyDraft, setLogCopyDraft] = useState<CookingLog | null>(null);\n" +
    "  function startCookingLogCopy(log: CookingLog) {\n" +
    "    setLogCopyDraft({\n" +
    "      ...log,\n" +
    '      id: "",\n' +
    "      date: today(),\n" +
    "      dishes: log.dishes.map((dish) => ({\n" +
    "        ...dish,\n" +
    "        actualIngredients: dish.actualIngredients?.map((ingredient) => ({ ...ingredient, id: createId() })),\n" +
    "      })),\n" +
    "    });\n" +
    "  }\n",
);

// Card view: replace the immediate-save Copy handler with the review flow.
const startMarker = "onClick={() => { const { id, ...copy } = log; void id; void saveAndRefreshLog(";
const endMarker = "<Copy size={13} />Copy</Button>";
const start = s.indexOf(startMarker);
if (start === -1 || s.indexOf(startMarker, start + 1) !== -1) throw new Error("Copy handler not found exactly once");
const end = s.indexOf(endMarker, start);
if (end === -1 || end - start > 900) throw new Error("Copy handler end not found");
s = s.slice(0, start) + "onClick={() => startCookingLogCopy(log)}>" + s.slice(end);

// Table view: add a Copy button between Edit and Archive.
replaceOnce(
  "<Pencil size={13} />Edit</Button><Button type=\"button\" size=\"sm\" variant=\"outline\" onClick={() => { if (window.confirm(`Move the cooking log for ${dateLabel(log.date)} to the archive?`)) void deleteAndRefreshLog(log).catch((caught: unknown) => setInventoryError(caught instanceof Error ? caught.message : \"Could not delete this cooking log.\")); }}><Archive size={13} />Archive</Button></div></td>",
  "<Pencil size={13} />Edit</Button><Button type=\"button\" size=\"sm\" variant=\"outline\" onClick={() => startCookingLogCopy(log)}><Copy size={13} />Copy</Button><Button type=\"button\" size=\"sm\" variant=\"outline\" onClick={() => { if (window.confirm(`Move the cooking log for ${dateLabel(log.date)} to the archive?`)) void deleteAndRefreshLog(log).catch((caught: unknown) => setInventoryError(caught instanceof Error ? caught.message : \"Could not delete this cooking log.\")); }}><Archive size={13} />Archive</Button></div></td>",
);

// Render the review modal after the editor modal.
const editorLineStart = s.indexOf('    {logEditor !== undefined && <CookingLogModal key={logEditor?.id ?? "new-cooking-log"}');
if (editorLineStart === -1) throw new Error("Editor modal line not found");
const editorLineEnd = s.indexOf("\n", editorLineStart);
s = s.slice(0, editorLineEnd) +
  "\n    {logCopyDraft && <CookingLogModal key={`copy-cooking-log-${logCopyDraft.date}`} initial={logCopyDraft} isCopy recipes={recipes} inventory={inventory} stockSaving={inventorySaving} onAddStock={addCookingStock} onClose={() => setLogCopyDraft(null)} onSave={(log) => saveAndRefreshLog(log)} />}" +
  s.slice(editorLineEnd);

fs.writeFileSync(file, s);
console.log("APPLIED");
fs.rmSync(new URL(import.meta.url), { force: true });
