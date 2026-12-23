import { useMemo, useState } from "react";
import { CalendarDays, Check, NotebookText, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, Input } from "./ui";
import { parseStudentNotes, serializeStudentNotes, type StudentNote } from "../lib/studentNotes";

const NOTES_LIMIT = 20000;
const today = () => new Date().toLocaleDateString("en-CA");

function dateLabel(iso: string) {
  if (!iso) return "No date";
  const date = new Date(`${iso}T00:00:00`);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
}

function monthLabel(iso: string) {
  if (!iso) return "No date";
  const date = new Date(`${iso}T00:00:00`);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

export function StudentNotes({ studentName, notes, onChange }: { studentName: string; notes: string; onChange: (notes: string) => void }) {
  const entries = useMemo(() => parseStudentNotes(notes), [notes]);
  const [draftDate, setDraftDate] = useState(today());
  const [draftText, setDraftText] = useState("");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<{ index: number; date: string; text: string } | null>(null);
  const [error, setError] = useState("");

  const ordered = useMemo(() => entries
    .map((note, index) => ({ note, index }))
    .sort((a, b) => (b.note.date || "").localeCompare(a.note.date || "") || b.index - a.index), [entries]);
  const needle = query.trim().toLocaleLowerCase();
  const visible = needle ? ordered.filter(({ note }) => `${note.text} ${dateLabel(note.date)}`.toLocaleLowerCase().includes(needle)) : ordered;
  const groups = visible.reduce<{ label: string; items: typeof visible }[]>((result, item) => {
    const label = monthLabel(item.note.date);
    const last = result[result.length - 1];
    if (last && last.label === label) last.items.push(item);
    else result.push({ label, items: [item] });
    return result;
  }, []);

  function commit(next: StudentNote[]) {
    const text = serializeStudentNotes(next);
    if (text.length > NOTES_LIMIT) {
      setError(`Notes are limited to ${NOTES_LIMIT.toLocaleString()} characters in total. Remove or shorten an older note first.`);
      return false;
    }
    setError("");
    onChange(text);
    return true;
  }

  function addNote() {
    const text = draftText.trim();
    if (!text) return;
    if (commit([...entries, { date: draftDate, text }])) {
      setDraftText("");
      setDraftDate(today());
    }
  }

  function saveEdit() {
    if (!editing) return;
    const text = editing.text.trim();
    if (!text) {
      setError("A note cannot be empty. Use Delete to remove it.");
      return;
    }
    if (commit(entries.map((note, index) => index === editing.index ? { date: editing.date, text } : note))) setEditing(null);
  }

  function removeNote(index: number) {
    if (!window.confirm("Delete this note?")) return;
    commit(entries.filter((_, position) => position !== index));
    if (editing?.index === index) setEditing(null);
  }

  return <Card className="student-notes-card student-dated-notes">
    <div className="card-head"><div><h2 className="section-title">{studentName}'s notes</h2><p className="section-description">Notes are saved by date and sync automatically across devices.</p></div><Badge>{entries.length} {entries.length === 1 ? "note" : "notes"}</Badge></div>
    <div className="student-note-add">
      <Field label="Date"><Input type="date" aria-label="Note date" value={draftDate} max="2100-12-31" onChange={(event) => setDraftDate(event.target.value)} /></Field>
      <Field className="student-note-add-text" label="New note"><textarea className="field textarea" rows={3} maxLength={5000} aria-label={`New note for ${studentName}`} placeholder="Write what you want to remember about this day..." value={draftText} onChange={(event) => setDraftText(event.target.value)} /></Field>
      <Button type="button" disabled={!draftText.trim() || !draftDate} onClick={addNote}><Plus size={14} />Add note</Button>
    </div>
    {error && <p className="document-scan-error" role="alert">{error}</p>}
    {entries.length > 4 && <div className="search-wrap student-note-search"><Search size={14} /><Input aria-label="Search notes" placeholder="Search notes..." value={query} onChange={(event) => setQuery(event.target.value)} /></div>}
    {groups.length ? <div className="student-note-timeline">{groups.map((group) => <section key={group.label} className="student-note-group">
      <h3>{group.label}</h3>
      {group.items.map(({ note, index }) => <article className="student-note-entry" key={index}>
        {editing?.index === index ? <div className="student-note-edit">
          <Input type="date" aria-label="Edit note date" value={editing.date} onChange={(event) => setEditing({ ...editing, date: event.target.value })} />
          <textarea className="field textarea" rows={4} maxLength={5000} aria-label="Edit note text" value={editing.text} onChange={(event) => setEditing({ ...editing, text: event.target.value })} />
          <div className="student-note-actions"><Button type="button" size="sm" onClick={saveEdit}><Check size={13} />Save</Button><Button type="button" size="sm" variant="outline" onClick={() => { setEditing(null); setError(""); }}><X size={13} />Cancel</Button></div>
        </div> : <>
          <div className="student-note-head"><span className="student-note-date"><CalendarDays size={12} />{dateLabel(note.date)}</span>
            <span className="student-note-actions">
              <button type="button" className="icon-button" aria-label={`Edit note from ${dateLabel(note.date)}`} onClick={() => setEditing({ index, date: note.date || today(), text: note.text })}><Pencil size={13} /></button>
              <button type="button" className="icon-button" aria-label={`Delete note from ${dateLabel(note.date)}`} onClick={() => removeNote(index)}><Trash2 size={13} /></button>
            </span></div>
          <p>{note.text}</p>
        </>}
      </article>)}
    </section>)}</div> : <EmptyState icon={<NotebookText size={18} />} title={entries.length ? "No matching notes" : "No notes yet"} description={entries.length ? "Try a different search." : "Add the first dated note above."} />}
  </Card>;
}
