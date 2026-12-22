import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const MESSAGE = "Morning exercise: view-specific layouts, day paging, compact toolbar";
const run = (command) => execSync(command, { stdio: "inherit" });

// Work in a fresh copy of the latest main, so the edit is checked against what is really live.
const deployDir = path.resolve(process.cwd(), "..", "deploy-main");
run("git fetch origin main");
run(`git worktree add --detach "${deployDir}" origin/main`);
process.chdir(deployDir);

const file = "src/App.tsx";
let s = fs.readFileSync(file, "utf8");

function replaceOnce(from, to) {
  const first = s.indexOf(from);
  if (first === -1 || s.indexOf(from, first + 1) !== -1) throw new Error("Anchor not found exactly once: " + from.slice(0, 90));
  s = s.slice(0, first) + to + s.slice(first + from.length);
}

// 1. Paging by day, with a page size that suits the selected view.
replaceOnce(
  "  function renderExerciseDayCards(entries: MorningExerciseLog[]) {",
  [
    "  // Paging is by day. Table days are tall so fewer fit; grid cards are small so more fit.",
    '  const exerciseDaysPerPage = view === "grid" ? 12 : view === "list" ? 10 : 5;',
    "  const [exercisePage, setExercisePage] = useState(0);",
    "  useEffect(() => { setExercisePage(0); }, [search, activityFilter, daypartFilter, intensityFilter, dateFrom, dateTo, groupBy, view]);",
    "  const exercisePageCount = Math.max(1, Math.ceil(visibleDayGroups.length / exerciseDaysPerPage));",
    "  const currentExercisePage = Math.min(exercisePage, exercisePageCount - 1);",
    "  const pagedDayGroups = visibleDayGroups.slice(currentExercisePage * exerciseDaysPerPage, (currentExercisePage + 1) * exerciseDaysPerPage);",
    "  const pagedLogs = pagedDayGroups.flatMap((group) => group.logs);",
    "  const pagedRecordGroups = exerciseRecordGroups.map((group) => ({ ...group, logs: group.logs.filter((log) => pagedLogs.includes(log)) })).filter((group) => group.logs.length > 0);",
    "  function renderExerciseDayCards(entries: MorningExerciseLog[]) {",
  ].join("\n"),
);

// 2. Different layouts per view: table keeps the table, list/grid use compact rows.
replaceOnce(
  '      <div className="table-card"><table className="data-table mobile-card-table">\n        <thead><tr><th>Session</th><th>Activity</th><th>Duration / count</th>',
  [
    '      {view !== "table" ? <ul className="exercise-compact-list">{dayLogs.map((log) => <li className="exercise-compact-row" key={log.id}>',
    '        <span className={`exercise-dot${log.status === "partial" ? " is-partial" : ""}`} aria-hidden="true" />',
    '        <div className="exercise-compact-main"><span className="exercise-compact-activity">{log.activity}</span><span className="exercise-compact-meta">{[log.daypart ?? "Morning", log.time ?? "", log.durationMinutes !== null ? `${log.durationMinutes} min` : "", log.count != null ? `${log.count} reps` : "", log.intensity].filter(Boolean).join(" · ")}{log.status === "partial" ? " · Partial" : ""}</span>{(log.notes || log.discomfortNotes) && <span className="exercise-compact-notes"><LinkifiedText>{[log.notes, log.discomfortNotes].filter(Boolean).join(" · ")}</LinkifiedText></span>}</div>',
    '        <button type="button" className="icon-button" aria-label={`Archive ${log.activity} exercise on ${log.date}`} title="Archive" onClick={() => archiveLog(log)}><Archive size={14} /></button>',
    '      </li>)}</ul> : <div className="table-card"><table className="data-table mobile-card-table">',
    '        <thead><tr><th>Session</th><th>Activity</th><th>Duration / count</th>',
  ].join("\n"),
);
replaceOnce(
  "      </table></div>\n    </Card>)}</div>;\n  }\n",
  "      </table></div>}\n    </Card>)}</div>;\n  }\n",
);

// 3. Render only the current page of days.
replaceOnce("<DateGroupedRecords items={visibleDayGroups} getDate={(group) => group.date}", "<DateGroupedRecords items={pagedDayGroups} getDate={(group) => group.date}");
replaceOnce("renderExerciseDayCards(visibleLogs)", "renderExerciseDayCards(pagedLogs)");
replaceOnce("{exerciseRecordGroups.map((group) => <section key={group.title}>", "{pagedRecordGroups.map((group) => <section key={group.title}>");
replaceOnce(
  '    {!visibleLogs.length && <Card><EmptyState icon={<Dumbbell size={18} />} title={logs.length ? "No matching exercise sessions"',
  '    {visibleDayGroups.length > exerciseDaysPerPage && <ReportPagination className="exercise-days-pager" count={visibleDayGroups.length} page={currentExercisePage} pageSize={exerciseDaysPerPage} onPageChange={(next) => { setExercisePage(next); document.getElementById("exercise-records-top")?.scrollIntoView({ behavior: "smooth", block: "start" }); }} />}\n' +
    '    {!visibleLogs.length && <Card><EmptyState icon={<Dumbbell size={18} />} title={logs.length ? "No matching exercise sessions"',
);

// 4. Compact one-line toolbar (same style as Notes & reminders).
replaceOnce(
  '<div className="toolbar filter-toolbar">\n      <div className="search-wrap"><Search size={15} /><Input aria-label="Search exercise logs"',
  '<div id="exercise-records-top" className="toolbar filter-toolbar reminder-filter-toolbar compact-wrap-toolbar">\n      <div className="search-wrap"><Search size={15} /><Input aria-label="Search exercise logs"',
);

fs.writeFileSync(file, s);

// 5. Styles.
const css = `
/* Morning exercise: compact toolbar, compact list/grid rows, tighter summary cards */
.reminder-filter-toolbar.compact-wrap-toolbar{flex-wrap:wrap!important}
.reminder-filter-toolbar.compact-wrap-toolbar>.search-wrap{flex:1 1 200px;min-width:160px;max-width:320px}
.reminder-filter-toolbar.compact-wrap-toolbar .ms-root{min-width:104px;max-width:170px}
.exercise-summary-grid>*{padding:10px 14px!important;min-height:0!important;gap:2px!important}
.exercise-summary-grid>* strong{font-size:20px!important;line-height:1.2}
.exercise-summary-grid>* span{font-size:11px}
.exercise-compact-list{list-style:none;margin:0;padding:0;display:grid}
.exercise-compact-row{display:flex;align-items:flex-start;gap:10px;padding:8px 4px;border-top:1px solid var(--panel-line,#e8ece6)}
.exercise-compact-row:first-child{border-top:0}
.exercise-dot{flex:none;width:9px;height:9px;margin-top:5px;border-radius:50%;background:#2f9e63}
.exercise-dot.is-partial{background:#d97706}
.exercise-compact-main{display:grid;gap:1px;min-width:0;flex:1}
.exercise-compact-activity{font-size:13px;font-weight:600}
.exercise-compact-meta,.exercise-compact-notes{font-size:11.5px;color:#6b756c;overflow-wrap:anywhere}
.exercise-day-list.record-grid-layout .exercise-compact-notes{display:none}
.exercise-day-list.record-grid-layout .exercise-day-head{flex-wrap:wrap;gap:6px}
.exercise-day-list.record-grid-layout .exercise-day-head h2{font-size:14px}
.exercise-day-list.record-grid-layout .exercise-day-head .button{height:28px;padding:0 8px;font-size:11px}
.exercise-days-pager .modern-pager-range::after{content:" days"}
.app-shell.dark .exercise-compact-row{border-color:#2f3a33}
.app-shell.dark .exercise-compact-meta,.app-shell.dark .exercise-compact-notes{color:#9fb0a3}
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
