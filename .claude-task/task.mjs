import fs from 'node:fs';

const lines = fs.readFileSync('src/App.tsx', 'utf8').split('\n');
const cut = (s, n = 700) => s.slice(0, n);

console.log('TOTAL LINES', lines.length);
const hits = [];
lines.forEach((l, i) => { if (/Saved connection profiles/i.test(l)) hits.push(i + 1); });
console.log('Saved connection profiles at lines', hits.join(', '));
for (const h of hits) {
  console.log(`----- App.tsx ${h - 12}-${h + 60}`);
  for (let i = h - 12; i <= h + 60; i++) console.log(`${i}: ${cut(lines[i - 1] ?? '')}`);
}

console.log('----- components dir');
for (const f of fs.readdirSync('src/components')) console.log(f, fs.statSync('src/components/' + f).size);

console.log('----- grid/table related exports in components');
for (const f of fs.readdirSync('src/components')) {
  const rows = fs.readFileSync('src/components/' + f, 'utf8').split('\n');
  rows.forEach((l, i) => {
    if (/^export /.test(l) && /(grid|table|record|column|pagination|toolbar)/i.test(l)) console.log(`${f}:${i + 1}: ${cut(l, 220)}`);
  });
}

console.log('----- usages of shared grid-like components in App.tsx');
const names = ['DataGrid', 'DataTable', 'RecordTable', 'RecordGrid', 'GridTable', 'ResponsiveTable', 'SmartTable', 'ColumnChooser', 'PaginationBar', 'Pagination', 'RecordViewToggle', 'GroupedGrid'];
for (const n of names) {
  const found = [];
  lines.forEach((l, i) => { if (l.includes('<' + n)) found.push(i + 1); });
  console.log(n, found.length, found.slice(0, 8).join(','));
}
