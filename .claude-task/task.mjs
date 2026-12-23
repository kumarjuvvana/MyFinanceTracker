import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const MESSAGE = "Vehicles module: smart record cards for the Grid view, fluid card grids";
const BRANCH = "claude/vehicles-grid";
const run = (command) => execSync(command, { stdio: "inherit" });

// Work in a fresh copy of the latest main, so the edit is checked against what is really live.
const deployDir = path.resolve(process.cwd(), "..", "deploy-main");
run("git fetch origin main");
run(`git fetch origin +refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}`);
run(`git worktree add --detach "${deployDir}" origin/main`);
process.chdir(deployDir);
run(`git checkout origin/${BRANCH} -- src/components/FleetRecordCard.tsx`);

const file = "src/components/VehiclesProfilePage.tsx";
let s = fs.readFileSync(file, "utf8");

function replaceOnce(from, to) {
  const first = s.indexOf(from);
  if (first === -1 || s.indexOf(from, first + 1) !== -1) throw new Error("Anchor not found exactly once: " + from.slice(0, 90));
  s = s.slice(0, first) + to + s.slice(first + from.length);
}

// 1. Import the card.
replaceOnce(
  'import { Badge, Button, Card, DateInput, EmptyState, Field, FilterDrawer, Input, RecordViewToggle, Select, useSavedScreenView } from "./ui";',
  'import { Badge, Button, Card, DateInput, EmptyState, Field, FilterDrawer, Input, RecordViewToggle, Select, useSavedScreenView } from "./ui";\nimport { FleetRecordCard, buildFleetRecordCard } from "./FleetRecordCard";',
);

// 2. Replace the raw column dump with a smart record card, keeping the exact same row actions.
const startMarker = ': <div className="rider-fleet-data-grid">{pageRows.map((row) => <article className="database-row" key={String(row.id)}>';
const endMarker = '</article>)}</div>\n            : <EmptyState icon={<Database size={18} />} title={searchTerm || fieldFilter';
const start = s.indexOf(startMarker);
const end = s.indexOf(endMarker);
if (start === -1 || end === -1 || end < start || s.indexOf(startMarker, start + 1) !== -1) throw new Error("Generic grid markers not found exactly once");
const oldBlock = s.slice(start, end);
const actionsStart = oldBlock.indexOf("<VehicleRecordActions");
const actionsEnd = oldBlock.indexOf("/>", oldBlock.indexOf("onDelete=", actionsStart)) + 2;
if (actionsStart === -1 || actionsEnd < actionsStart) throw new Error("Row actions not found in the generic grid");
const actions = oldBlock.slice(actionsStart, actionsEnd);
const open = (actions.match(/\{/g) ?? []).length;
const close = (actions.match(/\}/g) ?? []).length;
if (open !== close || !actions.endsWith("/>") || actions.length > 1500) throw new Error("Row actions block looks incomplete");

const replacement =
  ': <div className="rider-fleet-data-grid rider-fleet-record-grid">{pageRows.map((row) => <FleetRecordCard key={String(row.id)} table={activeTableData.name} title={profileRecordTitle(activeTableData.name, row, vehicles)} model={buildFleetRecordCard(visibleRecordColumns, (column) => displayFleetTableValue(row, column, vehicles, activeTableData.name), columnLabel, activeTableData.columns.filter(isTechnicalTimestampColumn).map((column) => ({ ...column })))} actions={' + actions + '} />)}</div>\n            : <EmptyState icon={<Database size={18} />} title={searchTerm || fieldFilter';
s = s.slice(0, start) + replacement + s.slice(end + endMarker.length);
fs.writeFileSync(file, s);

// 3. Styles.
const css = `
/* Vehicles module: smart record cards for the Grid view, fluid grids, easier-to-read card text */
.rider-fleet-vehicle-grid,.rider-fleet-record-grid{grid-template-columns:repeat(auto-fill,minmax(270px,1fr))}
.rider-fleet-vehicle-metadata span,.rider-fleet-vehicle-extras span{font-size:10.5px}
.rider-fleet-vehicle-metadata strong,.rider-fleet-vehicle-extras strong{font-size:12px}
.fleet-record-card{--fleet-accent:#0f9d8f;display:flex;flex-direction:column;gap:10px;min-width:0;padding:14px;border:1px solid var(--fleet-line);border-top:3px solid var(--fleet-accent);border-radius:13px;background:var(--fleet-card);box-shadow:0 5px 16px #101c2808;transition:border-color .16s,box-shadow .16s,transform .16s}
.fleet-record-card:hover{transform:translateY(-2px);box-shadow:0 10px 24px #101c2812}
.fleet-record-head{display:flex;align-items:flex-start;gap:10px;min-width:0}
.fleet-record-mark{display:grid;place-items:center;flex:none;width:36px;height:36px;border-radius:10px;background:color-mix(in srgb,var(--fleet-accent) 14%,transparent);color:var(--fleet-accent)}
.fleet-record-title{display:grid;gap:2px;min-width:0;flex:1}
.fleet-record-title h3{margin:0;font-size:13.5px;line-height:1.3;overflow-wrap:anywhere}
.fleet-record-title span{color:var(--fleet-muted);font-size:11.5px}
.fleet-record-amount{display:inline-flex;align-items:center;gap:3px;flex:none;padding:3px 8px;border-radius:999px;background:color-mix(in srgb,var(--fleet-accent) 12%,transparent);color:var(--fleet-accent);font-size:12.5px;white-space:nowrap}
.fleet-record-chips{display:flex;flex-wrap:wrap;gap:6px}
.fleet-record-chip{padding:2px 8px;border:1px solid var(--fleet-line);border-radius:999px;color:var(--fleet-muted);font-size:11px}
.fleet-record-tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 12px;margin:0}
.fleet-record-tiles>div{display:grid;gap:2px;min-width:0}
.fleet-record-tiles dt{color:var(--fleet-muted);font-size:10.5px}
.fleet-record-tiles dd{margin:0;color:var(--fleet-ink);font-size:12px;line-height:1.4;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.fleet-record-more,.fleet-record-card .fleet-technical-details{border-top:1px solid var(--fleet-line);padding-top:8px}
.fleet-record-more summary,.fleet-record-card .fleet-technical-details summary{cursor:pointer;color:var(--fleet-muted);font-size:11.5px;font-weight:600}
.fleet-record-more[open] summary{margin-bottom:8px}
.fleet-record-footer{display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-top:auto;padding-top:8px;border-top:1px solid var(--fleet-line)}
.app-shell.dark .fleet-record-card,.app-shell.design-modern-dark .fleet-record-card,.app-shell.design-premium-fintech .fleet-record-card{border-color:var(--fleet-line);border-top-color:var(--fleet-accent);background:var(--fleet-card)}
`;
const styles = fs.readFileSync("src/styles.css", "utf8");
fs.writeFileSync("src/styles.css", styles.replace(/\s*$/, "\n") + css);

// Verify before anything is pushed. Any failure here throws and nothing reaches main.
run("npm ci");
run("npx tsc -b");
run("npx vite build");

run('git config user.name "github-actions"');
run('git config user.email "actions@github.com"');
run("git add src");
run(`git commit -m "${MESSAGE}"`);
run("git push origin HEAD:main");
console.log("PUSHED_TO_MAIN " + execSync("git rev-parse HEAD").toString().trim());
