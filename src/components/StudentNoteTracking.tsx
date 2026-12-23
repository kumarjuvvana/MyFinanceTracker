import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, CalendarDays, Check, LineChart, Minus, Pencil, Plus, Target, Trash2, X } from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Select } from "./ui";
import { today } from "../lib/data";
import {
  deleteTracker, deleteTrackerEntry, formatTrackerValue, loadStudentTracking, saveTracker, saveTrackerEntry, setNoteTrackerLinks,
  type EntryDraft, type StudentTracker, type StudentTrackerEntry, type StudentTrackingData, type TrackerDraft, type TrackerStatus, type TrackerUnit,
} from "../lib/studentTrackersApi";
import type { StudentNoteEntry } from "../types";

const EMPTY: StudentTrackingData = { trackers: [], entries: [], links: [] };
const UNIT_LABEL: Record<TrackerUnit, string> = { percent: "Percentage (0–100)", score: "Score", count: "Count" };
const STATUS_LABEL: Record<TrackerStatus, string> = { active: "Active", achieved: "Goal achieved", paused: "Paused" };
const day = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const shortDay = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });

export function useStudentTracking(studentId: string | null) {
  const [data, setData] = useState<StudentTrackingData>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    if (!studentId) { setData(EMPTY); return; }
    setLoading(true);
    setError("");
    try {
      setData(await loadStudentTracking(studentId));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Progress tracking could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => { setData(EMPTY); void reload(); }, [reload]);

  const run = useCallback(async (action: () => Promise<void>) => {
    setError("");
    try {
      await action();
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The change could not be saved.");
      return false;
    }
  }, []);

  return { data, loading, error, setError, reload, run, setData };
}

export type Tracking = ReturnType<typeof useStudentTracking>;

export function entriesOf(data: StudentTrackingData, trackerId: string): StudentTrackerEntry[] {
  return data.entries.filter((entry) => entry.trackerId === trackerId)
    .sort((a, b) => a.entryDate.localeCompare(b.entryDate) || a.createdAt.localeCompare(b.createdAt));
}

function summarize(tracker: StudentTracker, entries: StudentTrackerEntry[]) {
  const valued = entries.filter((entry) => entry.value !== null) as (StudentTrackerEntry & { value: number })[];
  const first = valued[0];
  const latest = valued[valued.length - 1];
  const change = first && latest && first !== latest ? latest.value - first.value : null;
  const improved = change === null || change === 0 ? null : (change > 0) === tracker.higherIsBetter;
  const progress = tracker.targetValue && latest ? Math.max(0, Math.min(100, (latest.value / tracker.targetValue) * 100)) : null;
  return { first, latest, change, improved, progress, lastDate: entries[entries.length - 1]?.entryDate ?? null };
}

function TrendChart({ tracker, entries, large = false }: { tracker: StudentTracker; entries: StudentTrackerEntry[]; large?: boolean }) {
  const points = entries.filter((entry) => entry.value !== null) as (StudentTrackerEntry & { value: number })[];
  if (points.length < 2) return <p className="st-track-chart-empty">Add at least two records with a value to see the trend.</p>;
  const width = 600;
  const height = large ? 210 : 70;
  const pad = large ? { l: 34, r: 12, t: 12, b: 24 } : { l: 4, r: 4, t: 6, b: 6 };
  const times = points.map((point) => new Date(`${point.entryDate}T00:00:00`).getTime());
  const minTime = Math.min(...times);
  const spanTime = Math.max(...times) - minTime || 1;
  const topValue = tracker.unit === "percent" ? 100 : Math.max(tracker.targetValue ?? 0, ...points.map((point) => point.value)) * 1.1 || 1;
  const x = (time: number) => pad.l + ((time - minTime) / spanTime) * (width - pad.l - pad.r);
  const y = (value: number) => pad.t + (1 - value / topValue) * (height - pad.t - pad.b);
  const path = points.map((point, index) => `${index ? "L" : "M"}${x(times[index]).toFixed(1)},${y(point.value).toFixed(1)}`).join(" ");
  const ticks = large ? [0, 0.5, 1].map((fraction) => fraction * topValue) : [];
  return <svg className={`st-track-chart${large ? " is-large" : ""}`} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${tracker.name} trend`} preserveAspectRatio="none">
    {ticks.map((tick) => <g key={tick}><line className="st-track-grid" x1={pad.l} x2={width - pad.r} y1={y(tick)} y2={y(tick)} /><text className="st-track-axis" x={pad.l - 6} y={y(tick) + 3} textAnchor="end">{Math.round(tick)}</text></g>)}
    {large && tracker.targetValue !== null && <g><line className="st-track-target" x1={pad.l} x2={width - pad.r} y1={y(tracker.targetValue)} y2={y(tracker.targetValue)} /><text className="st-track-axis" x={width - pad.r} y={y(tracker.targetValue) - 4} textAnchor="end">Target {tracker.targetValue}</text></g>}
    <path className="st-track-line" d={path} vectorEffect="non-scaling-stroke" />
    {large && points.map((point, index) => <circle key={point.id} className="st-track-dot" cx={x(times[index])} cy={y(point.value)} r={4}><title>{`${day(point.entryDate)}: ${formatTrackerValue(point.value, tracker.unit)}`}</title></circle>)}
    {large && <><text className="st-track-axis" x={pad.l} y={height - 6}>{shortDay(points[0].entryDate)}</text><text className="st-track-axis" x={width - pad.r} y={height - 6} textAnchor="end">{shortDay(points[points.length - 1].entryDate)}</text></>}
  </svg>;
}

function ChangeBadge({ tracker, change }: { tracker: StudentTracker; change: number | null }) {
  if (change === null) return <span className="st-track-change is-flat"><Minus size={12} />No change yet</span>;
  if (change === 0) return <span className="st-track-change is-flat"><Minus size={12} />No change</span>;
  const improved = (change > 0) === tracker.higherIsBetter;
  const amount = `${change > 0 ? "+" : "−"}${formatTrackerValue(Math.abs(change), tracker.unit).replace("%", "")}${tracker.unit === "percent" ? " pts" : ""}`;
  return <span className={`st-track-change ${improved ? "is-good" : "is-bad"}`}>{change > 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}{amount} {improved ? "improved" : "worse"}</span>;
}

export function TrackingPanel({ tracking, studentId, notes, onOpen }: { tracking: Tracking; studentId: string | null; notes: StudentNoteEntry[]; onOpen: (trackerId: string | "new") => void }) {
  const { data, loading, error } = tracking;
  if (!studentId) {
    return <section className="st-track-panel"><div className="st-track-head"><div><h3><LineChart size={15} />Progress tracking</h3><p>Save the first note for this student to start tracking changes over time.</p></div></div></section>;
  }
  return <section className="st-track-panel" aria-label="Progress tracking">
    <div className="st-track-head">
      <div><h3><LineChart size={15} />Progress tracking</h3><p>Follow a topic such as behaviour, focus or reading over time with dated records and percentages. Link notes to a tracker to explain each change.</p></div>
      <Button type="button" size="sm" variant="outline" onClick={() => onOpen("new")}><Plus size={14} />New tracker</Button>
    </div>
    {error && <p className="st-track-error" role="alert">{error}</p>}
    {loading && !data.trackers.length ? <p className="st-track-hint">Loading trackers…</p>
      : data.trackers.length === 0 ? !error && <p className="st-track-hint">No trackers yet. Create one, for example “Behaviour”, then log a percentage whenever you review it.</p>
        : <div className="st-track-cards">{data.trackers.map((tracker) => {
          const entries = entriesOf(data, tracker.id);
          const info = summarize(tracker, entries);
          const linkedNotes = data.links.filter((link) => link.trackerId === tracker.id && notes.some((note) => note.id === link.noteId)).length;
          return <button type="button" key={tracker.id} className={`st-track-card${info.improved === true ? " is-good" : info.improved === false ? " is-bad" : ""}`} onClick={() => onOpen(tracker.id)} aria-label={`Open tracker ${tracker.name}`}>
            <span className="st-track-card-top"><strong>{tracker.name}</strong>{tracker.status !== "active" && <Badge>{STATUS_LABEL[tracker.status]}</Badge>}</span>
            <span className="st-track-card-value">{formatTrackerValue(info.latest?.value ?? null, tracker.unit)}</span>
            <ChangeBadge tracker={tracker} change={info.change} />
            <TrendChart tracker={tracker} entries={entries} />
            {info.progress !== null && <span className="st-track-progress" aria-label={`${Math.round(info.progress)}% of target`}><span style={{ width: `${info.progress}%` }} /></span>}
            <span className="st-track-card-foot">{entries.length} {entries.length === 1 ? "record" : "records"} · {linkedNotes} {linkedNotes === 1 ? "note" : "notes"}{info.lastDate ? ` · ${day(info.lastDate)}` : ""}</span>
          </button>;
        })}</div>}
  </section>;
}

export function TrackerFormModal({ studentId, initial, onClose, onSaved, tracking }: { studentId: string; initial: StudentTracker | null; onClose: () => void; onSaved: (tracker: StudentTracker) => void; tracking: Tracking }) {
  const [draft, setDraft] = useState<TrackerDraft>(initial ?? { studentId, name: "", description: "", unit: "percent", targetValue: null, higherIsBetter: true, status: "active", startDate: today() });
  const [busy, setBusy] = useState(false);
  const valid = draft.name.trim().length > 0 && (draft.unit !== "percent" || draft.targetValue === null || draft.targetValue <= 100);

  async function submit() {
    if (!valid || busy) return;
    setBusy(true);
    let saved: StudentTracker | null = null;
    const ok = await tracking.run(async () => { saved = await saveTracker(draft); });
    setBusy(false);
    if (ok && saved) onSaved(saved);
  }

  return <Modal title={initial ? "Edit tracker" : "New tracker"} onClose={onClose}>
    <form className="student-note-form" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <Field label="What are you tracking?"><Input autoFocus aria-label="Tracker name" maxLength={120} placeholder="e.g. Behaviour, Focus in class, Reading" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></Field>
      <Field label="Description (optional)"><textarea className="field textarea" rows={2} maxLength={1000} aria-label="Tracker description" value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></Field>
      <div className="student-note-form-row">
        <Field label="Measured as"><Select aria-label="Tracker unit" value={draft.unit} onChange={(event) => setDraft({ ...draft, unit: event.target.value as TrackerUnit })}>{(Object.keys(UNIT_LABEL) as TrackerUnit[]).map((unit) => <option key={unit} value={unit}>{UNIT_LABEL[unit]}</option>)}</Select></Field>
        <Field label="Target (optional)"><Input type="number" min={0} max={draft.unit === "percent" ? 100 : undefined} step="any" aria-label="Target value" value={draft.targetValue ?? ""} onChange={(event) => setDraft({ ...draft, targetValue: event.target.value === "" ? null : Number(event.target.value) })} /></Field>
      </div>
      <div className="student-note-form-row">
        <Field label="A higher value is"><Select aria-label="Direction of improvement" value={draft.higherIsBetter ? "better" : "worse"} onChange={(event) => setDraft({ ...draft, higherIsBetter: event.target.value === "better" })}><option value="better">Better (improvement goes up)</option><option value="worse">Worse (improvement goes down)</option></Select></Field>
        <Field label="Status"><Select aria-label="Tracker status" value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as TrackerStatus })}>{(Object.keys(STATUS_LABEL) as TrackerStatus[]).map((status) => <option key={status} value={status}>{STATUS_LABEL[status]}</option>)}</Select></Field>
      </div>
      {tracking.error && <p className="st-track-error" role="alert">{tracking.error}</p>}
      <div className="student-note-form-foot"><span />
        <div className="student-note-form-actions">
          <Button type="button" variant="outline" onClick={onClose}><X size={14} />Cancel</Button>
          <Button type="submit" disabled={!valid || busy}><Check size={14} />{initial ? "Save tracker" : "Create tracker"}</Button>
        </div>
      </div>
    </form>
  </Modal>;
}

export function TrackerDetailModal({ trackerId, tracking, notes, studentId, onClose, onEdit }: { trackerId: string; tracking: Tracking; notes: StudentNoteEntry[]; studentId: string; onClose: () => void; onEdit: (tracker: StudentTracker) => void }) {
  const { data } = tracking;
  const tracker = data.trackers.find((item) => item.id === trackerId);
  const entries = useMemo(() => tracker ? entriesOf(data, tracker.id) : [], [data, tracker]);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [draft, setDraft] = useState({ entryDate: today(), value: "", changeSummary: "", noteId: "" });
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [confirmTracker, setConfirmTracker] = useState(false);
  if (!tracker) return null;
  const info = summarize(tracker, entries);
  const linkedNoteIds = new Set(data.links.filter((link) => link.trackerId === tracker.id).map((link) => link.noteId));
  const noteChoices = notes.filter((note) => linkedNoteIds.has(note.id));
  const noteById = (id: string | null) => id ? notes.find((note) => note.id === id) : undefined;
  const valueNumber = draft.value === "" ? null : Number(draft.value);
  const draftValid = Boolean(draft.entryDate) && (valueNumber !== null ? Number.isFinite(valueNumber) && valueNumber >= 0 && (tracker.unit !== "percent" || valueNumber <= 100) : draft.changeSummary.trim().length > 0);

  function startEntry(entry?: StudentTrackerEntry) {
    setConfirmDelete(null);
    setDraft(entry ? { entryDate: entry.entryDate, value: entry.value === null ? "" : String(entry.value), changeSummary: entry.changeSummary, noteId: entry.noteId ?? "" } : { entryDate: today(), value: "", changeSummary: "", noteId: "" });
    setEditing(entry ? entry.id : "new");
  }

  async function submitEntry() {
    if (!draftValid || !tracker) return;
    const payload: EntryDraft = { ...(editing && editing !== "new" ? { id: editing } : {}), trackerId: tracker.id, entryDate: draft.entryDate, value: valueNumber, changeSummary: draft.changeSummary.trim(), noteId: draft.noteId || null };
    let saved: StudentTrackerEntry | null = null;
    if (await tracking.run(async () => { saved = await saveTrackerEntry(payload); })) {
      const entry = saved as StudentTrackerEntry | null;
      if (entry) tracking.setData((current) => ({ ...current, entries: [...current.entries.filter((item) => item.id !== entry.id), entry] }));
      setEditing(null);
    }
  }

  async function removeEntry(id: string) {
    if (!tracker) return;
    if (await tracking.run(() => deleteTrackerEntry(tracker.id, id))) tracking.setData((current) => ({ ...current, entries: current.entries.filter((item) => item.id !== id) }));
    setConfirmDelete(null);
  }

  async function removeTracker() {
    if (!tracker) return;
    if (await tracking.run(() => deleteTracker(studentId, tracker.id))) {
      tracking.setData((current) => ({ trackers: current.trackers.filter((item) => item.id !== tracker.id), entries: current.entries.filter((item) => item.trackerId !== tracker.id), links: current.links.filter((item) => item.trackerId !== tracker.id) }));
      onClose();
    }
  }

  return <Modal title={`${tracker.name} · progress`} onClose={onClose} wide className="st-track-modal">
    <div className="st-track-detail-top">
      <div className="st-track-stats">
        <div><span>Latest</span><strong>{formatTrackerValue(info.latest?.value ?? null, tracker.unit)}</strong></div>
        <div><span>Started at</span><strong>{formatTrackerValue(info.first?.value ?? null, tracker.unit)}</strong></div>
        <div><span>Change</span><strong><ChangeBadge tracker={tracker} change={info.change} /></strong></div>
        {tracker.targetValue !== null && <div><span><Target size={11} /> Target</span><strong>{formatTrackerValue(tracker.targetValue, tracker.unit)}</strong></div>}
      </div>
      <div className="st-track-detail-actions">
        <Badge>{STATUS_LABEL[tracker.status]}</Badge>
        <Button type="button" size="sm" variant="outline" onClick={() => onEdit(tracker)}><Pencil size={13} />Edit</Button>
        {confirmTracker
          ? <><Button type="button" size="sm" variant="outline" onClick={() => void removeTracker()}>Delete tracker</Button><Button type="button" size="sm" variant="outline" onClick={() => setConfirmTracker(false)}>Keep</Button></>
          : <Button type="button" size="sm" variant="outline" onClick={() => setConfirmTracker(true)}><Trash2 size={13} />Delete</Button>}
      </div>
    </div>
    {tracker.description && <p className="st-track-desc">{tracker.description}</p>}
    <TrendChart tracker={tracker} entries={entries} large />
    {tracking.error && <p className="st-track-error" role="alert">{tracking.error}</p>}

    <div className="st-track-records-head"><h3>Records over time</h3>{editing === null && <Button type="button" size="sm" onClick={() => startEntry()}><Plus size={14} />Add record</Button>}</div>
    {editing !== null && <form className="st-track-entry-form" onSubmit={(event) => { event.preventDefault(); void submitEntry(); }}>
      <Field label="Date"><Input type="date" aria-label="Record date" value={draft.entryDate} onChange={(event) => setDraft({ ...draft, entryDate: event.target.value })} /></Field>
      <Field label={tracker.unit === "percent" ? "Value (%)" : "Value"}><Input type="number" min={0} max={tracker.unit === "percent" ? 100 : undefined} step="any" aria-label="Record value" value={draft.value} onChange={(event) => setDraft({ ...draft, value: event.target.value })} /></Field>
      <Field label="Linked note"><Select aria-label="Linked note" value={draft.noteId} onChange={(event) => setDraft({ ...draft, noteId: event.target.value })}><option value="">None</option>{noteChoices.map((note) => <option key={note.id} value={note.id}>{day(note.date)} · {note.text.slice(0, 40)}</option>)}</Select></Field>
      <Field label="What changed?"><textarea className="field textarea" rows={2} maxLength={2000} aria-label="What changed" placeholder="e.g. Fewer complaints from teachers this week" value={draft.changeSummary} onChange={(event) => setDraft({ ...draft, changeSummary: event.target.value })} /></Field>
      <div className="st-track-entry-actions">
        <Button type="submit" size="sm" disabled={!draftValid}><Check size={14} />{editing === "new" ? "Save record" : "Save changes"}</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setEditing(null)}><X size={14} />Cancel</Button>
      </div>
    </form>}
    {entries.length === 0 ? <EmptyState icon={<LineChart size={18} />} title="No records yet" description="Add the first record to start the timeline." />
      : <div className="table-scroll"><table className="data-table mobile-card-table st-track-table">
        <thead><tr><th>Date</th><th>Value</th><th>Change</th><th>What changed</th><th>Note</th><th>Actions</th></tr></thead>
        <tbody>{[...entries].reverse().map((entry) => {
          const index = entries.indexOf(entry);
          const previous = entries.slice(0, index).reverse().find((item) => item.value !== null);
          const delta = entry.value !== null && previous?.value !== undefined && previous.value !== null ? entry.value - previous.value : null;
          const note = noteById(entry.noteId);
          return <tr key={entry.id}>
            <td data-label="Date"><strong className="student-note-date">{day(entry.entryDate)}</strong></td>
            <td data-label="Value"><strong>{formatTrackerValue(entry.value, tracker.unit)}</strong></td>
            <td data-label="Change">{delta === null ? <span className="table-secondary">First value</span> : <ChangeBadge tracker={tracker} change={delta} />}</td>
            <td data-label="What changed" className="student-note-cell">{entry.changeSummary || "—"}</td>
            <td data-label="Note">{entry.noteId ? note ? <span className="st-track-note-ref"><CalendarDays size={11} />{day(note.date)}<small>{note.text.slice(0, 60)}{note.text.length > 60 ? "…" : ""}</small></span> : <span className="table-secondary">Note removed</span> : "—"}</td>
            <td data-label="Actions">{confirmDelete === entry.id
              ? <div className="table-actions"><Button type="button" size="sm" variant="outline" onClick={() => void removeEntry(entry.id)}>Delete</Button><Button type="button" size="sm" variant="outline" onClick={() => setConfirmDelete(null)}>Keep</Button></div>
              : <div className="table-actions"><button type="button" className="icon-button" aria-label={`Edit record dated ${day(entry.entryDate)}`} onClick={() => startEntry(entry)}><Pencil size={14} /></button><button type="button" className="icon-button" aria-label={`Delete record dated ${day(entry.entryDate)}`} onClick={() => setConfirmDelete(entry.id)}><Trash2 size={14} /></button></div>}</td>
          </tr>;
        })}</tbody>
      </table></div>}
  </Modal>;
}

/** Shown inside the note pop-up: link the note to trackers and optionally log a value for each. */
export type NoteTrackingChoice = { checked: boolean; value: string };
export function NoteTrackerPicker({ trackers, choices, onChange }: { trackers: StudentTracker[]; choices: Record<string, NoteTrackingChoice>; onChange: (choices: Record<string, NoteTrackingChoice>) => void }) {
  if (!trackers.length) return <p className="st-track-hint">Tip: create a tracker (Progress tracking, above the notes) to link notes to changes over time.</p>;
  return <fieldset className="st-track-picker"><legend>Link to progress trackers</legend>
    {trackers.map((tracker) => {
      const choice = choices[tracker.id] ?? { checked: false, value: "" };
      return <div key={tracker.id} className={`st-track-picker-row${choice.checked ? " is-on" : ""}`}>
        <label><input type="checkbox" checked={choice.checked} onChange={(event) => onChange({ ...choices, [tracker.id]: { ...choice, checked: event.target.checked } })} /> {tracker.name}</label>
        {choice.checked && <Input type="number" min={0} max={tracker.unit === "percent" ? 100 : undefined} step="any" aria-label={`Add a ${tracker.name} value`} placeholder={tracker.unit === "percent" ? "Log % (optional)" : "Log value (optional)"} value={choice.value} onChange={(event) => onChange({ ...choices, [tracker.id]: { ...choice, value: event.target.value } })} />}
      </div>;
    })}
  </fieldset>;
}

export async function applyNoteTracking(tracking: Tracking, studentId: string, note: { id: string; date: string; text: string }, trackers: StudentTracker[], choices: Record<string, NoteTrackingChoice>): Promise<void> {
  const trackerIds = trackers.filter((tracker) => choices[tracker.id]?.checked).map((tracker) => tracker.id);
  await tracking.run(async () => {
    await setNoteTrackerLinks(studentId, note.id, trackerIds);
    for (const tracker of trackers) {
      const choice = choices[tracker.id];
      if (!choice?.checked || choice.value.trim() === "") continue;
      const value = Number(choice.value);
      if (!Number.isFinite(value) || value < 0 || (tracker.unit === "percent" && value > 100)) continue;
      await saveTrackerEntry({ trackerId: tracker.id, entryDate: note.date, value, changeSummary: note.text.trim().slice(0, 200), noteId: note.id });
    }
    await tracking.reload();
  });
}
