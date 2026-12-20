import { execSync } from 'node:child_process';
import fs from 'node:fs';

const sh = (cmd) => {
  try { return execSync(cmd + ' 2>&1', { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 }); }
  catch (e) { return `ERR ${cmd}\n${e.stdout || ''}${e.message}`; }
};

sh('git fetch origin main --depth=300');
console.log('--- commits touching data.ts since Dec 10');
console.log(sh('git log --since=2026-12-10 --format="%h %ad %s" --date=iso -- src/lib/data.ts | cut -c1-160'));

console.log('--- diff of Dec 17 commit for validator-related lines (data.ts)');
const diff = sh('git diff 9f4025a~1 9f4025a -- src/lib/data.ts');
const lines = diff.split('\n');
console.log('diff lines', lines.length);
console.log(lines.slice(0, 260).map((l) => l.slice(0, 220)).join('\n'));

console.log('--- validateData function');
const src = fs.readFileSync('src/lib/data.ts', 'utf8').split('\n');
const idx = src.findIndex((l) => /export function validateData/.test(l));
console.log('validateData at line', idx + 1);
console.log(src.slice(idx, idx + 90).map((l, i) => `${idx + 1 + i}: ${l.slice(0, 240)}`).join('\n'));
