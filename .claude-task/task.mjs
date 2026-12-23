import fs from 'node:fs';

const cut = (s = '', n = 1100) => s.slice(0, n);
const app = fs.readFileSync('src/App.tsx', 'utf8').split('\n');
const types = fs.readFileSync('src/types.ts', 'utf8').split('\n');
const data = fs.readFileSync('src/lib/data.ts', 'utf8').split('\n');
const find = (arr, re) => { const o = []; arr.forEach((l, i) => { if (re.test(l)) o.push(i + 1); }); return o; };
const show = (arr, a, b, n, label) => { console.log(`----- ${label} ${a}-${b}`); for (let i = a; i <= b; i++) console.log(`${i}: ${cut(arr[i - 1], n)}`); };

console.log('TOTAL app lines', app.length);
console.log('## student notes lines', find(app, /Student notes|notes sync automatically/i).join(','));
const n = find(app, /Student notes/i)[0];
if (n) show(app, n - 45, n + 22, 900, 'App.tsx notes tab');

console.log('## types: student profile');
const tp = find(types, /(interface|type)\s+StudentProfile\b/);
console.log('StudentProfile at', tp.join(','));
if (tp[0]) show(types, tp[0], tp[0] + 45, 200, 'types.ts StudentProfile');
console.log('## types lines with "notes"');
types.forEach((l, i) => { if (/notes/i.test(l)) console.log(`${i + 1}: ${cut(l, 200)}`); });

console.log('## data.ts student-related validation lines');
data.forEach((l, i) => { if (/(student|Student)/.test(l) && /(notes|validate|normalize|isStudent)/.test(l)) console.log(`${i + 1}: ${cut(l, 260)}`); });

console.log('## saved view usage for students in App.tsx');
find(app, /useSavedScreenView\("(student|education|marks)/).forEach((i) => console.log(`${i}: ${cut(app[i - 1], 240)}`));
console.log('## Save default button usages near students');
find(app, /saveDefaultView|Save default/).slice(0, 40).forEach((i) => console.log(`${i}: ${cut(app[i - 1], 200)}`));
