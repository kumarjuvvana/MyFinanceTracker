import fs from 'node:fs';

const cut = (s, n = 400) => s.slice(0, n);
const data = fs.readFileSync('src/lib/data.ts', 'utf8').split('\n');

console.log('----- data.ts lines mentioning view/screen settings');
data.forEach((l, i) => {
  if (/screenView|savedView|viewSettings|SCREEN_VIEW|recordView|screenSettings|savedScreen/i.test(l)) console.log(`${i + 1}: ${cut(l, 300)}`);
});

const ui = fs.readFileSync('src/components/ui.tsx', 'utf8').split('\n');
console.log('----- ui.tsx useSavedScreenView / RecordViewToggle');
ui.forEach((l, i) => {
  if (/useSavedScreenView|export function RecordViewToggle|screenViews|savedViews/i.test(l)) console.log(`${i + 1}: ${cut(l, 300)}`);
});

const types = fs.readFileSync('src/types.ts', 'utf8').split('\n');
console.log('----- types.ts');
types.forEach((l, i) => {
  if (/screenView|savedView|ScreenView|viewSettings|SavedView/i.test(l)) console.log(`${i + 1}: ${cut(l, 300)}`);
});
