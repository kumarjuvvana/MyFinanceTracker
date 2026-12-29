import { execSync } from "node:child_process";
import { existsSync, rmSync, appendFileSync, writeFileSync } from "node:fs";
writeFileSync(".claude-task/output.txt", "");
const out = (line) => appendFileSync(".claude-task/output.txt", line + "\n");
try {
  execSync("git apply --whitespace=nowarn .claude-task/patch.diff", { stdio: "pipe" });
  out("PATCH_OK");
} catch (error) {
  out("PATCH_FAILED " + String(error.stderr ?? error.message).slice(0, 1500));
}
for (const file of [".claude-task/patch.diff", ".claude-task/task.mjs"]) if (existsSync(file)) rmSync(file);
