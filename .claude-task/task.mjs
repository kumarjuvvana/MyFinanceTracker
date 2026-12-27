import { execSync } from "node:child_process";
import { unlinkSync } from "node:fs";
try {
  execSync("git apply --whitespace=nowarn .claude-task/patch.diff", { stdio: "inherit" });
  console.log("PATCH_OK");
} catch (e) {
  console.log("PATCH_FAILED", String(e.message).slice(0, 300));
}
for (const f of [".claude-task/patch.diff", ".claude-task/task.mjs"]) { try { unlinkSync(f); } catch {} }
