import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
const run = (c) => console.log(execSync(c, { encoding: "utf8", stdio: "pipe" }));
try {
  run("git apply --unidiff-zero .claude-task/legacy.patch");
  console.log("PATCH_OK");
} catch (e) { console.log("PATCH_FAILED", e.message); }
rmSync(".claude-task/legacy.patch", { force: true });
rmSync(".claude-task/task.mjs", { force: true });
