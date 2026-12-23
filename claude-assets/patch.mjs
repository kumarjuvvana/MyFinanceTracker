import fs from 'node:fs';

let failed = false;
const files = {};
const read = (path) => (files[path] ??= fs.readFileSync(path, 'utf8'));

function replaceOnce(path, from, to, label) {
  const src = read(path);
  const count = src.split(from).length - 1;
  if (count !== 1) {
    console.log(`PATCH_FAIL ${label}: expected 1 match, found ${count}`);
    failed = true;
    return;
  }
  files[path] = src.replace(from, () => to);
  console.log(`patched ${label}`);
}

const APP = 'src/App.tsx';
const TYPES = 'src/types.ts';
const DATA = 'src/lib/data.ts';
const CSS = 'src/styles.css';

/* ---- types.ts: dated note entries on the student profile ---- */
replaceOnce(TYPES, 'export interface StudentProfile {', [
  'export interface StudentNoteEntry {',
  '  id: string;',
  '  /** Calendar date the note is about (YYYY-MM-DD). */',
  '  date: string;',
  '  category: string;',
  '  text: string;',
  '  createdAt: string;',
  '  updatedAt: string;',
  '}',
  '',
  'export interface StudentProfile {',
].join('\n'), 'types: StudentNoteEntry');
replaceOnce(TYPES,
  '  notes?: string;\n  educationPlanFilters?: StudentEducationPlanFilterPreference;',
  '  notes?: string;\n  noteEntries?: StudentNoteEntry[];\n  educationPlanFilters?: StudentEducationPlanFilterPreference;',
  'types: noteEntries field');

/* ---- data.ts: validate dated notes ---- */
replaceOnce(DATA,
  '(profile.notes === undefined || typeof profile.notes === "string" && profile.notes.length <= 20000) &&',
  [
    '(profile.notes === undefined || typeof profile.notes === "string" && profile.notes.length <= 20000) &&',
    '    (profile.noteEntries === undefined || (Array.isArray(profile.noteEntries) && profile.noteEntries.length <= 3000 &&',
    '      profile.noteEntries.every((entry) => isRecord(entry) && typeof entry.id === "string" && entry.id.length > 0 &&',
    '        typeof entry.date === "string" && /^\\d{4}-\\d{2}-\\d{2}$/.test(entry.date) && !Number.isNaN(Date.parse(entry.date)) &&',
    '        typeof entry.category === "string" && entry.category.length <= 60 &&',
    '        typeof entry.text === "string" && entry.text.trim().length > 0 && entry.text.length <= 20000 &&',
    '        typeof entry.createdAt === "string" && !Number.isNaN(Date.parse(entry.createdAt)) &&',
    '        typeof entry.updatedAt === "string" && !Number.isNaN(Date.parse(entry.updatedAt))) &&',
    '      new Set(profile.noteEntries.map((entry) => isRecord(entry) ? entry.id : null)).size === profile.noteEntries.length)) &&',
  ].join('\n'),
  'data: validate noteEntries');

/* ---- App.tsx ---- */
replaceOnce(APP, 'import { ACCENT_COLORS,',
  'import { StudentNotesLog } from "./components/StudentNotesLog";\nimport type { StudentNoteEntry } from "./types";\nimport { ACCENT_COLORS,', 'app: imports');
replaceOnce(APP, 'function saveStudentNotes(notes: string) {',
  'function saveStudentNotes(notes: string, noteEntries?: StudentNoteEntry[]) {', 'app: saveStudentNotes signature');
replaceOnce(APP, 'onSaveProfile({ ...existing, notes }, profileId, selectedEntry.name);',
  'onSaveProfile({ ...existing, notes, ...(noteEntries ? { noteEntries } : {}) }, profileId, selectedEntry.name);',
  'app: saveStudentNotes body');

{
  const src = read(APP);
  const startMarker = '{activeSection === "notes" && <Card className="student-notes-card">';
  const start = src.indexOf(startMarker);
  const startCount = src.split(startMarker).length - 1;
  const endMatch = start >= 0 ? /\n\s*\{activeSection === "marks-attendance" &&/.exec(src.slice(start)) : null;
  const end = endMatch ? start + endMatch.index : -1;
  const block = end > start ? src.slice(start, end) : '';
  if (startCount !== 1 || !endMatch || !block.includes('saveStudentNotes(event.target.value)') || !block.trimEnd().endsWith('</Card>}')) {
    console.log(`PATCH_FAIL notes tab block: start ${startCount}, end ${Boolean(endMatch)}, legacy textarea ${block.includes('saveStudentNotes(event.target.value)')}`);
    failed = true;
  } else {
    const replacement = '{activeSection === "notes" && <StudentNotesLog key={selectedEntry.key} studentName={selectedEntry.name} legacyNotes={shownProfile?.notes ?? ""} entries={shownProfile?.noteEntries ?? []} onChange={(noteEntries, notes) => saveStudentNotes(notes, noteEntries)} />}';
    files[APP] = src.slice(0, start) + replacement + src.slice(end);
    console.log('patched app: notes tab');
  }
}

/* ---- component file ---- */
fs.copyFileSync('/tmp/StudentNotesLog.tsx', 'src/components/StudentNotesLog.tsx');
console.log('copied component');

/* ---- CSS (additive) ---- */
const css = `
/* Students > Notes: dated notes log */
.student-notes-log{display:grid;gap:12px}
.student-notes-legacy{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:10px 12px;border:1px dashed var(--border-color,#c9d3cb);border-radius:10px;background:rgba(127,140,127,.06);font-size:12px}
.student-notes-legacy strong{display:block}
.student-notes-legacy span{color:var(--text-muted,#778077);font-size:11px}
.student-notes-legacy p{margin:6px 0 0;white-space:pre-wrap;max-height:96px;overflow:auto}
.student-note-composer{display:grid;grid-template-columns:minmax(150px,190px) minmax(170px,230px) minmax(0,1fr) auto;gap:10px;align-items:end;padding:12px;border:1px solid var(--border-color,#e1e8e2);border-radius:12px;background:rgba(127,140,127,.06)}
.student-note-composer textarea,.student-note-edit textarea{min-height:44px;resize:vertical}
.student-note-composer-actions{display:flex;gap:8px;align-items:center}
.student-note-edit{display:grid;grid-template-columns:minmax(150px,190px) minmax(170px,230px) minmax(0,1fr);gap:10px;align-items:end}
.student-note-edit-actions{grid-column:1/-1;display:flex;gap:8px}
.student-notes-table .student-note-date{white-space:nowrap}
.student-notes-table .student-note-cell{white-space:pre-wrap;min-width:260px;max-width:560px}
.student-note-text{white-space:pre-wrap;word-break:break-word;line-height:1.5}
.student-note-card{display:grid;gap:8px}
.student-note-card-head,.student-note-card-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.student-note-card-foot{font-size:10.5px;color:var(--text-muted,#778077)}
.student-note-date-chip{display:inline-flex;align-items:center;gap:6px;font-weight:700;font-size:12px}
.student-note-confirm{font-size:11px;font-weight:600}
@media(max-width:900px){.student-note-composer,.student-note-edit{grid-template-columns:1fr}.student-notes-legacy{flex-direction:column}}
`;
files[CSS] = read(CSS).replace(/\s*$/, '\n') + css;
console.log('appended css');

if (failed) {
  console.log('PATCH_ABORTED (files left unchanged)');
} else {
  for (const [path, content] of Object.entries(files)) fs.writeFileSync(path, content);
  console.log('PATCH_OK');
}
