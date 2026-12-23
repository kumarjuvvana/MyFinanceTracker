import fs from 'node:fs';

const FILE = 'src/components/VehiclesProfilePage.tsx';
const CSS = 'src/styles.css';
let s = fs.readFileSync(FILE, 'utf8');
let css = fs.readFileSync(CSS, 'utf8');
const fail = (m) => { console.log('PATCH_FAILED: ' + m); process.exit(0); };
const count = (hay, needle) => hay.split(needle).length - 1;

if (s.includes('rider-fleet-inline-field')) { console.log('ALREADY_APPLIED'); process.exit(0); }

// 1) Vehicle registry toolbar
const reg1 = '<Field label="Vehicle name"><Select value={relatedVehicleId} onChange={(event) => onRelatedVehicleChange(event.target.value)}>';
const reg1New = '<div className="rider-fleet-inline-field"><span>Vehicle name</span><Select aria-label="Vehicle name" value={relatedVehicleId} onChange={(event) => onRelatedVehicleChange(event.target.value)}>';
const reg2 = '</option>)}</Select></Field>\n        <FilterDrawer activeCount={activeFilterCount} label="Advanced filters"';
const reg2New = '</option>)}</Select></div>\n        <FilterDrawer activeCount={activeFilterCount} label="Advanced filters"';
if (count(s, reg1) !== 1) fail('registry opening count ' + count(s, reg1));
if (count(s, reg2) !== 1) fail('registry closing count ' + count(s, reg2));
s = s.replace(reg1, () => reg1New).replace(reg2, () => reg2New);

// 2) Other fleet tables toolbar (same label)
const tbl1 = '<Field label="Vehicle name"><Select value={relatedVehicleId} onChange={(event) => { setRelatedVehicleId(event.target.value); setPage(0); }}>';
const tbl1New = '<div className="rider-fleet-inline-field"><span>Vehicle name</span><Select aria-label="Vehicle name" value={relatedVehicleId} onChange={(event) => { setRelatedVehicleId(event.target.value); setPage(0); }}>';
const tbl2 = '</option>)}</Select></Field>}\n            <FilterDrawer activeCount={activeFilterCount} label={`Filter and sort ${TABLE_LABELS[activeTableData.name]}`}';
const tbl2New = '</option>)}</Select></div>}\n            <FilterDrawer activeCount={activeFilterCount} label={`Filter and sort ${TABLE_LABELS[activeTableData.name]}`}';
if (count(s, tbl1) !== 1) fail('table opening count ' + count(s, tbl1));
if (count(s, tbl2) !== 1) fail('table closing count ' + count(s, tbl2));
s = s.replace(tbl1, () => tbl1New).replace(tbl2, () => tbl2New);

// 3) CSS: label inline with the control, level with the search box and buttons
const cssAdd = `
/* Fleet toolbars: "Vehicle name" label sits inline, level with the search box and buttons */
.rider-fleet-toolbar,.vehicle-profile-table-toolbar{align-items:center}
.rider-fleet-inline-field{display:flex;align-items:center;gap:8px;min-width:0}
.rider-fleet-inline-field>span{font-size:.78rem;font-weight:700;color:var(--muted,#94a3b8);white-space:nowrap}
.rider-fleet-inline-field select{min-width:170px}
@media(max-width:640px){.rider-fleet-inline-field{width:100%}.rider-fleet-inline-field select{flex:1;min-width:0}}
`;
if (!css.includes('.rider-fleet-inline-field')) css += cssAdd;

fs.writeFileSync(FILE, s);
fs.writeFileSync(CSS, css);
console.log('PATCH_APPLIED: registry + table toolbars now use inline label; css appended');
