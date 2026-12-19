import fs from 'node:fs';

const APP = 'src/App.tsx';
const CSS = 'src/styles.css';
let s = fs.readFileSync(APP, 'utf8');
let css = fs.readFileSync(CSS, 'utf8');
const fail = (m) => { console.log('PATCH_FAILED: ' + m); process.exit(0); };
const count = (hay, needle) => hay.split(needle).length - 1;

// 1) Grid/List: use the shared record-grid-layout container (same as Notes & reminders, Bank accounts, etc.)
const gridOld = '<div className={view === "grid" ? "credential-grid" : "credential-list"}>';
const gridNew = '<div className={`credential-list${view === "grid" ? " record-grid-layout" : ""}`}>';
const gridCount = count(s, gridOld);
if (gridCount === 0 && s.includes('credential-table-card')) { console.log('ALREADY_APPLIED'); process.exit(0); }
if (gridCount !== 2) fail('expected 2 grid containers, found ' + gridCount);
s = s.split(gridOld).join(gridNew);

// 2) Table: same wrapper/markup as the Notes & reminders table (Card.table-card + mobile-card-table + data-labels)
const a = s.indexOf('  function renderCredentialTable(');
const b = s.indexOf('  async function importLegacyRecords(', a);
if (a < 0 || b < 0) fail('renderCredentialTable not found');
let seg = s.slice(a, b);
const reps = [
  ['<div className="credential-table-wrap"><table className="data-table document-table credential-table">', '<Card className="table-card credential-table-card"><table className="data-table mobile-card-table credential-table">'],
  ['</table></div>;', '</table></Card>;'],
  ['<td><details className="credential-table-disclosure">', '<td data-label="Provider"><details className="credential-table-disclosure">'],
  ['<td>{record.category || "\u2014"}</td>', '<td data-label="Category">{record.category || "\u2014"}</td>'],
  ['<td>{record.username || "\u2014"}</td>', '<td data-label="Username">{record.username || "\u2014"}</td>'],
  ['<td><div className="credential-table-password">', '<td data-label="Password"><div className="credential-table-password">'],
  ['<td>{record.website ? <a', '<td data-label="Website">{record.website ? <a'],
  ['<td>{renderCredentialActions(record)}</td>', '<td data-label="Actions">{renderCredentialActions(record)}</td>'],
];
for (const [o, n] of reps) {
  const c = count(seg, o);
  if (c !== 1) fail('table snippet count ' + c + ' for: ' + o.slice(0, 60));
  seg = seg.replace(o, () => n);
}
s = s.slice(0, a) + seg + s.slice(b);

// 3) Small CSS addition so the wider table scrolls inside its card on narrow desktops
const cssAdd = '\n/* Account credentials: table matches Notes & reminders */\n.credential-table-card{overflow-x:auto}\n';
if (!css.includes('.credential-table-card{')) css += cssAdd;

fs.writeFileSync(APP, s);
fs.writeFileSync(CSS, css);
console.log('PATCH_APPLIED: grid containers=' + gridCount + ', table segment updated, css appended');
