import { readFileSync, writeFileSync, rmSync } from "node:fs";
const f = "api/data.ts";
let s = readFileSync(f, "utf8");
const pairs = [["rpc/load_daybook_data_with_issue_options", "rpc/load_daybook_data_with_career_links"], ["rpc/save_daybook_data_with_issue_options", "rpc/save_daybook_data_with_career_links"]];
let ok = true;
for (const [a, b] of pairs) { if (s.split(a).length === 2) s = s.replace(a, b); else ok = false; }
if (ok) { writeFileSync(f, s); console.log("PATCH_OK"); } else { console.log("PATCH_FAILED"); }
rmSync(".claude-task/task.mjs", { force: true });
