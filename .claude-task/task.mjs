import fs from 'node:fs';

const cut = (s, n = 1200) => s.slice(0, n);
const app = fs.readFileSync('src/App.tsx', 'utf8').split('\n');
console.log('----- App.tsx 7259-7335');
for (let i = 7259; i <= 7335; i++) console.log(`${i}: ${cut(app[i - 1] ?? '')}`);

const ui = fs.readFileSync('src/components/ui.tsx', 'utf8').split('\n');
console.log('----- ui.tsx Button/Input/Select/Field/Card');
ui.forEach((l, i) => {
  if (/export function (Button|Input|Select|Field|Card|Textarea)\b/.test(l)) {
    for (let k = i; k < Math.min(ui.length, i + 14); k++) console.log(`${k + 1}: ${cut(ui[k], 400)}`);
    console.log('...');
  }
});

const css = fs.readFileSync('src/styles.css', 'utf8').split('\n');
console.log('----- css: asset-price rules');
css.forEach((l, i) => { if (/asset-price/.test(l)) console.log(`${i + 1}: ${cut(l, 300)}`); });
console.log('----- css: base control rules');
css.forEach((l, i) => {
  if (/^(\.field|\.button|\.btn|\.select|\.input|input,|select,|button,|\.field-label|\.form-field|label\.field)[^{]*\{/.test(l.trim()) ||
      /^\.(button|btn)[a-z-]*(\.[a-z-]+)?\s*\{/.test(l.trim())) {
    for (let k = i; k < Math.min(css.length, i + 12); k++) { console.log(`${k + 1}: ${cut(css[k], 200)}`); if (css[k].includes('}')) break; }
  }
});
console.log('css total lines', css.length);
