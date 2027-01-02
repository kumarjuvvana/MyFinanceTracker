import { execSync } from "node:child_process";
import { appendFileSync, rmSync } from "node:fs";
try {
  execSync("git apply --whitespace=nowarn .claude-task/patch.diff", { stdio: "inherit" });
  appendFileSync(".claude-task/output.txt", "PATCH_OK\n");
} catch (error) {
  appendFileSync(".claude-task/output.txt", `PATCH_FAILED ${error}\n`);
}
rmSync(".claude-task/patch.diff", { force: true });
rmSync(".claude-task/task.mjs", { force: true });
