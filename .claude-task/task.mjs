import fs from 'node:fs';

const FILE = 'src/components/VehiclesProfilePage.tsx';
const CSS = 'src/styles.css';
let s = fs.readFileSync(FILE, 'utf8');
let css = fs.readFileSync(CSS, 'utf8');
const fail = (m) => { console.log('PATCH_FAILED: ' + m); process.exit(0); };
const count = (hay, needle) => hay.split(needle).length - 1;

if (s.includes('<FleetPager')) { console.log('ALREADY_APPLIED'); process.exit(0); }

// 1) import
const importAnchor = 'import { MultiSelect, parseMultiFilter } from "./MultiSelect";';
if (count(s, importAnchor) !== 1) fail('import anchor ' + count(s, importAnchor));
s = s.replace(importAnchor, () => importAnchor + '\nimport { FleetPager } from "./FleetPager";');

// 2) replace both pagination blocks (generic table view and vehicle registry)
const marker = '<div className="database-pagination vehicle-profile-pagination">';
const starts = [];
for (let from = 0; ;) { const i = s.indexOf(marker, from); if (i < 0) break; starts.push(i); from = i + marker.length; }
if (starts.length !== 2) fail('expected 2 pagination blocks, found ' + starts.length);
const NEXT = 'Next</Button>';
for (const start of starts.reverse()) {
  const n = s.indexOf(NEXT, start);
  if (n < 0) fail('Next button not found');
  const afterNext = n + NEXT.length;
  const tail = /^\s*<\/div>\s*<\/div>/.exec(s.slice(afterNext));
  if (!tail) fail('unexpected pagination block ending');
  const end = afterNext + tail[0].length;
  const block = s.slice(start, end);
  let replacement;
  if (block.includes('activeTableData.totalRows')) {
    replacement = '<FleetPager label={TABLE_LABELS[activeTableData.name]} total={sortedRows.length} totalAll={activeTableData.totalRows} first={firstVisibleRow} last={lastVisibleRow} page={currentPage} pageCount={pageCount} pageSize={pageSize} onPage={setPage} onPageSize={(size) => { setPageSize(size); setPage(0); }} />';
  } else if (block.includes('table.totalRows')) {
    replacement = '<FleetPager label="Vehicles" total={totalRows} totalAll={table.totalRows} first={firstVisibleRow} last={lastVisibleRow} page={page} pageCount={pageCount} pageSize={pageSize} onPage={onPageChange} onPageSize={onPageSizeChange} />';
  } else fail('unknown pagination block');
  s = s.slice(0, start) + replacement + s.slice(end);
}

// 3) CSS: pager + toolbar + design polish shared by every Fleet tab
const cssAdd = `
/* ===== Fleet Management: navigation and design polish ===== */
/* Pager */
.fleet-pager{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px 18px;margin-top:14px;padding-top:12px;border-top:1px solid var(--fleet-line,#eef0ec)}
.fleet-pager-info{color:var(--fleet-muted,#858d83);font-size:11px}
.fleet-pager-info strong{color:var(--fleet-ink,inherit);font-weight:650}
.fleet-pager-controls{display:flex;align-items:center;flex-wrap:wrap;gap:12px 16px}
.fleet-pager-size{display:flex;align-items:center;gap:7px;color:var(--fleet-muted,#858d83);font-size:11px}
.fleet-pager-size select{width:72px;height:32px;padding:0 8px;font-size:11px}
.fleet-pager-buttons{display:flex;align-items:center;gap:4px}
.fleet-pager-btn{display:inline-grid;place-items:center;min-width:32px;height:32px;padding:0 8px;border:1px solid var(--fleet-line,#e4eae2);border-radius:8px;background:transparent;color:var(--fleet-ink,inherit);font-size:11px;font-weight:650;cursor:pointer;transition:border-color .15s,color .15s,background .15s}
.fleet-pager-btn:hover:not(:disabled){border-color:var(--fleet-teal,#0f766e);color:var(--fleet-teal,#0f766e)}
.fleet-pager-btn:focus-visible{outline:2px solid var(--fleet-teal,#0f766e);outline-offset:2px}
.fleet-pager-btn:disabled{opacity:.38;cursor:not-allowed}
.fleet-pager-btn.is-current{border-color:var(--fleet-teal,#0f766e);background:var(--fleet-teal,#0f766e);color:#fff}
.fleet-pager-gap{padding:0 3px;color:var(--fleet-muted,#858d83)}
.app-shell.dark .fleet-pager-btn.is-current,.app-shell.design-modern-dark .fleet-pager-btn.is-current,.app-shell.design-premium-fintech .fleet-pager-btn.is-current{color:#042f2e}
@media(max-width:640px){.fleet-pager{flex-direction:column;align-items:stretch}.fleet-pager-controls{justify-content:space-between}.fleet-pager-buttons{flex-wrap:wrap}}

/* Toolbar: keep search, filters, view switch and count on one row on wide screens */
@media(min-width:1101px){
  .rider-fleet-toolbar>.search-wrap{flex:1 1 220px;min-width:170px}
  .rider-fleet-toolbar>.badge,.vehicle-profile-table-toolbar>.badge{flex:none;margin-left:auto}
}

/* Tables: header stays visible while scrolling, subtle row banding */
.rider-fleet-table-wrap{max-height:min(75vh,720px);overflow:auto}
.rider-fleet-table thead th{position:sticky;top:0;z-index:2}
.rider-fleet-table tbody tr:nth-child(even):not(:hover){background:color-mix(in srgb,var(--fleet-ink,#101c28) 2.5%,transparent)}
.rider-fleet-table tbody tr{transition:background .12s}

/* Navigation: hover and keyboard focus */
.rider-fleet-primary-nav .button{transition:background .15s,border-color .15s,color .15s}
.rider-fleet-primary-nav .button:not(.button-primary):hover{border-color:color-mix(in srgb,var(--fleet-teal,#0f766e) 40%,transparent);background:color-mix(in srgb,var(--fleet-teal,#0f766e) 10%,var(--fleet-card,transparent))}
.rider-fleet-primary-nav .button:focus-visible,.rider-fleet-secondary-nav .button:focus-visible{outline:2px solid var(--fleet-teal,#0f766e);outline-offset:2px}
.rider-fleet-secondary-nav .button:not(.is-current):hover{background:color-mix(in srgb,var(--fleet-teal,#0f766e) 8%,transparent);color:var(--fleet-ink,inherit)}

/* Cards: KPI accent and consistent hover on every card style */
.rider-fleet-kpis>.card{border-top:3px solid color-mix(in srgb,var(--fleet-teal,#0f766e) 60%,transparent);transition:transform .16s,box-shadow .16s}
.rider-fleet-kpis>.card:hover{transform:translateY(-2px);box-shadow:0 10px 24px #101c2812}
.rider-fleet-data-grid>.database-row,.rider-fleet-data-list-row,.rider-fleet-compact-row{transition:border-color .16s,box-shadow .16s,transform .16s}
.rider-fleet-data-grid>.database-row:hover,.rider-fleet-data-list-row:hover,.rider-fleet-compact-row:hover{border-color:#8ccfc6;box-shadow:0 8px 20px #101c2810}
.rider-fleet-data-grid>.database-row:hover{transform:translateY(-2px)}
`;
if (!css.includes('.fleet-pager{')) css += cssAdd;

fs.writeFileSync(FILE, s);
fs.writeFileSync(CSS, css);
console.log('PATCH_APPLIED: FleetPager in registry and all fleet tables, design polish CSS appended');
