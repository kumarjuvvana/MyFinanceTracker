import fs from 'node:fs';

const FILE = 'src/components/VehiclesProfilePage.tsx';
const CSS = 'src/styles.css';
let s = fs.readFileSync(FILE, 'utf8');
let css = fs.readFileSync(CSS, 'utf8');
const fail = (m) => { console.log('PATCH_FAILED: ' + m); process.exit(0); };
const count = (hay, needle) => hay.split(needle).length - 1;

if (s.includes('TABLE_VIEW_HIDDEN_COLUMNS')) { console.log('ALREADY_APPLIED'); process.exit(0); }

// 1) Constants (hidden columns in table view, notes-like columns)
const anchor1 = 'type FleetModuleId =';
if (count(s, anchor1) !== 1) fail('anchor1 count ' + count(s, anchor1));
const consts = `// Table view only: these columns are left out to avoid sideways scrolling. They stay available in Grid, List, the record details and the filter/sort options.
const TABLE_VIEW_HIDDEN_COLUMNS: Partial<Record<VehicleProfileTableName, string[]>> = {
  services: ["payment_mode", "distance_since_last_service"],
};
const NOTES_COLUMN_NAMES = ["notes", "note", "remarks", "comments", "description"];
`;
s = s.replace(anchor1, () => consts + anchor1);

// 2) tableViewColumns, defined right before selectedSortColumn
const anchor2 = '  const selectedSortColumn = visibleRecordColumns.find(';
if (count(s, anchor2) !== 1) fail('anchor2 count ' + count(s, anchor2));
const defs = `  const hiddenInTableView = activeTableData ? TABLE_VIEW_HIDDEN_COLUMNS[activeTableData.name] ?? [] : [];
  const tableViewColumns = (() => {
    const kept = visibleRecordColumns.filter((column) => !hiddenInTableView.includes(column.name.toLocaleLowerCase()));
    return kept.length ? kept : visibleRecordColumns;
  })();
`;
s = s.replace(anchor2, () => defs + anchor2);

// 3) Table header
const th = '<thead><tr>{visibleRecordColumns.map((column) => <th key={column.name}>{columnLabel(column.name)}</th>)}';
if (count(s, th) !== 1) fail('header count ' + count(s, th));
s = s.replace(th, () => '<thead><tr>{tableViewColumns.map((column) => <th key={column.name}>{columnLabel(column.name)}</th>)}');

// 4) Table cells: clamp long notes to 3 lines (full text in the title tooltip and the View dialog)
const td = '{visibleRecordColumns.map((column) => <td key={column.name}>{displayFleetTableValue(row, column, vehicles, activeTableData.name)}</td>)}';
if (count(s, td) !== 1) fail('cell count ' + count(s, td));
const tdNew = '{tableViewColumns.map((column) => { const text = displayFleetTableValue(row, column, vehicles, activeTableData.name); return NOTES_COLUMN_NAMES.includes(column.name.toLocaleLowerCase()) ? <td key={column.name} className="fleet-notes-cell"><div className="fleet-notes-clamp" title={text}>{text}</div></td> : <td key={column.name}>{text}</td>; })}';
s = s.replace(td, () => tdNew);

// 5) CSS
const cssAdd = `
/* Fleet data tables: fit without sideways scrolling; long notes clamp to 3 lines (full text in View) */
.rider-fleet-table-wrap{overflow-x:auto}
.rider-fleet-table th,.rider-fleet-table td{padding-left:12px;padding-right:12px}
.rider-fleet-table td.fleet-notes-cell{min-width:210px;max-width:340px}
.fleet-notes-clamp{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;line-height:1.45;overflow-wrap:anywhere}
.rider-fleet-table .rider-fleet-record-actions{flex-wrap:nowrap}
`;
if (!css.includes('.fleet-notes-clamp')) css += cssAdd;

fs.writeFileSync(FILE, s);
fs.writeFileSync(CSS, css);
console.log('PATCH_APPLIED: notes clamp + services table columns trimmed + css appended');
