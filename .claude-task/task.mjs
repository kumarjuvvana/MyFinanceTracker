import fs from 'node:fs';
const app = fs.readFileSync('src/App.tsx', 'utf8').split('\n');
const css = fs.readFileSync('src/styles.css', 'utf8').split('\n');
const clip = (s, n = 1100) => (s.length > n ? s.slice(0, n) + '…' : s);
function range(lines, label, a, b, n) {
  console.log(`\n=== ${label} lines ${a}-${b} ===`);
  for (let i = a - 1; i < Math.min(b, lines.length); i++) console.log(`${i + 1}: ${clip(lines[i], n)}`);
}
function find(lines, label, re, max = 60, n = 400) {
  console.log(`\n=== ${label} (${re}) ===`);
  let c = 0;
  lines.forEach((l, i) => { if (c < max && re.test(l)) { console.log(`${i + 1}: ${clip(l, n)}`); c++; } });
}
range(app, 'APP ReminderCard', 4540, 4600, 1300);
range(app, 'APP reminder list render', 4729, 4750, 700);
range(app, 'APP credentials page start', 18778, 18800, 400);
range(app, 'APP credentials render', 18855, 18935, 1300);
find(css, 'CSS reminder', /reminder/i, 80, 500);
find(css, 'CSS credential-record|credential-list|issues-list', /credential-record|\.credential-list|issues-list/, 40, 400);
