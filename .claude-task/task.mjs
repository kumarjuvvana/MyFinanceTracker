import { readFileSync, writeFileSync, rmSync } from "node:fs";
const f = "src/lib/data.ts";
const s = readFileSync(f, "utf8");
const a = 'import { repairTaskParents } from "./taskTree";';
if (s.split(a).length === 2) {
  writeFileSync(f, s.replace(a, 'import { repairTaskParents } from "./taskTree.js";'));
  console.log("PATCH_OK");
} else console.log("PATCH_FAILED");
rmSync(".claude-task/task.mjs", { force: true });
