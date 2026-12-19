import fs from 'node:fs';

const src = fs.readFileSync('src/App.tsx', 'utf8');
const lines = src.split('\n');
console.log('TOTAL LINES', lines.length);

const hits = [];
lines.forEach((line, i) => {
  if (/reminder/i.test(line) && /(filter|select|category|status|priority)/i.test(line)) {
    hits.push(`${i + 1}: ${line.trim().slice(0, 200)}`);
  }
});
console.log('MATCHES', hits.length);
console.log(hits.slice(0, 250).join('\n'));

const pageIdx = lines.findIndex((l) => /Notes\s*&(amp;)?\s*reminders/i.test(l));
console.log('FIRST "Notes & reminders" LINE', pageIdx + 1);
