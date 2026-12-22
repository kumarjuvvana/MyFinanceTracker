import { readFileSync, writeFileSync, rmSync } from "node:fs";
const f = "src/lib/data.ts";
const a = "? [...new Set(data.favoritePages.map((page) => LEGACY_PAGE_NAMES[page] ?? page))]";
const b = "? [...new Set(data.favoritePages.map((page) => (LEGACY_PAGE_NAMES[page] ?? page) as Page))]";
const s = readFileSync(f, "utf8");
if (s.split(a).length === 2) { writeFileSync(f, s.replace(a, b)); console.log("PATCH_OK"); } else { console.log("PATCH_FAILED"); }
rmSync(".claude-task/task.mjs", { force: true });
