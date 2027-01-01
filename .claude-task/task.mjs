import { execSync } from "node:child_process";
import { writeFileSync, rmSync } from "node:fs";
let ok = true;
try { execSync("git apply --whitespace=nowarn .claude-task/patch.diff", { stdio: "pipe" }); } catch (e) { ok = false; console.log(String(e.stderr || e)); }
console.log(ok ? "PATCH_OK" : "PATCH_FAILED");
rmSync(".claude-task/patch.diff", { force: true });
rmSync(".claude-task/task.mjs", { force: true });
