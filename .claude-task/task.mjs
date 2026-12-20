import fs from 'node:fs';

const cut = (s, n = 2600) => s.slice(0, n);
const app = fs.readFileSync('src/App.tsx', 'utf8').split('\n');
const show = (a, b, n) => { console.log(`----- App.tsx ${a}-${b}`); for (let i = a; i <= b; i++) console.log(`${i}: ${cut(app[i - 1] ?? '', n)}`); };

show(6455, 6475, 500);
show(6695, 6760, 2600);
show(7505, 7516, 1500);

const css = fs.readFileSync('src/styles.css', 'utf8').split('\n');
console.log('----- css lines mentioning stock-list/stock-row/stock-grid');
css.forEach((l, i) => {
  if (/stock-list|stock-row|stock-grid|stock-table-card|stock-actions|stock-broker-group/.test(l)) console.log(`${i + 1}: ${cut(l, 700)}`);
});
