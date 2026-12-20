import fs from 'node:fs';
import path from 'node:path';

const cut = (s, n = 1500) => s.slice(0, n);
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const files = walk('src').filter((f) => /\.(tsx|ts)$/.test(f));

console.log('## files mentioning "Sync Bank Balances" or "Account credentials"');
for (const f of files) {
  const lines = fs.readFileSync(f, 'utf8').split('\n');
  const hits = [];
  lines.forEach((l, i) => { if (/Sync Bank Balances|bank-account|Bank accounts/.test(l)) hits.push(i + 1); });
  if (hits.length) console.log(f, hits.length, hits.slice(0, 25).join(','));
}

const target = files.find((f) => /Sync Bank Balances/.test(fs.readFileSync(f, 'utf8')));
console.log('TARGET', target);
if (target) {
  const lines = fs.readFileSync(target, 'utf8').split('\n');
  console.log('TARGET LINES', lines.length);
  const idx = lines.findIndex((l) => /Sync Bank Balances/.test(l));
  const from = Math.max(1, idx - 20), to = Math.min(lines.length, idx + 40);
  console.log(`----- ${target} ${from}-${to}`);
  for (let i = from; i <= to; i++) console.log(`${i}: ${cut(lines[i - 1] ?? '', 900)}`);
  console.log('----- lines with <table / mobile-card-table / bank-account classes');
  lines.forEach((l, i) => { if (/<table|bank-account|bank-table|<thead|account-number|Eye /.test(l)) console.log(`${i + 1}: ${cut(l, 260)}`); });
}

const css = fs.readFileSync('src/styles.css', 'utf8').split('\n');
console.log('----- css bank rules');
css.forEach((l, i) => { if (/\.bank-/.test(l)) console.log(`${i + 1}: ${cut(l, 260)}`); });
