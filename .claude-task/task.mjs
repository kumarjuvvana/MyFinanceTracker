import fs from 'node:fs';

const ui = fs.readFileSync('src/components/ui.tsx', 'utf8').split('\n');
console.log('----- ui.tsx 1-8, 74-79, 205-212');
for (const [a, b] of [[1, 8], [74, 79], [205, 212]]) {
  for (let i = a; i <= b; i++) console.log(`${i}: ${(ui[i - 1] ?? '').slice(0, 500)}`);
}

const css = fs.readFileSync('src/styles.css', 'utf8').split('\n');
console.log('----- css :root vars (first 60 custom props)');
let n = 0;
css.forEach((l, i) => {
  if (n < 60 && /^\s*--[a-z0-9-]+\s*:/i.test(l)) { console.log(`${i + 1}: ${l.trim().slice(0, 120)}`); n++; }
});
console.log('----- css select/input rules');
css.forEach((l, i) => {
  if (/^(\.input|input|select|\.select|\.field|\.btn|\.filter-toolbar select)[^{]*\{/.test(l.trim()) || /select\s*[,{]/.test(l) && l.length < 160) console.log(`${i + 1}: ${l.trim().slice(0, 160)}`);
});
const sel = css.findIndex((l) => /^select\b|,\s*select\b|^\.select\b/.test(l.trim()));
console.log('first select rule line', sel + 1);
for (let i = Math.max(0, sel); i < Math.min(css.length, sel + 14); i++) console.log(`${i + 1}: ${css[i].slice(0, 160)}`);
