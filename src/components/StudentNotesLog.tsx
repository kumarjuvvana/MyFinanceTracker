import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Check, FileText, LineChart, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, FilterDrawer, Input, Modal, RecordViewToggle, Select, useSavedScreenView, type RecordViewMode } from "./ui";
import { MultiSelect, parseMultiFilter } from "./MultiSelect";
import { PaginationControls } from "./PaginationControls";
import { createId, today } from "../lib/data";
import type { StudentNoteEntry } from "../types";
import { setNoteTrackerLinks, type StudentTracker } from "../lib/studentTrackersApi";
import { applyNoteTracking, NoteTrackerPicker, TrackerDetailModal, TrackerFormModal, TrackingPanel, useStudentTracking, type NoteTrackingChoice } from "./StudentNoteTracking";

const NOTE_CATEGORIES = ["General", "Studies", "Behaviour", "Health", "Activities", "Parent / teacher meeting", "Achievement", "Reminder", "Other"];
const SORTS = ["date-desc", "date-asc", "updated-desc", "category"];
const MAX_NOTE_LENGTH = 20000;
const PREVIEW_LENGTH = 240;

const toneFor = (category: string) => {
  let hash = 0;
  for (const character of category) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return hash % 8;
};
const dayNumber = (value: string) => parseDay(value).toLocaleDateString("en-IN", { day: "2-digit" });
const monthYear = (value: string) => parseDay(value).toLocaleDateString("en-IN", { month: "short", year: "numeric" });
const parseDay = (value: string) => new Date(`${value}T00:00:00`);
const shortDate = (value: string) => parseDay(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const weekday = (value: string) => parseDay(value).toLocaleDateString("en-IN", { weekday: "long" });
const fullDate = (value: string) => parseDay(value).toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
const stamp = (value: string) => new Date(value).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

type Props = {
  studentName: string;
  studentId: string | null;
  legacyNotes: string;
  entries: StudentNoteEntry[];
  onChange: (entries: StudentNoteEntry[], legacyNotes: string) => void;
};

export function StudentNotesLog({ studentName, studentId, legacyNotes, entries, onChange }: Props) {
  const saved = useSavedScreenView("student-notes");
  const [search, setSearch] = useState(saved.search ?? "");
  const [categoryFilter, setCategoryFilter] = useState<string[]>(() => parseMultiFilter(saved.category, "All categories"));
  const [fromDate, setFromDate] = useState(saved.from ?? "");
  const [toDate, setToDate] = useState(saved.to ?? "");
  const [sortBy, setSortBy] = useState(SORTS.includes(saved.sortBy ?? "") ? (saved.sortBy as string) : "date-desc");
  const [view, setView] = useState<RecordViewMode>(saved.view === "grid" || saved.view === "list" ? saved.view : "table");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(15);
  const [editor, setEditor] = useState<{ mode: "add" | "edit" | "convert"; id?: string } | null>(null);
  const tracking = useStudentTracking(studentId);
  const [trackerView, setTrackerView] = useState<string | null>(null);
  const [trackerForm, setTrackerForm] = useState<{ initial: StudentTracker | null } | null>(null);
  const [choices, setChoices] = useState<Record<string, NoteTrackingChoice>>({});
  const [draft, setDraft] = useState({ date: today(), category: "General", text: "" });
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

  const linkedTrackers = (noteId: string) => tracking.data.links
    .filter((link) => link.noteId === noteId)
    .map((link) => tracking.data.trackers.find((tracker) => tracker.id === link.trackerId))
    .filter((tracker): tracker is StudentTracker => Boolean(tracker));

  function openAdd() {
    setChoices({});
    setConfirmDeleteId(null);
    setDraft({ date: today(), category: "General", text: "" });
    setEditor({ mode: "add" });
  }

  function openConvert() {
    setChoices({});
    setDraft({ date: today(), category: "General", text: legacyNotes.trim() });
    setEditor({ mode: "convert" });
  }

  function openEdit(entry: StudentNoteEntry) {
    setChoices(Object.fromEntries(linkedTrackers(entry.id).map((tracker) => [tracker.id, { checked: true, value: "" }])));
    setConfirmDeleteId(null);
    setDraft({ date: entry.date, category: entry.category, text: entry.text });
    setEditor({ mode: "edit", id: entry.id });
  }

  function saveDraft() {
    const text = draft.text.trim();
    if (!editor || !text || !draft.date) return;
    const now = new Date().toISOString();
    const noteId = editor.mode === "edit" && editor.id ? editor.id : createId();
    if (editor.mode === "edit") {
      onChange(entries.map((entry) => entry.id === editor.id ? { ...entry, date: draft.date, category: draft.category, text, updatedAt: now } : entry), legacyNotes);
    } else {
      onChange([...entries, { id: noteId, date: draft.date, category: draft.category, text, createdAt: now, updatedAt: now }], editor.mode === "convert" ? "" : legacyNotes);
    }
    const touchedTracking = Object.values<NoteTrackingChoice>(choices).some((choice) => choice.checked) || linkedTrackers(noteId).length > 0;
    if (studentId && touchedTracking) void applyNoteTracking(tracking, studentId, { id: noteId, date: draft.date, text }, tracking.data.trackers, choices);
    setEditor(null);
  }

  function removeEntry(id: string) {
    if (studentId && linkedTrackers(id).length > 0) void tracking.run(async () => { await setNoteTrackerLinks(studentId, id, []); await tracking.reload(); });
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

  const trackerChips = (noteId: string) => {
    const linked = linkedTrackers(noteId);
    return linked.length ? <div className="st-track-chips">{linked.map((tracker) => <button type="button" key={tracker.id} className="st-track-chip" onClick={() => setTrackerView(tracker.id)} title="Open this tracker"><LineChart size={10} />{tracker.name}</button>)}</div> : null;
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
            <td data-label="Category"><Badge>{entry.category}</Badge></td>
            <td data-label="Note" className="student-note-cell">{noteText(entry)}{trackerChips(entry.id)}</td>
            <td data-label="Updated">{stamp(entry.updatedAt)}</td>
            <td data-label="Actions">{actions(entry)}</td>
          </tr>)}
      </tbody>
    </table>
  </div>;

  const cardView = <div className={`${view === "grid" ? "record-grid-layout student-notes-grid" : "record-list-layout student-notes-list"}`}>
    {pageRows.map((entry) => <Card className={`student-note-card note-tone-${toneFor(entry.category)}${view === "grid" ? " student-note-card-grid" : ""}`} key={entry.id}>
      <div className="student-note-card-head">
        <div className="student-note-date-block" aria-label={fullDate(entry.date)}><strong>{dayNumber(entry.date)}</strong><span>{monthYear(entry.date)}</span></div>
        <div className="student-note-card-meta"><Badge>{entry.category}</Badge><small>{weekday(entry.date)}</small></div>
      </div>
      <div className="student-note-card-body">{noteText(entry)}{trackerChips(entry.id)}</div>
      <div className="student-note-card-foot"><span>Updated {stamp(entry.updatedAt)}</span>{actions(entry)}</div>
    </Card>)}
  </div>;

  return <Card className="student-notes-card student-notes-log">
    <div className="card-head">
      <div>
        <h2 className="section-title">{studentName}'s notes</h2>
        <p className="section-description">Add a note whenever something comes up. Every note keeps its own date, so you can look back by date.</p>
      </div>
      <Button type="button" onClick={openAdd}><Plus size={14} />Add note</Button>
    </div>

    {legacyNotes.trim() && <div className="student-notes-legacy">
      <div><strong>Earlier notes</strong><span>Written before notes were dated.</span><p>{legacyNotes}</p></div>
      <Button type="button" size="sm" variant="outline" onClick={openConvert}><CalendarDays size={14} />Turn into a dated note</Button>
    </div>}

    <TrackingPanel tracking={tracking} studentId={studentId} notes={entries} onOpen={(id) => id === "new" ? setTrackerForm({ initial: null }) : setTrackerView(id)} />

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
      ? <EmptyState icon={<FileText size={18} />} title={entries.length ? "No matching notes" : "No dated notes yet"} description={entries.length ? "Try another search or clear the filters." : "Add the first note above. Pick any date, there is no need to write every day."} />
      : <>
        <PaginationControls page={currentPage} pageSize={pageSize} total={filtered.length} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(0); }} />
        {view === "table" ? tableView : cardView}
        <PaginationControls page={currentPage} pageSize={pageSize} total={filtered.length} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(0); }} />
      </>}
    {studentId && trackerView && <TrackerDetailModal trackerId={trackerView} studentId={studentId} tracking={tracking} notes={entries} onClose={() => setTrackerView(null)} onEdit={(tracker) => setTrackerForm({ initial: tracker })} />}
    {studentId && trackerForm && <TrackerFormModal studentId={studentId} initial={trackerForm.initial} tracking={tracking} onClose={() => setTrackerForm(null)} onSaved={(tracker) => {
      tracking.setData((current) => ({ ...current, trackers: [...current.trackers.filter((item) => item.id !== tracker.id), tracker].sort((a, b) => a.createdAt.localeCompare(b.createdAt)) }));
      setTrackerForm(null);
      if (!trackerForm.initial) setTrackerView(tracker.id);
    }} />}
    {editor && <Modal title={editor.mode === "edit" ? "Edit note" : editor.mode === "convert" ? "Turn earlier notes into a dated note" : "Add note"} onClose={() => setEditor(null)} wide>
      <form className="student-note-form" onSubmit={(event) => { event.preventDefault(); saveDraft(); }}>
        <p className="student-note-form-for">For <strong>{studentName}</strong></p>
        <div className="student-note-form-row">
          <Field label="Date"><Input type="date" aria-label="Note date" value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} /></Field>
          <Field label="Category"><Select aria-label="Note category" value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })}>{categories.map((category) => <option key={category}>{category}</option>)}</Select></Field>
        </div>
        <Field label="Note">
          <textarea
            className="field textarea student-note-input"
            rows={8}
            autoFocus
            maxLength={MAX_NOTE_LENGTH}
            aria-label={`Note for ${studentName}`}
            placeholder="What happened, what you observed, a reminder or an update… (Ctrl+Enter to save)"
            value={draft.text}
            onChange={(event) => setDraft({ ...draft, text: event.target.value })}
            onKeyDown={(event) => { if ((event.ctrlKey || event.metaKey) && event.key === "Enter") saveDraft(); }}
          />
        </Field>
        {studentId && <NoteTrackerPicker trackers={tracking.data.trackers} choices={choices} onChange={setChoices} />}
        <div className="student-note-form-foot">
          <small>{draft.text.length.toLocaleString()} / {MAX_NOTE_LENGTH.toLocaleString()}</small>
          <div className="student-note-form-actions">
            <Button type="button" variant="outline" onClick={() => setEditor(null)}><X size={14} />Cancel</Button>
            <Button type="submit" disabled={!draft.text.trim() || !draft.date}><Check size={14} />{editor.mode === "edit" ? "Save changes" : "Save note"}</Button>
          </div>
        </div>
      </form>
    </Modal>}
  </Card>;
}
