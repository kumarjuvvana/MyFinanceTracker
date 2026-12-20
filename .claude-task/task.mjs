import fs from 'node:fs';

const lines = fs.readFileSync('src/App.tsx', 'utf8').split('\n');
const cut = (s, n = 1400) => s.slice(0, n);
const find = (re) => { const out = []; lines.forEach((l, i) => { if (re.test(l)) out.push(i + 1); }); return out; };

console.log('TOTAL', lines.length);
for (const [label, re] of [
  ['stock group row classes', /stock-group|holding-group|stocks-group|group-row/i],
  ['Group by label', /Group by/],
  ['stock groupBy state', /stockGroupBy|holdingsGroup|groupStocksBy|setStockGroup/],
  ['Portfolio holdings title', /Portfolio holdings/],
  ['holdings table class', /holdings-table|stocks-table|stock-holdings/],
]) {
  const h = find(re);
  console.log(`## ${label}: ${h.length} ->`, h.slice(0, 30).join(','));
}

const anchor = find(/Portfolio holdings/)[0];
if (anchor) {
  console.log(`----- App.tsx ${anchor - 5}-${anchor + 5}`);
  for (let i = anchor - 5; i <= anchor + 5; i++) console.log(`${i}: ${cut(lines[i - 1] ?? '', 300)}`);
}

const css = fs.readFileSync('src/styles.css', 'utf8').split('\n');
console.log('----- css group rules');
css.forEach((l, i) => { if (/(stock|holding)[a-z-]*group|group[a-z-]*(stock|holding)/i.test(l)) console.log(`${i + 1}: ${cut(l, 260)}`); });
