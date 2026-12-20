// One-off task run by the claude-task workflow: applies the Forecasts wiring
// patch to src/App.tsx and the Phase 13 doc, then removes the patch and itself.
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";

const patch = "patches/forecast-app-wiring.patch";
execFileSync("git", ["apply", "--unidiff-zero", "--verbose", patch], { stdio: "inherit" });
rmSync(patch, { force: true });
rmSync("patches", { recursive: true, force: true });
rmSync(".claude-task/task.mjs", { force: true });
console.log("PATCH_APPLIED");
