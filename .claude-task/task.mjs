import fs from 'node:fs';
import path from 'node:path';

const clip = (s, n = 300) => (s.length > n ? s.slice(0, n) + '…' : s);
const css = fs.readFileSync('src/styles.css', 'utf8').split('\n');
function findCss(label, re, max = 80) {
  console.log(`\n=== CSS ${label} (${re}) ===`);
  let c = 0;
  css.forEach((l, i) => { if (c < max && re.test(l)) { console.log(`${i + 1}: ${clip(l)}`); c++; } });
  console.log(`-- ${c} shown`);
}
function walk(dir, out = []) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p, out); else if (/\.tsx$/.test(f.name)) out.push(p);
  }
  return out;
}
const files = walk('src');

console.log('=== components (kB) ===');
console.log(files.map((f) => `${f.replace('src/', '')}:${Math.round(fs.statSync(f).size / 1024)}`).join('  '));

console.log('\n=== <table className=...> usage ===');
const tableClasses = {};
for (const f of files) {
  const text = fs.readFileSync(f, 'utf8');
  for (const m of text.matchAll(/<table\s+className=(?:"([^"]*)"|\{[^}]*\})/g)) {
    const key = `${f.replace('src/', '')} :: ${m[1] ?? '(dynamic)'}`;
    tableClasses[key] = (tableClasses[key] || 0) + 1;
  }
  const bare = (text.match(/<table>/g) || []).length;
  if (bare) tableClasses[`${f.replace('src/', '')} :: (no class)`] = bare;
}
Object.entries(tableClasses).forEach(([k, v]) => console.log(`${v}x ${k}`));

console.log('\n=== TSX mentions of fleet-report / analytics ===');
for (const f of files) {
  const lines = fs.readFileSync(f, 'utf8').split('\n');
  let c = 0;
  lines.forEach((l, i) => { if (c < 12 && /fleet-report|fleet-analytics|FleetReports|ReportsAnalytics/.test(l)) { console.log(`${f.replace('src/', '')}:${i + 1}: ${clip(l, 220)}`); c++; } });
}

findCss('fleet report/analytics', /fleet-report|fleet-analytic|fleet-chart|fleet-intelligence|vehicle-profile-summary|vehicle-profile-report/, 90);
findCss('mobile-card-table', /mobile-card-table/, 25);
findCss('global layout', /^(html|body|\.main-area|\.page-content|\.content|\.app-shell)\b/, 24);
