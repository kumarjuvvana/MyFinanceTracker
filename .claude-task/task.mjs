// Patch main: keep the AI Tools search + filter controls on one aligned row. CSS only; no database changes.
// Runs inside the claude-task workflow. Builds main with the change first and pushes only if the build passes.
import fs from "node:fs";
import { execSync } from "node:child_process";

const sh = (command) => execSync(command, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const say = (text) => console.log(text);

const CSS_PATH = "src/components/AiToolsDevelopmentPage.css";
const MARKER = "/* Inline toolbar controls */";
const ADDITION = [
  MARKER,
  "/* Same height for search, dropdowns, multi-select and checkbox so the row lines up */",
  ".ai-registry-toolbar .search-wrap input,.ai-registry-toolbar-actions select,.ai-registry-toolbar-actions .ms-trigger{height:34px;min-height:0;box-sizing:border-box}",
  ".ai-registry-toolbar-actions .ms-trigger{padding-top:0;padding-bottom:0}",
  ".ai-registry-toolbar-actions .ms-root{flex:none}",
  ".ai-registry-toolbar-actions>.field-wrap{align-items:center}",
  ".ai-registry-hide-limit{min-height:34px}",
  "@media(min-width:761px){",
  "  .ai-registry-toolbar{flex-wrap:wrap;align-items:center;gap:8px 12px}",
  "  .ai-registry-toolbar>.search-wrap{flex:1 1 190px;min-width:160px;max-width:300px}",
  "  .ai-registry-toolbar-actions{flex:1 1 auto;flex-wrap:wrap;justify-content:flex-start;gap:8px 12px;margin-left:0;width:auto}",
  "  .ai-registry-toolbar-actions>.field-wrap{flex:none;min-width:0}",
  "  .ai-registry-toolbar-actions select{width:auto;min-width:0;max-width:158px;text-overflow:ellipsis}",
  "  .ai-registry-toolbar-actions .ms-trigger{width:auto;min-width:120px;max-width:170px}",
  "  .ai-registry-toolbar-actions>span{flex:none;margin-left:auto;font-size:11px}",
  "}",
].join("\n");

const branch = sh("git rev-parse --abbrev-ref HEAD").trim();
say(`Working branch: ${branch}`);

try {
  sh("git fetch origin main");
  sh("git checkout -f -B main origin/main");
  const css = fs.readFileSync(CSS_PATH, "utf8");
  if (css.includes(MARKER)) {
    say("main already has this change; nothing to do.");
  } else {
    fs.appendFileSync(CSS_PATH, `\n${ADDITION}\n`);
    say("Appended toolbar CSS to main's stylesheet.");
    execSync("npm ci --no-audit --no-fund && npm run build", { stdio: "inherit" });
    say("BUILD_OK on main with the change.");
    sh("git config user.name github-actions");
    sh("git config user.email actions@github.com");
    sh(`git add ${CSS_PATH}`);
    sh('git commit -m "style(ai-tools): keep search and filter controls on one aligned row"');
    sh("git push origin main");
    say("PUSHED to main.");
  }
} catch (error) {
  say(`FAILED: ${error.stderr || error.message}`);
} finally {
  try {
    sh(`git checkout -f ${branch}`);
  } catch (error) {
    say(`Could not return to ${branch}: ${error.message}`);
  }
}
