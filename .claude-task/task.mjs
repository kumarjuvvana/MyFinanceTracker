import { readFileSync, writeFileSync, rmSync } from "node:fs";
const f = "src/App.tsx";
const s = readFileSync(f, "utf8");
const a = ' className="issue-edit-modal" inline={Boolean(initial)}>';
if (s.split(a).length === 2) {
  writeFileSync(f, s.replace(a, ' className="issue-edit-modal">'));
  console.log("PATCH_OK");
} else console.log("PATCH_FAILED");
rmSync(".claude-task/task.mjs", { force: true });
