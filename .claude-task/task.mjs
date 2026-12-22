import fs from 'node:fs';
import path from 'node:path';

const cut = (s, n = 700) => s.slice(0, n);
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const files = walk('src').filter((f) => /\.(tsx|ts)$/.test(f));

console.log('## files mentioning "Student notes" / "notes sync automatically"');
for (const f of files) {
  const lines = fs.readFileSync(f, 'utf8').split('\n');
  const hits = [];
  lines.forEach((l, i) => { if (/Student notes|Notes sync automatically|student-notes/i.test(l)) hits.push(i + 1); });
  if (hits.length) console.log(f, hits.join(','));
}

const types = fs.readFileSync('src/types.ts', 'utf8').split('\n');
const ti = types.findIndex((l) => /export type StudentProfile\b/.test(l));
console.log('----- types.ts StudentProfile', ti + 1);
for (let i = ti; i < Math.min(types.length, ti + 60); i++) console.log(`${i + 1}: ${cut(types[i], 200)}`);

const data = fs.readFileSync('src/lib/data.ts', 'utf8').split('\n');
console.log('----- data.ts student-related lines');
data.forEach((l, i) => { if (/studentProfile|StudentProfile|isStudent|studentNotes|notes/.test(l) && /student/i.test(l)) console.log(`${i + 1}: ${cut(l, 260)}`); });

for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  if (/Student notes/.test(src)) {
    const lines = src.split('\n');
    const idx = lines.findIndex((l) => /Student notes/.test(l));
    const from = Math.max(1, idx - 40), to = Math.min(lines.length, idx + 25);
    console.log(`----- ${f} ${from}-${to}`);
    for (let i = from; i <= to; i++) console.log(`${i}: ${cut(lines[i - 1] ?? '', 900)}`);
    break;
  }
}
