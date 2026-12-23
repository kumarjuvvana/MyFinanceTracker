import fs from 'node:fs';

const cut = (s = '', n = 1200) => s.slice(0, n);
const app = fs.readFileSync('src/App.tsx', 'utf8').split('\n');
const ui = fs.readFileSync('src/components/ui.tsx', 'utf8').split('\n');
const find = (arr, re) => { const o = []; arr.forEach((l, i) => { if (re.test(l)) o.push(i + 1); }); return o; };
const show = (arr, a, b, n, label) => { console.log(`----- ${label} ${a}-${b}`); for (let i = Math.max(1, a); i <= Math.min(arr.length, b); i++) console.log(`${i}: ${cut(arr[i - 1], n)}`); };

const edu = find(app, /Search education records/)[0];
console.log('education toolbar line', edu);
if (edu) { console.log(`----- FULL line ${edu}`); console.log(app[edu - 1]); }

console.log('## saveStudentNotes lines', find(app, /saveStudentNotes/).join(','));
find(app, /function saveStudentNotes|const saveStudentNotes/).forEach((i) => show(app, i - 2, i + 14, 400, 'saveStudentNotes def'));
console.log('## saveProfile / ensure profile helpers', find(app, /function saveProfile|const saveProfile|function saveInterest|const saveInterest|function ensureProfile/).join(','));
find(app, /function saveInterest|const saveInterest/).forEach((i) => show(app, i - 1, i + 14, 400, 'saveInterest def'));

const act = find(app, /const \[activeSection, setActiveSection\]/)[0];
console.log('activeSection state line', act);
if (act) show(app, act - 25, act + 40, 400, 'student component state');

console.log('## ui.tsx signatures');
find(ui, /export function (FilterDrawer|RecordViewToggle|useSavedScreenView|SaveDefault|PaginationControls)/).forEach((i) => show(ui, i, i + 22, 400, 'ui sig'));
console.log('## ui.tsx Save default', find(ui, /Save default/).join(','));
