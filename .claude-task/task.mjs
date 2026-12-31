import { readFileSync, writeFileSync, rmSync } from "node:fs";
const f = "src/App.tsx";
let s = readFileSync(f, "utf8");
const rem = '{linkedRemindersOf(record.id).length > 0 && <div className="table-secondary">Reminder: {linkedRemindersOf(record.id).map((entry) => entry.title).join(", ")}</div>}';
const a = "</div></div>" + rem + '</td><td data-label="Area">';
const b = rem + "</div></div></td>" + '<td data-label="Area">';
if (s.split(a).length === 2) {
  s = s.replace(a, () => b);
  writeFileSync(f, s);
  const c = "src/styles.css";
  const css = readFileSync(c, "utf8");
  writeFileSync(c, css.replace(/\n*$/, "\n") + "/* Tasks table: no empty toggle gap when no task has sub-tasks */\n.issues-table tbody:not(:has(.task-toggle)) .task-toggle-spacer{display:none}\n.issues-table .task-title-cell>div{min-width:0}\n");
  console.log("PATCH_OK");
} else console.log("PATCH_FAILED");
rmSync(".claude-task/task.mjs", { force: true });
