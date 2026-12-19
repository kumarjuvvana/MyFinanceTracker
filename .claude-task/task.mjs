import fs from 'node:fs';
const app = fs.readFileSync('src/App.tsx', 'utf8').split('\n');
const css = fs.readFileSync('src/styles.css', 'utf8').split('\n');
const clip = (s, n = 170) => (s.length > n ? s.slice(0, n) + '…' : s).trim();
function find(lines, label, re, max = 60) {
  console.log(`\n=== ${label} (${re}) ===`);
  let c = 0;
  lines.forEach((l, i) => {
    if (c < max && re.test(l)) { console.log(`${i + 1}: ${clip(l)}`); c++; }
  });
  console.log(`-- ${c} shown`);
}
console.log('App.tsx lines:', app.length, ' styles.css lines:', css.length);
find(app, 'APP credentials', /Account credentials|credential-card|credentialView|CredentialsPage/);
find(app, 'APP record-grid-layout', /record-grid-layout/);
find(app, 'APP notes/reminders headings', /Notes and Reminders|Notes & Reminders|reminders-page|notes-page|ReminderCard|NoteCard/i);
find(css, 'CSS credential', /credential/, 40);
find(css, 'CSS record-grid-layout', /record-grid-layout/, 40);
