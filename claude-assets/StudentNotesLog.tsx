import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { CalendarDays, Check, FileText, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Badge, Button, Card, DateInput, EmptyState, Field, FilterDrawer, Input, Modal, RecordViewToggle, Select, useSavedScreenView, type RecordViewMode } from "./ui";
import { MultiSelect, parseMultiFilter } from "./MultiSelect";
import { PaginationControls } from "./PaginationControls";
import { createId, today } from "../lib/data";
import type { StudentNoteEntry } from "../types";
import "./StudentNotesLog.css";

const NOTE_CATEGORIES = ["General", "Studies", "Behaviour", "Health", "Activities", "Parent / teacher meeting", "Achievement", "Reminder", "Other"];
const CATEGORY_HUES: Record<string, number> = {
  General: 215, Studies: 262, Behaviour: 24, Health: 350, Activities: 152,
  "Parent / teacher meeting": 188, Achievement: 44, Reminder: 300, Other: 222,
};
const SORTS = ["date-desc", "date-asc", "updated-desc", "category"];
const MAX_NOTE_LENGTH = 20000;
const PREVIEW_LENGTH = 240;

const hueFor = (category: string) => CATEGORY_HUES[category] ?? [...category].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 360, 7);
const parseDay = (value: string) => new Date(`${value}T00:00:00`);
const shortDate = (value: string) => parseDay(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const weekday = (value: string) => parseDay(value).toLocaleDateString("en-IN", { weekday: "long" });
const monthLabel = (value: string) => parseDay(`${value}-01`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
const stamp = (value: string) => new Date(value).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

type Props = {
  studentName: string;
  legacyNotes: string;
  entries: StudentNoteEntry[];
  onChange: (entries: StudentNoteEntry[], legacyNotes: string) => void;
};

type ModalState = { mode: "new" | "edit" | "convert"; id?: string } | null;

export function StudentNotesLog({ studentName, legacyNotes, entries, onChange }: Props) {
  const saved = useSavedScreenView("student-notes");
  const [search, setSearch] = useState(saved.search ?? "");
  const [categoryFilter, setCategoryFilter] = useState<string[]>(() => parseMultiFilter(saved.category, "All categories"));
  const [fromDate, setFromDate] = useState(saved.from ?? "");
  const [toDate, setToDate] = useState(saved.to ?? "");
  const [sortBy, setSortBy] = useState(SORTS.includes(saved.sortBy ?? "") ? (saved.sortBy as string) : "date-desc");
  const [view, setView] = useState<RecordViewMode>(saved.view === "grid" || saved.view === "list" ? saved.view : "table");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(15);
  const [modal, setModal] = useState<ModalState>(null);
  const [form, setForm] = useState({ date: today(), category: "General", text: "" });
  const [formError, setFormError] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  useEffect(() => { setPage(0); }, [search, categoryFilter, fromDate, toDate, sortBy]);

  const categories = useMemo(() => [...new Set([...NOTE_CATEGORIES, ...entries.map((entry) => entry.category)])], [entries]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return entries
      .filter((entry) => !needle || [entry.text, entry.category, shortDate(entry.date)].join(" ").toLocaleLowerCase().includes(needle))
      .filter((entry) => categoryFilter.length === 0 || categoryFilter.includes(entry.category))
      .filter((entry) => !fromDate || entry.date >= fromDate)
      .filter((entry) => !toDate || entry.date <= toDate)
      .sort((a, b) => {
        if (sortBy === "date-asc") return a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt);
        if (sortBy === "updated-desc") return b.updatedAt.localeCompare(a.updatedAt);
        if (sortBy === "category") return a.category.localeCompare(b.category) || b.date.localeCompare(a.date);
        return b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);
      });
  }, [entries, search, categoryFilter, fromDate, toDate, sortBy]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const activeFilters = [categoryFilter.length > 0, Boolean(fromDate), Boolean(toDate), sortBy !== "date-desc"].filter(Boolean).length;
  const dateSorted = sortBy === "date-desc" || sortBy === "date-asc";

  const groups = useMemo(() => {
    if (!dateSorted) return [{ key: "all", label: "", rows: pageRows }];
    const byMonth = new Map<string, StudentNoteEntry[]>();
    for (const entry of pageRows) byMonth.set(entry.date.slice(0, 7), [...(byMonth.get(entry.date.slice(0, 7)) ?? []), entry]);
    return [...byMonth.entries()].map(([key, rows]) => ({ key, label: monthLabel(key), rows }));
  }, [pageRows, dateSorted]);

  const thisMonth = today().slice(0, 7);
  const notesThisMonth = entries.filter((entry) => entry.date.startsWith(thisMonth)).length;
  const latestDate = entries.reduce((latest, entry) => entry.date > latest ? entry.date : latest, "");

  function closeModal() {
    setModal(null);
    setFormError("");
  }

  function openNew() {
    setForm({ date: today(), category: "General", text: "" });
    setFormError("");
    setModal({ mode: "new" });
  }

  function openConvert() {
    setForm({ date: today(), category: "General", text: legacyNotes.trim() });
    setFormError("");
    setModal({ mode: "convert" });
  }

  function openEdit(entry: StudentNoteEntry) {
    setConfirmDeleteId(null);
    setForm({ date: entry.date, category: entry.category, text: entry.text });
    setFormError("");
    setModal({ mode: "edit", id: entry.id });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!modal) return;
    const text = form.text.trim();
    if (!form.date) { setFormError("Pick the date this note is about."); return; }
    if (!text) { setFormError("Write the note before saving."); return; }
    const now = new Date().toISOString();
    if (modal.mode === "edit") {
      onChange(entries.map((entry) => entry.id === modal.id ? { ...entry, date: form.date, category: form.category, text, updatedAt: now } : entry), legacyNotes);
    } else {
      onChange([...entries, { id: createId(), date: form.date, category: form.category, text, createdAt: now, updatedAt: now }], modal.mode === "convert" ? "" : legacyNotes);
    }
    closeModal();
  }

  function removeEntry(id: string) {
    onChange(entries.filter((entry) => entry.id !== id), legacyNotes);
    setConfirmDeleteId(null);
  }

  const toggleExpanded = (id: string) => setExpanded((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const noteText = (entry: StudentNoteEntry) => {
    const long = entry.text.length > PREVIEW_LENGTH;
    const open = expanded.has(entry.id);
    return <div className="student-note-text">
      {long && !open ? `${entry.text.slice(0, PREVIEW_LENGTH).trimEnd()}…` : entry.text}
      {long && <button type="button" className="text-button" onClick={() => toggleExpanded(entry.id)}> {open ? "Show less" : "Show more"}</button>}
    </div>;
  };

  const actions = (entry: StudentNoteEntry) => confirmDeleteId === entry.id
    ? <div className="table-actions">
      <span className="student-note-confirm">Delete this note?</span>
      <Button type="button" size="sm" variant="outline" onClick={() => removeEntry(entry.id)}>Delete</Button>
      <Button type="button" size="sm" variant="outline" onClick={() => setConfirmDeleteId(null)}>Keep</Button>
    </div>
    : <div className="table-actions">
      <button type="button" className="icon-button" aria-label={`Edit note dated ${shortDate(entry.date)}`} onClick={() => openEdit(entry)}><Pencil size={14} /></button>
      <button type="button" className="icon-button" aria-label={`Delete note dated ${shortDate(entry.date)}`} onClick={() => setConfirmDeleteId(entry.id)}><Trash2 size={14} /></button>
    </div>;

  const tableView = <div className="table-scroll">
    <table className="data-table mobile-card-table student-notes-table">
      <thead><tr><th>Date</th><th>Category</th><th>Note</th><th>Updated</th><th>Actions</th></tr></thead>
      <tbody>
        {pageRows.map((entry) => <tr key={entry.id}>
          <td data-label="Date"><strong className="student-note-date">{shortDate(entry.date)}</strong><div className="table-secondary">{weekday(entry.date)}</div></td>
          <td data-label="Category"><span className="student-note-chip" style={{ "--note-hue": hueFor(entry.category) } as CSSProperties}><i />{entry.category}</span></td>
          <td data-label="Note" className="student-note-cell">{noteText(entry)}</td>
          <td data-label="Updated">{stamp(entry.updatedAt)}</td>
          <td data-label="Actions">{actions(entry)}</td>
        </tr>)}
      </tbody>
    </table>
  </div>;

  const tileView = <div className={`student-note-groups ${view}`}>
    {groups.map((group) => <section className="student-note-group" key={group.key}>
      {group.label && <h3 className="student-note-month">{group.label}<span>{group.rows.length}</span></h3>}
      <div className={`student-note-tiles ${view}`}>
        {group.rows.map((entry) => {
          const day = parseDay(entry.date);
          return <article className="card student-note-tile" key={entry.id} style={{ "--note-hue": hueFor(entry.category) } as CSSProperties}>
            <div className="student-note-tile-date" aria-label={shortDate(entry.date)}>
              <span>{day.toLocaleDateString("en-IN", { weekday: "short" })}</span>
              <strong>{day.getDate()}</strong>
              <span>{day.toLocaleDateString("en-IN", { month: "short" })}</span>
              <em>{day.getFullYear()}</em>
            </div>
            <div className="student-note-tile-body">
              <div className="student-note-tile-top"><span className="student-note-chip"><i />{entry.category}</span><span className="student-note-weekday">{weekday(entry.date)}</span></div>
              {noteText(entry)}
              <div className="student-note-tile-foot"><span>Updated {stamp(entry.updatedAt)}</span>{actions(entry)}</div>
            </div>
          </article>;
        })}
      </div>
    </section>)}
  </div>;

  return <>
    <Card className="student-notes-card student-notes-log">
      <div className="card-head">
        <div>
          <h2 className="section-title">{studentName}'s notes</h2>
          <p className="section-description">Add a note whenever something comes up. Every note keeps its own date, so you can look back by date.</p>
        </div>
        <div className="student-notes-head-actions">
          <Button type="button" onClick={openNew}><Plus size={14} />Add note</Button>
          <FileText size={17} />
        </div>
      </div>

      {entries.length > 0 && <div className="student-notes-stats" aria-label="Notes summary">
        <span><strong>{entries.length}</strong> {entries.length === 1 ? "note" : "notes"}</span>
        <span><strong>{notesThisMonth}</strong> this month</span>
        <span>Latest <strong>{shortDate(latestDate)}</strong></span>
      </div>}

      {legacyNotes.trim() && <div className="student-notes-legacy">
        <div><strong>Earlier notes</strong><span>Written before notes were dated.</span><p>{legacyNotes}</p></div>
        <Button type="button" size="sm" variant="outline" onClick={openConvert}><CalendarDays size={14} />Turn into a dated note</Button>
      </div>}

      <div className="toolbar filter-toolbar student-education-toolbar">
        <div className="search-wrap"><Search size={15} /><Input aria-label="Search notes" placeholder="Search notes…" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
        <FilterDrawer activeCount={activeFilters} closeOnChange={false}>
          <Field label="Category"><MultiSelect ariaLabel="Filter notes by category" allLabel="All categories" options={categories} value={categoryFilter} onChange={setCategoryFilter} /></Field>
          <Field label="From date"><Input type="date" aria-label="Notes from date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></Field>
          <Field label="To date"><Input type="date" aria-label="Notes to date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></Field>
          <Field label="Sort by">
            <Select aria-label="Sort notes" value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
              <option value="date-desc">Date (newest first)</option>
              <option value="date-asc">Date (oldest first)</option>
              <option value="updated-desc">Recently updated</option>
              <option value="category">Category (A–Z)</option>
            </Select>
          </Field>
        </FilterDrawer>
        <RecordViewToggle
          value={view}
          onChange={setView}
          label="Student notes"
          screen="student-notes"
          settings={{ search, category: categoryFilter.join("||"), from: fromDate, to: toDate, sortBy }}
        />
        <Badge>{filtered.length} {filtered.length === 1 ? "note" : "notes"}</Badge>
      </div>

      {filtered.length === 0
        ? <EmptyState icon={<FileText size={18} />} title={entries.length ? "No matching notes" : "No dated notes yet"} description={entries.length ? "Try another search or clear the filters." : "Use Add note to record the first one. Pick any date, there is no need to write every day."} />
        : <>
          <PaginationControls page={currentPage} pageSize={pageSize} total={filtered.length} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(0); }} />
          {view === "table" ? tableView : tileView}
          <PaginationControls page={currentPage} pageSize={pageSize} total={filtered.length} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(0); }} />
        </>}
    </Card>

    {modal && <Modal title={modal.mode === "edit" ? "Edit note" : modal.mode === "convert" ? "Turn earlier notes into a dated note" : `New note for ${studentName}`} onClose={closeModal} className="student-note-modal">
      <form className="form-grid" onSubmit={submit}>
        <Field label="Date"><DateInput aria-label="Note date" value={form.date} required onValueChange={(date) => setForm({ ...form, date })} /></Field>
        <Field label="Category">
          <Select aria-label="Note category" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
            {categories.map((category) => <option key={category}>{category}</option>)}
          </Select>
        </Field>
        <Field className="full" label={modal.mode === "convert" ? "Earlier notes (edit if needed)" : "Note"}>
          <textarea
            className="field textarea"
            rows={7}
            autoFocus
            maxLength={MAX_NOTE_LENGTH}
            aria-label="Note text"
            placeholder="What happened, what you observed, a reminder or an update… (Ctrl+Enter to save)"
            value={form.text}
            onChange={(event) => setForm({ ...form, text: event.target.value })}
            onKeyDown={(event) => { if ((event.ctrlKey || event.metaKey) && event.key === "Enter") event.currentTarget.form?.requestSubmit(); }}
          />
        </Field>
        {formError && <div className="alert alert-error full" role="alert">{formError}</div>}
        <div className="modal-actions full">
          <Button type="button" variant="outline" onClick={closeModal}>Cancel</Button>
          <Button type="submit"><Check size={14} />{modal.mode === "edit" ? "Save changes" : "Save note"}</Button>
        </div>
      </form>
    </Modal>}
  </>;
}
