import fs from 'node:fs';

const lines = fs.readFileSync('src/App.tsx', 'utf8').split('\n');
const cut = (s, n = 900) => s.slice(0, n);

const find = (re) => { const out = []; lines.forEach((l, i) => { if (re.test(l)) out.push(i + 1); }); return out; };

console.log('TOTAL', lines.length);
for (const [label, re] of [
  ['api/asset-prices', /api\/asset-prices/],
  ['historyPageSize', /historyPageSize/],
  ['runPageSize', /runPageSize/],
  ['Automation page title', /Automation/],
  ['asset price component', /(AssetPrice|PriceAutomation|AssetAutomation)/],
]) {
  const hits = find(re);
  console.log(`## ${label}: ${hits.length} hits ->`, hits.slice(0, 40).join(','));
}

const anchor = find(/historyPageSize/);
if (anchor.length) {
  const first = Math.max(1, Math.min(...anchor) - 60);
  const last = Math.min(lines.length, Math.max(...anchor) + 20);
  console.log(`----- App.tsx ${first}-${last}`);
  for (let i = first; i <= last; i++) console.log(`${i}: ${cut(lines[i - 1])}`);
}
