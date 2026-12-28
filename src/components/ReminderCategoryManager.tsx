import { useMemo, useState } from "react";
import { Bell, Check, Eye, FolderOpen, Pencil, Plus, Search, StickyNote, Tags, Trash2, X } from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, Input, Select } from "./ui";
import { REMINDER_CATEGORIES, type Reminder } from "../types";

interface CategoryRow {
  name: string;
  builtIn: boolean;
  saved: boolean;
  notes: number;
  reminders: number;
  open: number;
  overdue: number;
  alerts: number;
}

type Filter = "all" | "custom" | "built-in" | "unused";
type Sort = "name" | "most-used" | "least-used";

const BUILT_IN = new Set<string>(REMINDER_CATEGORIES.map((entry) => entry.toLocaleLowerCase()));
const same = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
const categoryOf = (reminder: Reminder) => reminder.category?.trim() || "General";

function hueOf(name: string) {
  let hash = 0;
  for (const character of name.toLocaleLowerCase()) hash = (hash * 31 + character.charCodeAt(0)) % 360;
  return hash;
}

export function ReminderCategoryManager({ reminders, savedCategories, today, onAdd, onRename, onDelete, onViewRecords }: {
  reminders: Reminder[];
  savedCategories: string[];
  today: string;
  onAdd: (name: string) => void;
  onRename: (oldName: string, newName: string) => void;
  onDelete: (name: string, moveTo: string) => void;
  onViewRecords: (name: string) => void;
}) {
  const [name, setName] = useState("");
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string } | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("name");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [moveTo, setMoveTo] = useState("General");

  const rows = useMemo<CategoryRow[]>(() => {
    const names = new Map<string, string>();
    [...REMINDER_CATEGORIES, ...savedCategories, ...reminders.map(categoryOf)].forEach((entry) => {
      const key = entry.trim().toLocaleLowerCase();
      if (key && !names.has(key)) names.set(key, entry.trim());
    });
    return [...names.values()].map((entry) => {
      const records = reminders.filter((reminder) => same(categoryOf(reminder), entry));
      const isNoteRecord = (reminder: Reminder) => reminder.kind === "note";
      return {
        name: entry,
        builtIn: BUILT_IN.has(entry.toLocaleLowerCase()),
        saved: savedCategories.some((saved) => same(saved, entry)),
        notes: records.filter(isNoteRecord).length,
        reminders: records.filter((reminder) => !isNoteRecord(reminder)).length,
        open: records.filter((reminder) => !reminder.completed && !isNoteRecord(reminder)).length,
        overdue: records.filter((reminder) => !reminder.completed && !isNoteRecord(reminder) && reminder.date && reminder.date < today).length,
        alerts: records.filter((reminder) => reminder.alerts === true && !reminder.completed).length,
      };
    });
  }, [reminders, savedCategories, today]);

  const totalRecords = reminders.length || 1;
  const query = search.trim().toLocaleLowerCase();
  const visible = rows
    .filter((row) => !query || row.name.toLocaleLowerCase().includes(query))
    .filter((row) => filter === "all" || (filter === "custom" && !row.builtIn) || (filter === "built-in" && row.builtIn) || (filter === "unused" && row.notes + row.reminders === 0))
    .sort((a, b) => sort === "most-used" ? (b.notes + b.reminders) - (a.notes + a.reminders) || a.name.localeCompare(b.name)
      : sort === "least-used" ? (a.notes + a.reminders) - (b.notes + b.reminders) || a.name.localeCompare(b.name)
      : a.name.localeCompare(b.name));

  const customCount = rows.filter((row) => !row.builtIn).length;
  const unusedCount = rows.filter((row) => row.notes + row.reminders === 0).length;

  function validate(candidate: string, ignore?: string): string | null {
    const trimmed = candidate.trim();
    if (!trimmed) return "Enter a category name.";
    if (trimmed.length > 80) return "Keep the name to 80 characters or fewer.";
    if (rows.some((row) => same(row.name, trimmed) && !(ignore && same(row.name, ignore)))) return `"${trimmed}" already exists.`;
    return null;
  }

  function submitAdd(event: React.FormEvent) {
    event.preventDefault();
    const problem = validate(name);
    if (problem) { setMessage({ tone: "error", text: problem }); return; }
    onAdd(name.trim());
    setMessage({ tone: "ok", text: `Added "${name.trim()}".` });
    setName("");
  }

  function submitRename(row: CategoryRow) {
    const problem = validate(renameValue, row.name);
    if (problem) { setMessage({ tone: "error", text: problem }); return; }
    if (!same(renameValue, row.name) || renameValue.trim() !== row.name) {
      onRename(row.name, renameValue.trim());
      setMessage({ tone: "ok", text: `Renamed "${row.name}" to "${renameValue.trim()}"${row.notes + row.reminders ? ` and updated ${row.notes + row.reminders} ${row.notes + row.reminders === 1 ? "record" : "records"}` : ""}.` });
    }
    setRenaming(null);
  }

  function confirmDelete(row: CategoryRow) {
    onDelete(row.name, moveTo);
    setMessage({ tone: "ok", text: `Deleted "${row.name}"${row.notes + row.reminders ? `; ${row.notes + row.reminders} ${row.notes + row.reminders === 1 ? "record moved" : "records moved"} to "${moveTo}"` : ""}.` });
    setDeleting(null);
  }

  return <div className="rcm">
    <div className="rcm-stats" aria-label="Category summary">
      <div><span>Categories</span><strong>{rows.length}</strong></div>
      <div><span>Custom</span><strong>{customCount}</strong></div>
      <div><span>In use</span><strong>{rows.length - unusedCount}</strong></div>
      <div><span>Unused</span><strong>{unusedCount}</strong></div>
    </div>

    <Card className="rcm-add">
      <form className="rcm-add-form" onSubmit={submitAdd}>
        <Field label="New category"><Input maxLength={80} placeholder="e.g. Travel, Family, Vehicle" value={name} onChange={(event) => { setName(event.target.value); if (message) setMessage(null); }} aria-label="New category name" /></Field>
        <Button type="submit"><Plus size={14} />Add category</Button>
      </form>
      <p className="rcm-hint">Your categories appear in the category list when you add or edit a note or reminder. Built-in categories can't be renamed or deleted.</p>
      {message && <div className={`rcm-message rcm-${message.tone}`} role={message.tone === "error" ? "alert" : "status"}>{message.text}</div>}
    </Card>

    <div className="toolbar filter-toolbar rcm-toolbar">
      <div className="search-wrap"><Search size={15} /><Input aria-label="Search categories" placeholder="Search categories..." value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      <Field label="Show"><Select aria-label="Filter categories" value={filter} onChange={(event) => setFilter(event.target.value as Filter)}><option value="all">All categories</option><option value="custom">My categories</option><option value="built-in">Built-in</option><option value="unused">Unused</option></Select></Field>
      <Field label="Sort by"><Select aria-label="Sort categories" value={sort} onChange={(event) => setSort(event.target.value as Sort)}><option value="name">Name (A–Z)</option><option value="most-used">Most used</option><option value="least-used">Least used</option></Select></Field>
      <Badge>{visible.length}</Badge>
    </div>

    {visible.length ? <div className="rcm-list">{visible.map((row) => {
      const used = row.notes + row.reminders;
      const share = Math.round((used / totalRecords) * 100);
      const hue = hueOf(row.name);
      const editing = renaming === row.name;
      const confirming = deleting === row.name;
      return <Card className="rcm-row" key={row.name}>
        <div className="rcm-main">
          <span className="rcm-avatar" style={{ background: `hsl(${hue} 70% 92%)`, color: `hsl(${hue} 60% 30%)`, borderColor: `hsl(${hue} 55% 78%)` }} aria-hidden="true">{row.name.slice(0, 1).toLocaleUpperCase()}</span>
          <div className="rcm-text">
            {editing
              ? <form className="rcm-rename" onSubmit={(event) => { event.preventDefault(); submitRename(row); }}>
                  <Input autoFocus maxLength={80} aria-label={`New name for ${row.name}`} value={renameValue} onChange={(event) => setRenameValue(event.target.value)} />
                  <Button type="submit" size="sm"><Check size={13} />Save</Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setRenaming(null)}><X size={13} />Cancel</Button>
                </form>
              : <div className="rcm-name"><strong>{row.name}</strong>{row.builtIn ? <Badge>Built-in</Badge> : !row.saved ? <Badge>From records</Badge> : <Badge>Custom</Badge>}</div>}
            <div className="rcm-chips">
              <span title="Notes"><StickyNote size={12} />{row.notes} {row.notes === 1 ? "note" : "notes"}</span>
              <span title="Reminders"><Bell size={12} />{row.reminders} {row.reminders === 1 ? "reminder" : "reminders"}</span>
              {row.open > 0 && <span>{row.open} open</span>}
              {row.overdue > 0 && <span className="rcm-warn">{row.overdue} overdue</span>}
              {row.alerts > 0 && <span className="rcm-alert">{row.alerts} with alerts</span>}
            </div>
            <div className="rcm-bar" title={`${share}% of all notes and reminders`} aria-hidden="true"><i style={{ width: `${Math.max(used ? 3 : 0, share)}%`, background: `hsl(${hue} 65% 52%)` }} /></div>
          </div>
          <div className="rcm-actions">
            <Button type="button" size="sm" variant="outline" disabled={!used} onClick={() => onViewRecords(row.name)} title={used ? "Show these records" : "No records in this category"}><Eye size={13} />View</Button>
            {!row.builtIn && <Button type="button" size="sm" variant="outline" onClick={() => { setRenaming(row.name); setRenameValue(row.name); setDeleting(null); setMessage(null); }} aria-label={`Rename ${row.name}`}><Pencil size={13} />Rename</Button>}
            {!row.builtIn && <Button type="button" size="sm" variant="outline" className="rcm-danger" onClick={() => { setDeleting(row.name); setMoveTo("General"); setRenaming(null); setMessage(null); }} aria-label={`Delete ${row.name}`}><Trash2 size={13} /></Button>}
          </div>
        </div>
        {confirming && <div className="rcm-confirm" role="group" aria-label={`Delete ${row.name}`}>
          <p>{used ? <>This category has <b>{used}</b> {used === 1 ? "record" : "records"}. Move {used === 1 ? "it" : "them"} to another category, then delete <b>{row.name}</b>.</> : <>Delete <b>{row.name}</b>? No notes or reminders use it.</>}</p>
          {used > 0 && <Field label="Move records to"><Select aria-label="Move records to" value={moveTo} onChange={(event) => setMoveTo(event.target.value)}>{rows.filter((entry) => !same(entry.name, row.name)).sort((a, b) => a.name.localeCompare(b.name)).map((entry) => <option key={entry.name} value={entry.name}>{entry.name}</option>)}</Select></Field>}
          <div className="rcm-confirm-actions"><Button type="button" size="sm" className="rcm-danger-solid" onClick={() => confirmDelete(row)}><Trash2 size={13} />Delete category</Button><Button type="button" size="sm" variant="outline" onClick={() => setDeleting(null)}>Keep it</Button></div>
        </div>}
      </Card>;
    })}</div> : <Card><EmptyState icon={<Tags size={18} />} title={rows.length ? "No matching categories" : "No categories yet"} description={rows.length ? "Try another search or filter." : "Add a category above to group your notes and reminders."} /></Card>}
    <p className="rcm-foot"><FolderOpen size={13} /> Deleted categories are kept in the archive so they can be restored.</p>
  </div>;
}
