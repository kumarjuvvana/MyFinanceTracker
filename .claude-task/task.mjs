import fs from 'node:fs';

const file = 'src/App.tsx';
let src = fs.readFileSync(file, 'utf8');
let failed = false;

function replaceOnce(from, to, label) {
  const count = src.split(from).length - 1;
  if (count !== 1) {
    console.log(`PATCH_FAIL ${label}: expected 1 match, found ${count}`);
    failed = true;
    return;
  }
  src = src.replace(from, () => to);
  console.log(`patched ${label}`);
}

function regexReplaceOnce(re, to, label) {
  const matches = src.match(new RegExp(re.source, 'g')) ?? [];
  if (matches.length !== 1) {
    console.log(`PATCH_FAIL ${label}: expected 1 match, found ${matches.length}`);
    failed = true;
    return;
  }
  src = src.replace(re, to);
  console.log(`patched ${label}`);
}

replaceOnce(
  'import { ACCENT_COLORS,',
  'import { MultiSelect, parseMultiFilter } from "./components/MultiSelect";\nimport { ACCENT_COLORS,',
  'import'
);
// The category and status state lines sit next to each other only in the reminders page.
regexReplaceOnce(
  /const \[categoryFilter, setCategoryFilter\] = useState\(\(\) => savedView\.categoryFilter \?\? "All categories"\);(\s*)const \[statusFilter, setStatusFilter\] = useState\(\(\) => savedView\.statusFilter \?\? "All reminders"\);/,
  'const [categoryFilter, setCategoryFilter] = useState<string[]>(() => parseMultiFilter(savedView.categoryFilter, "All categories"));$1const [statusFilter, setStatusFilter] = useState<string[]>(() => parseMultiFilter(savedView.statusFilter, "All reminders"));',
  'filter state'
);
replaceOnce(
  '.filter((reminder) => categoryFilter === "All categories" || (reminder.category || "General") === categoryFilter)',
  '.filter((reminder) => categoryFilter.length === 0 || categoryFilter.includes(reminder.category || "General"))',
  'category filter logic'
);
replaceOnce(
  '.filter((reminder) => statusFilter === "All reminders" || (statusFilter === "Completed" ? reminder.completed : !reminder.completed))',
  '.filter((reminder) => statusFilter.length === 0 || statusFilter.includes(reminder.completed ? "Completed" : "Pending"))',
  'status filter logic'
);
replaceOnce(
  'Number(statusFilter !== "All reminders") + Number(categoryFilter !== "All categories")',
  'Number(statusFilter.length > 0) + Number(categoryFilter.length > 0)',
  'active filter count'
);
// Clearing: the category and status resets are adjacent only in the reminders page.
regexReplaceOnce(
  /setCategoryFilter\("All categories"\);(\s*)setStatusFilter\("All reminders"\);/,
  'setCategoryFilter([]);$1setStatusFilter([]);',
  'clear filters'
);
replaceOnce(
  '<Field label="Status"><Select aria-label="Filter reminders by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(0); }}><option>All reminders</option><option>Pending</option><option>Completed</option></Select></Field>',
  '<Field label="Status"><MultiSelect ariaLabel="Filter reminders by status" allLabel="All reminders" options={["Pending", "Completed"]} value={statusFilter} onChange={(next) => { setStatusFilter(next); setPage(0); }} /></Field>',
  'status UI'
);
replaceOnce(
  '<Field label="Category"><Select aria-label="Filter reminders by category" value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); setPage(0); }}><option>All categories</option>{categories.map((entry) => <option key={entry}>{entry}</option>)}</Select></Field>',
  '<Field label="Category"><MultiSelect ariaLabel="Filter reminders by category" allLabel="All categories" options={categories} value={categoryFilter} onChange={(next) => { setCategoryFilter(next); setPage(0); }} /></Field>',
  'category UI'
);
replaceOnce(
  'settings={{ search, categoryFilter, statusFilter, sortOrder, groupBy, dateFrom, dateTo, pageSize: String(pageSize) }}',
  'settings={{ search, categoryFilter: categoryFilter.length ? categoryFilter.join("||") : "All categories", statusFilter: statusFilter.length ? statusFilter.join("||") : "All reminders", sortOrder, groupBy, dateFrom, dateTo, pageSize: String(pageSize) }}',
  'saved view settings'
);

if (failed) {
  console.log('PATCH_ABORTED (App.tsx left unchanged)');
} else {
  fs.writeFileSync(file, src);
  console.log('PATCH_OK');
}
