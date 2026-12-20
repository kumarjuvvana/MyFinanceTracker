import { appendFileSync, readFileSync, rmSync } from "node:fs";
try {
  appendFileSync("src/styles.css", readFileSync(".claude-task/sidebar.css", "utf8"));
  console.log("APPEND_OK");
} catch (e) { console.log("APPEND_FAILED", e.message); }
rmSync(".claude-task/sidebar.css", { force: true });
rmSync(".claude-task/task.mjs", { force: true });
