import fs from 'node:fs';

const lines = fs.readFileSync('src/App.tsx', 'utf8').split('\n');
const show = (a, b, max = 1800) => {
  console.log(`----- App.tsx ${a}-${b}`);
  for (let i = a; i <= b; i++) console.log(`${i}: ${(lines[i - 1] ?? '').slice(0, max)}`);
};
show(4655, 4697);
show(4716, 4724);
show(4762, 4786, 2500);

console.log('----- multiselect usage');
lines.forEach((l, i) => {
  if (/MultiSelect|multiselect|multi-select/i.test(l)) console.log(`${i + 1}: ${l.trim().slice(0, 200)}`);
});

console.log('----- ui.tsx exports');
const ui = fs.readFileSync('src/components/ui.tsx', 'utf8').split('\n');
ui.forEach((l, i) => {
  if (/^export /.test(l)) console.log(`${i + 1}: ${l.slice(0, 200)}`);
});
console.log('----- ui.tsx Select/FilterDrawer');
ui.forEach((l, i) => {
  if (/function Select|FilterDrawer|function Field/.test(l)) console.log(`${i + 1}: ${l.slice(0, 400)}`);
});
