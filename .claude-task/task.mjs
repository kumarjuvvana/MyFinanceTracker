import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";

execFileSync("python3", [".claude-task/edit.py"], { stdio: "inherit" });
for (const file of ["src/App.tsx", "src/styles.css", "src/components/PaginationControls.tsx"]) {
  console.log(file, createHash("sha256").update(readFileSync(file)).digest("hex"));
}
rmSync(".claude-task/edit.py", { force: true });
rmSync(".claude-task/task.mjs", { force: true });
console.log("TASK_OK");
