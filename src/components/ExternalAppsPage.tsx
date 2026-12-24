import { useEffect, useMemo, useState, type CSSProperties, type DragEvent, type FormEvent } from "react";
import {
  AppWindow, Archive, ArchiveRestore, Banknote, BookOpen, Briefcase, CalendarDays, Car,
  Check, Code2, Copy, Database, Eye, FileText, GraduationCap, Grid2X2, GripVertical, Heart, LayoutDashboard, Link2, List, Mail, Monitor,
  Pencil, Plus, Search, Settings2, ShoppingBag, Sparkles, Star, Trash2, X,
  type LucideIcon,
} from "lucide-react";
import { Button, Card, EmptyState, Field, Input, LinkifiedText, Modal } from "./ui";
import { createId, isSafeHttpUrl } from "../lib/data";
import {
  DEFAULT_EXTERNAL_APP_CATEGORIES, MAX_EXTERNAL_APP_FIELDS, MAX_EXTERNAL_APPS, type ExternalAppField, type ExternalAppLink, type ExternalAppTitleFontFamily,
} from "../types";

const DEFAULT_BACKGROUND = "#dcebdd";
const TITLE_FONT_SIZES = [14, 16, 18, 20, 22, 24, 28, 32] as const;
const TITLE_FONT_FAMILIES = [
  { value: "system", label: "System" },
  { value: "dm-sans", label: "DM Sans" },
  { value: "serif", label: "Serif" },
  { value: "mono", label: "Monospace" },
  { value: "rounded", label: "Rounded" },
  { value: "arial", label: "Arial" },
  { value: "verdana", label: "Verdana" },
  { value: "tahoma", label: "Tahoma" },
  { value: "trebuchet", label: "Trebuchet MS" },
  { value: "times", label: "Times New Roman" },
  { value: "consolas", label: "Consolas" },
  { value: "impact", label: "Impact" },
] as const;
const TITLE_FONT_CSS: Record<ExternalAppTitleFontFamily, string> = {
  system: "system-ui, sans-serif",
  "dm-sans": '"DM Sans", Arial, sans-serif',
  serif: "Georgia, serif",
  mono: '"Courier New", monospace',
  rounded: '"Trebuchet MS", Arial, sans-serif',
  arial: "Arial, Helvetica, sans-serif",
  verdana: "Verdana, Geneva, sans-serif",
  tahoma: "Tahoma, Geneva, sans-serif",
  trebuchet: '"Trebuchet MS", Arial, sans-serif',
  times: '"Times New Roman", Times, serif',
  consolas: 'Consolas, "Courier New", monospace',
  impact: 'Impact, "Arial Narrow", sans-serif',
};
const PAGE_SIZE = 12;
const ICONS: Record<string, LucideIcon> = {
  AppWindow, Banknote, BookOpen, Briefcase, CalendarDays, Car, Code2, Database, FileText,
  GraduationCap, Heart, LayoutDashboard, Link2, Mail, Monitor, ShoppingBag, Sparkles, Settings2,
};
const CATEGORY_ICONS: Record<string, string> = {
  Personal: "Heart",
  Finance: "Banknote",
  Development: "Code2",
  "Vehicle Management": "Car",
  "Education & Career": "GraduationCap",
  Productivity: "CalendarDays",
  Other: "AppWindow",
};
type HubFilter = "all" | "favorites" | "recent" | "categories" | "archived";
const HUB_FILTERS: { id: HubFilter; label: string }[] = [
  { id: "all", label: "All Apps" },
  { id: "favorites", label: "Favorites" },
  { id: "recent", label: "Recently Used" },
  { id: "categories", label: "Categories" },
  { id: "archived", label: "Archived" },
];

function getAppCategory(app: Pick<ExternalAppLink, "name" | "url" | "category">) {
  if (app.category) return app.category;
  const identity = `${app.name} ${app.url}`.toLocaleLowerCase();
  if (/\b(car|vehicle|automotive|garage|fuel|fleet|transport)\b/.test(identity)) return "Vehicle Management";
  if (/\b(school|college|course|education|learning|student|training|university)\b/.test(identity)) return "Education & Career";
  if (/\b(github|gitlab|vercel|lovable|supabase|developer|development|code|database|api)\b/.test(identity)) return "Development";
  if (/\b(bank|finance|money|payment|stock|invest|expense|account|budget|bill)\b/.test(identity)) return "Finance";
  if (/\b(calendar|task|project|notion|workspace|drive|mail|document|office)\b/.test(identity)) return "Productivity";
  if (/\b(personal|health|fitness|family|wellness)\b/.test(identity)) return "Personal";
  return "Other";
}

function normalizedUrl(url: string) {
  if (!url.trim()) return "";
  try {
    const parsed = new URL(url.trim());
    parsed.hash = "";
    return parsed.toString().replace(/\/$/, "").toLocaleLowerCase();
  } catch {
    return url.trim().toLocaleLowerCase();
  }
}

function ExternalAppDetails({ app, onClose, onSave }: {
  app: ExternalAppLink;
  onClose: () => void;
  onSave: (app: ExternalAppLink) => Promise<void>;
}) {
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [value, setValue] = useState("");
  const [savingFieldId, setSavingFieldId] = useState<string | null>(null);
  const [copiedFieldId, setCopiedFieldId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const fields = app.fields ?? [];

  function editField(field: ExternalAppField) {
    setEditingFieldId(field.id);
    setLabel(field.label);
    setValue(field.value);
    setCopiedFieldId(null);
    setError("");
  }

  async function copyFieldValue(field: ExternalAppField) {
    setCopiedFieldId(null);
    setError("");
    if (!navigator.clipboard?.writeText) {
      setError("Clipboard access is unavailable in this browser or page.");
      return;
    }
    try {
      await navigator.clipboard.writeText(field.value);
      setCopiedFieldId(field.id);
    } catch (caught) {
      setError(caught instanceof Error ? `Could not copy this value: ${caught.message}` : "Could not copy this value.");
    }
  }

  async function saveField(field: ExternalAppField) {
    const nextLabel = label.trim();
    const nextValue = value.trim();
    if (!nextLabel || nextLabel.length > 80 || !nextValue || nextValue.length > 2048) {
      setError("Enter a label (up to 80 characters) and value (up to 2,048 characters).");
      return;
    }

    const updatedApp = {
      ...app,
      fields: fields.map((entry) => entry.id === field.id
        ? { ...entry, label: nextLabel, value: nextValue }
        : entry),
    };
    setSavingFieldId(field.id);
    setError("");
    try {
      await onSave(updatedApp);
      setEditingFieldId(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save this field.");
    } finally {
      setSavingFieldId(null);
    }
  }

  return <Modal title={app.name} onClose={() => { if (!savingFieldId) onClose(); }} wide className="external-app-details-modal">
    <div className="external-app-details-list">
      {fields.map((field) => <div className="external-app-details-row" key={field.id}>
        {editingFieldId === field.id ? <>
          <div className="external-app-details-editor">
            <Input autoFocus maxLength={80} aria-label={`${field.label} label`} value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Field label" />
            <Input maxLength={2048} aria-label={`${field.label} value`} value={value} onChange={(event) => setValue(event.target.value)} placeholder="Text or a link" />
          </div>
          <div className="external-app-details-actions">
            <Button type="button" size="sm" disabled={Boolean(savingFieldId)} onClick={() => void saveField(field)}>{savingFieldId === field.id ? "Saving…" : "Save"}</Button>
            <Button type="button" size="sm" variant="outline" disabled={Boolean(savingFieldId)} onClick={() => { setEditingFieldId(null); setError(""); }}>Cancel</Button>
          </div>
        </> : <>
          <strong>{field.label}</strong>
          <span className="external-app-details-value"><LinkifiedText>{field.value}</LinkifiedText></span>
          <div className="external-app-details-row-actions">
            <button type="button" className="icon-button" disabled={Boolean(savingFieldId)} aria-label={copiedFieldId === field.id ? `${field.label} copied` : `Copy ${field.label}`} title={copiedFieldId === field.id ? "Copied" : "Copy value"} onClick={() => void copyFieldValue(field)}>{copiedFieldId === field.id ? <Check size={14} /> : <Copy size={14} />}</button>
            <button type="button" className="icon-button" disabled={Boolean(savingFieldId)} aria-label={`Edit ${field.label}`} title="Edit field" onClick={() => editField(field)}><Pencil size={14} /></button>
          </div>
        </>}
      </div>)}
      {error && <div className="alert alert-error" role="alert">{error}</div>}
    </div>
  </Modal>;
}

function ExternalAppEditor({ initial, apps, categories, copyingFromId, onClose, onSave, onDelete }: {
  initial?: ExternalAppLink;
  apps: ExternalAppLink[];
  categories: string[];
  copyingFromId?: string;
  onClose: () => void;
  onSave: (app: ExternalAppLink) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [url, setUrl] = useState(initial?.url ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [category, setCategory] = useState(initial ? getAppCategory(initial) : "Other");
  const [icon, setIcon] = useState(initial?.icon ?? CATEGORY_ICONS[initial ? getAppCategory(initial) : "Other"] ?? "AppWindow");
  const [backgroundColor, setBackgroundColor] = useState(initial?.backgroundColor ?? DEFAULT_BACKGROUND);
  const [titleFontSize, setTitleFontSize] = useState(initial?.titleFontSize ?? 18);
  const [titleColor, setTitleColor] = useState(initial?.titleColor ?? "");
  const [titleFontFamily, setTitleFontFamily] = useState(initial?.titleFontFamily ?? "system");
  const [tags, setTags] = useState((initial?.tags ?? []).join(", "));
  const [fields, setFields] = useState<ExternalAppField[]>(() => initial?.fields?.map((field) => ({ ...field })) ?? []);
  const [isFavorite, setIsFavorite] = useState(initial?.isFavorite ?? false);
  const [isArchived, setIsArchived] = useState(initial?.isArchived ?? false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedUrl = url.trim();
    const normalizedName = trimmedName.toLocaleLowerCase();
    const duplicate = apps.find((app) => app.id !== initial?.id && app.id !== copyingFromId && (
      app.name.trim().toLocaleLowerCase() === normalizedName ||
      Boolean(trimmedUrl) && normalizedUrl(app.url) === normalizedUrl(trimmedUrl)
    ));
    if (!trimmedName || trimmedName.length > 80) {
      setError("Enter an application name between 1 and 80 characters.");
      return;
    }
    if (duplicate) {
      setError(`An application named “${duplicate.name}” or using the same URL already exists.`);
      return;
    }
    if (trimmedUrl && !isSafeHttpUrl(trimmedUrl)) {
      setError("Enter a valid HTTP or HTTPS URL, or leave the link blank.");
      return;
    }
    const normalizedTags = [...new Set(tags.split(",").map((tag) => tag.trim()).filter(Boolean))];
    if (description.trim().length > 240 || normalizedTags.length > 20 || normalizedTags.some((tag) => tag.length > 40)) {
      setError("Description must be at most 240 characters. Add up to 20 tags of at most 40 characters each.");
      return;
    }
    const normalizedFields = fields
      .map((field) => ({ ...field, label: field.label.trim(), value: field.value.trim() }))
      .filter((field) => field.label || field.value);
    if (normalizedFields.length > MAX_EXTERNAL_APP_FIELDS ||
      normalizedFields.some((field) => !field.label || !field.value || field.label.length > 80 || field.value.length > 2048)) {
      setError(`Complete each additional field with a label (up to 80 characters) and value (up to 2,048 characters). Add no more than ${MAX_EXTERNAL_APP_FIELDS} fields.`);
      return;
    }

    setSaving(true);
    setError("");
    try {
      await onSave({
        id: initial && !copyingFromId ? initial.id : createId(),
        name: trimmedName,
        url: trimmedUrl,
        description: description.trim(),
        category,
        icon,
        backgroundColor,
        titleFontSize,
        titleColor: titleColor || undefined,
        titleFontFamily,
        tags: normalizedTags,
        fields: normalizedFields,
        isFavorite,
        isArchived,
        lastOpenedAt: copyingFromId ? undefined : initial?.lastOpenedAt,
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save this application.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteApplication() {
    if (!initial || !window.confirm(`Permanently delete “${initial.name}”? This cannot be undone.`)) return;
    setSaving(true);
    setError("");
    try {
      await onDelete(initial.id);
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete this application.");
    } finally {
      setSaving(false);
    }
  }

  const IconPreview = ICONS[icon] ?? AppWindow;
  function updateField(id: string, patch: Partial<Pick<ExternalAppField, "label" | "value">>) {
    setFields((current) => current.map((field) => field.id === id ? { ...field, ...patch } : field));
    setError("");
  }
  function addField() {
    if (fields.length >= MAX_EXTERNAL_APP_FIELDS) return;
    setFields((current) => [...current, { id: createId(), label: "", value: "" }]);
    setError("");
  }
  const isEditing = Boolean(initial && !copyingFromId);
  return <Modal title={isEditing ? "Edit application" : "Add application"} onClose={() => { if (!saving) onClose(); }} wide>
    <form className="external-app-form" onSubmit={(event) => void submit(event)}>
      <div className="external-app-form-grid">
        <Field label="Application name">
          <Input autoFocus required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} placeholder="For example, Calendar" />
        </Field>
        <Field label="Application URL">
          <Input type="url" maxLength={2048} autoComplete="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://example.com" />
        </Field>
        <Field label="Category">
          <select className="field" value={category} onChange={(event) => setCategory(event.target.value)}>
            {categories.map((entry) => <option key={entry} value={entry}>{entry}</option>)}
          </select>
        </Field>
        <Field label="Application icon">
          <div className="external-app-icon-select"><IconPreview size={17} /><select className="field" value={icon} onChange={(event) => setIcon(event.target.value)}>{Object.keys(ICONS).map((entry) => <option key={entry} value={entry}>{entry}</option>)}</select></div>
        </Field>
        <Field label="Description">
          <Input maxLength={240} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="A short note about this application" />
        </Field>
        <Field label="Tags">
          <Input maxLength={500} value={tags} onChange={(event) => setTags(event.target.value)} placeholder="Separate tags with commas" />
        </Field>
        <Field label="Display color">
          <div className="external-app-color-field"><input className="external-app-color-input" type="color" value={backgroundColor} onChange={(event) => setBackgroundColor(event.target.value)} /><span>{backgroundColor.toUpperCase()}</span></div>
        </Field>
        <Field label="Name text size">
          <select className="field" value={titleFontSize} onChange={(event) => setTitleFontSize(Number(event.target.value))}>
            {TITLE_FONT_SIZES.map((size) => <option key={size} value={size}>{size}px</option>)}
          </select>
        </Field>
        <Field label="Name text color">
          <div className="external-app-title-color-field">
            <input className="external-app-color-input" type="color" aria-label="Application name text color" value={titleColor || "#1e293b"} onChange={(event) => setTitleColor(event.target.value)} />
            <span>{titleColor ? titleColor.toUpperCase() : "Theme default"}</span>
            {titleColor && <button type="button" className="external-app-reset-color" onClick={() => setTitleColor("")}>Reset</button>}
          </div>
        </Field>
        <Field label="Name font family">
          <select className="field" value={titleFontFamily} onChange={(event) => setTitleFontFamily(event.target.value as ExternalAppTitleFontFamily)}>
            {TITLE_FONT_FAMILIES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Field>
        <section className="external-app-fields-section" aria-label="Additional application fields">
          <div className="external-app-fields-heading">
            <div><h3>Additional fields</h3><p className="section-description">Add labeled details, such as an account name or a useful link.</p></div>
            <Button type="button" size="sm" variant="outline" disabled={saving || fields.length >= MAX_EXTERNAL_APP_FIELDS} onClick={addField}><Plus size={13} />Add field</Button>
          </div>
          {fields.map((field, index) => <div className="external-app-field-row" key={field.id}>
            <Input maxLength={80} aria-label={`Field ${index + 1} label`} value={field.label} onChange={(event) => updateField(field.id, { label: event.target.value })} placeholder="e.g. Support portal" />
            <Input maxLength={2048} aria-label={`Field ${index + 1} value`} value={field.value} onChange={(event) => updateField(field.id, { value: event.target.value })} placeholder="Text or a link" />
            <button type="button" className="icon-button external-app-remove-field" disabled={saving} aria-label={`Remove field ${index + 1}`} title="Remove field" onClick={() => { setFields((current) => current.filter((entry) => entry.id !== field.id)); setError(""); }}><X size={14} /></button>
          </div>)}
        </section>
        <label className="external-app-favorite-check"><input type="checkbox" checked={isFavorite} onChange={(event) => setIsFavorite(event.target.checked)} /><Star size={15} /> Favorite application</label>
        {isEditing && <label className="external-app-favorite-check"><input type="checkbox" checked={isArchived} onChange={(event) => setIsArchived(event.target.checked)} />{isArchived ? <ArchiveRestore size={15} /> : <Archive size={15} />}{isArchived ? "Archived (restore on save)" : "Archive on save"}</label>}
      </div>
      <p className="section-description">Applications open in a new tab. Your existing URL is preserved when editing. Without a URL, the card displays the name only.</p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="modal-actions">
        {isEditing && <button type="button" className="external-app-delete-button" disabled={saving} onClick={() => void deleteApplication()}><Trash2 size={14} />Delete application</button>}
        <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? "Saving…" : isEditing ? "Save application" : "Add application"}</Button>
      </div>
    </form>
  </Modal>;
}

function CategoryManager({ categories, apps, onClose, onSave }: {
  categories: string[];
  apps: ExternalAppLink[];
  onClose: () => void;
  onSave: (categories: string[], renames?: { from: string; to: string }[]) => Promise<void>;
}) {
  const [categoryEntries, setCategoryEntries] = useState<{ original: string | null; name: string }[]>(() => categories
    .filter((category) => !DEFAULT_EXTERNAL_APP_CATEGORIES.includes(category as (typeof DEFAULT_EXTERNAL_APP_CATEGORIES)[number]))
    .map((name) => ({ original: name, name })));
  const [newCategory, setNewCategory] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(nextCategories: string[], renames?: { from: string; to: string }[]) {
    setSaving(true);
    setError("");
    try {
      await onSave(nextCategories, renames);
      setCategoryEntries(nextCategories.filter((category) => !DEFAULT_EXTERNAL_APP_CATEGORIES.includes(category as (typeof DEFAULT_EXTERNAL_APP_CATEGORIES)[number]))
        .map((name) => ({ original: name, name })));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save application categories.");
    } finally {
      setSaving(false);
    }
  }

  return <Modal title="Manage categories" onClose={() => { if (!saving) onClose(); }}>
    <div className="external-app-category-manager">
      {categoryEntries.map((entry, index) => <div className="external-app-category-row" key={entry.original ?? `new-${index}`}>
        <Input aria-label={`Category ${entry.name}`} value={entry.name} maxLength={80} onChange={(event) => setCategoryEntries((current) => current.map((category, categoryIndex) => categoryIndex === index ? { ...category, name: event.target.value } : category))} />
        <button type="button" className="icon-button" disabled={saving || Boolean(entry.original && apps.some((app) => app.category === entry.original))} title={entry.original && apps.some((app) => app.category === entry.original) ? "Move applications out of this category before removing it" : "Remove category"} aria-label={`Remove ${entry.name}`} onClick={() => setCategoryEntries((current) => current.filter((_, categoryIndex) => categoryIndex !== index))}><X size={14} /></button>
      </div>)}
      {!categoryEntries.length && <p className="section-description">Add your own categories; built-in categories are always available.</p>}
      <form className="external-app-category-add" onSubmit={(event) => {
        event.preventDefault();
        const value = newCategory.trim();
        if (categoryEntries.length >= MAX_EXTERNAL_APPS || !value || value.length > 80 || categories.some((category) => category.toLocaleLowerCase() === value.toLocaleLowerCase()) ||
          categoryEntries.some((entry) => entry.name.trim().toLocaleLowerCase() === value.toLocaleLowerCase())) {
          setError("Enter a unique category name (up to 80 characters).");
          return;
        }
        setNewCategory("");
        setCategoryEntries((current) => [...current, { original: null, name: value }]);
      }}><Input aria-label="New category name" maxLength={80} value={newCategory} onChange={(event) => setNewCategory(event.target.value)} placeholder="New category name" /><Button type="submit" size="sm" disabled={saving}><Plus size={13} /> Add</Button></form>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="modal-actions">
        <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Close</Button>
        <Button type="button" disabled={saving} onClick={() => {
          const trimmed = categoryEntries.map((entry) => entry.name.trim());
          if (trimmed.some((entry) => !entry) || new Set(trimmed.map((entry) => entry.toLocaleLowerCase())).size !== trimmed.length ||
            trimmed.some((entry) => DEFAULT_EXTERNAL_APP_CATEGORIES.some((builtin) => builtin.toLocaleLowerCase() === entry.toLocaleLowerCase()))) {
            setError("Category names must be non-empty and unique.");
            return;
          }
          const renames = categoryEntries.flatMap((entry, index) => entry.original && entry.original !== trimmed[index]
            ? [{ from: entry.original, to: trimmed[index] }]
            : []);
          const renamedCategories = new Set(renames.map((entry) => entry.from));
          const removedInUse = categories.find((category) =>
            !DEFAULT_EXTERNAL_APP_CATEGORIES.includes(category as (typeof DEFAULT_EXTERNAL_APP_CATEGORIES)[number]) &&
            !trimmed.includes(category) && !renamedCategories.has(category) &&
            apps.some((app) => app.category === category));
          if (removedInUse) {
            setError(`Move applications out of “${removedInUse}” before removing that category.`);
            return;
          }
          void save(trimmed, renames);
        }}>Save categories</Button>
      </div>
    </div>
  </Modal>;
}

export function ExternalAppsPage({ apps, categories: savedCategories, saving, onSave, onDelete, onReorder, onOpen, onSaveCategories }: {
  apps: ExternalAppLink[];
  categories: string[];
  saving: boolean;
  onSave: (app: ExternalAppLink) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onReorder: (apps: ExternalAppLink[]) => Promise<void>;
  onOpen: (id: string) => Promise<void>;
  onSaveCategories: (categories: string[], renames?: { from: string; to: string }[]) => Promise<void>;
}) {
  const [editorOpen, setEditorOpen] = useState(false);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [editing, setEditing] = useState<ExternalAppLink | undefined>();
  const [copyingFromId, setCopyingFromId] = useState<string | undefined>();
  const [detailsApp, setDetailsApp] = useState<ExternalAppLink | undefined>();
  const [actionError, setActionError] = useState("");
  const [filter, setFilter] = useState<HubFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [groupByCategory, setGroupByCategory] = useState(false);
  const [page, setPage] = useState(0);
  const [draggedAppId, setDraggedAppId] = useState<string | null>(null);

  const categories = useMemo(() => [...new Set([
    ...DEFAULT_EXTERNAL_APP_CATEGORIES,
    ...savedCategories,
    ...apps.map(getAppCategory),
  ])].sort((a, b) => a.localeCompare(b)), [savedCategories, apps]);
  const activeApps = apps.filter((app) => !app.isArchived);
  const archivedApps = apps.filter((app) => app.isArchived);
  const filteredApps = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    let matches = apps.filter((app) => {
      if (filter === "archived") return Boolean(app.isArchived);
      if (app.isArchived) return false;
      if (filter === "favorites" && !app.isFavorite) return false;
      if (filter === "recent" && !app.lastOpenedAt) return false;
      if (categoryFilter && getAppCategory(app) !== categoryFilter) return false;
      if (!query) return true;
      return [app.name, app.description ?? "", getAppCategory(app), ...(app.tags ?? []),
        ...(app.fields?.flatMap((field) => [field.label, field.value]) ?? [])]
        .join(" ").toLocaleLowerCase().includes(query);
    });
    if (filter === "recent") matches = matches.sort((a, b) => (b.lastOpenedAt ?? "").localeCompare(a.lastOpenedAt ?? ""));
    return matches;
  }, [apps, categoryFilter, filter, search]);
  const pageCount = Math.max(1, Math.ceil(filteredApps.length / PAGE_SIZE));
  const pageApps = filteredApps.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  useEffect(() => {
    setPage((current) => Math.min(current, pageCount - 1));
  }, [pageCount]);
  const displayGroups = groupByCategory
    ? [...new Set(pageApps.map(getAppCategory))].map((category) => ({
      category,
      apps: pageApps.filter((app) => getAppCategory(app) === category),
    }))
    : [{ category: "", apps: pageApps }];

  function openEditor(app?: ExternalAppLink, copySource?: ExternalAppLink) {
    setActionError("");
    setCopyingFromId(copySource?.id);
    setEditing(copySource ? {
      ...copySource,
      name: `${copySource.name.slice(0, 73)} (copy)`,
      fields: copySource.fields?.map((field) => ({ ...field, id: createId() })),
      isFavorite: false,
      isArchived: false,
      lastOpenedAt: undefined,
    } : app);
    setEditorOpen(true);
  }

  async function saveApp(app: ExternalAppLink) {
    await onSave(app);
    setEditorOpen(false);
    setEditing(undefined);
    setCopyingFromId(undefined);
  }

  async function saveDetails(app: ExternalAppLink) {
    await onSave(app);
    setDetailsApp(app);
  }

  async function reorderApp(sourceId: string, targetId: string) {
    if (sourceId === targetId || saving) return;
    const visible = [...filteredApps];
    const sourceIndex = visible.findIndex((app) => app.id === sourceId);
    const targetIndex = visible.findIndex((app) => app.id === targetId);
    if (sourceIndex < 0 || targetIndex < 0) return;
    const [movedApp] = visible.splice(sourceIndex, 1);
    visible.splice(targetIndex, 0, movedApp);
    let visibleIndex = 0;
    const visibleIds = new Set(filteredApps.map((app) => app.id));
    const reordered = apps.map((app) => visibleIds.has(app.id) ? visible[visibleIndex++] : app);
    setActionError("");
    try {
      await onReorder(reordered);
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : "Could not save application order.");
    }
  }

  function startDragging(event: DragEvent<HTMLButtonElement>, appId: string) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", appId);
    setDraggedAppId(appId);
  }

  function dropOnCard(event: DragEvent<HTMLElement>, targetId: string) {
    event.preventDefault();
    const sourceId = event.dataTransfer.getData("text/plain") || draggedAppId;
    if (sourceId) void reorderApp(sourceId, targetId);
    setDraggedAppId(null);
  }

  function selectFilter(next: HubFilter) {
    setFilter(next);
    setCategoryFilter("");
    setPage(0);
  }

  async function trackOpen(id: string) {
    try {
      await onOpen(id);
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : "Could not update application usage.");
    }
  }

  function renderAppCard(app: ExternalAppLink) {
    const appCategory = getAppCategory(app);
    const Icon = ICONS[app.icon ?? ""] ?? ICONS[CATEGORY_ICONS[appCategory]] ?? AppWindow;
    const cardContent = <>
      <div className="external-app-card-icon" style={{ backgroundColor: `${app.backgroundColor}30`, color: app.backgroundColor }}><Icon size={20} /></div>
      <div className="external-app-card-content">
        <div className="external-app-card-title"><strong style={{ fontFamily: TITLE_FONT_CSS[app.titleFontFamily ?? "system"] }}>{app.name}</strong></div>
      </div>
    </>;
    return <Card
      key={app.id}
      className={`external-app-card external-app-${view}${app.url && !app.isArchived ? " is-launchable" : ""}${draggedAppId === app.id ? " is-dragging" : ""}`}
      style={{
        "--external-app-color": app.backgroundColor,
        "--external-app-title-size": `${app.titleFontSize ?? 18}px`,
        ...(app.titleColor ? { "--external-app-title-color": app.titleColor } : {}),
      } as CSSProperties}
      onDragOver={(event) => { if (draggedAppId) event.preventDefault(); }}
      onDrop={(event) => dropOnCard(event, app.id)}
    >
      {app.url && !app.isArchived
        ? <a className="external-app-card-link" href={app.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${app.name}`} onClick={() => void trackOpen(app.id)}>{cardContent}</a>
        : <div className="external-app-card-static">{cardContent}</div>}
      <div className="external-app-card-actions">
        <button type="button" className="icon-button external-app-drag-handle" draggable={!saving} disabled={saving || filter === "recent"} aria-label={`Drag ${app.name} to reorder`} title="Drag to reorder" onDragStart={(event) => startDragging(event, app.id)} onDragEnd={() => setDraggedAppId(null)}><GripVertical size={13} /></button>
        {app.fields?.length ? <button type="button" className="icon-button" disabled={saving} aria-label={`View ${app.name} details`} title="View details" onClick={() => setDetailsApp(app)}><Eye size={14} /></button> : null}
        <button type="button" className="icon-button" disabled={saving || apps.length >= MAX_EXTERNAL_APPS} aria-label={`Copy ${app.name}`} title={apps.length >= MAX_EXTERNAL_APPS ? "Maximum number of applications reached" : "Copy application"} onClick={() => openEditor(undefined, app)}><Copy size={13} /></button>
        <button type="button" className="icon-button" disabled={saving} aria-label={`Edit ${app.name}`} title="Edit application" onClick={() => openEditor(app)}><Pencil size={13} /></button>
      </div>
    </Card>;
  }

  return <>
    <div className="external-app-hub-header">
      <div className="page-head-with-icon"><span className="page-head-icon" aria-hidden="true"><AppWindow size={20} /></span><div className="page-head-text"><p className="eyebrow">Your workspace</p><h1 className="page-title">External Applications</h1><p className="page-subtitle">Manage and access your connected applications.</p></div></div>
      <Button type="button" disabled={saving || apps.length >= MAX_EXTERNAL_APPS} onClick={() => openEditor()}><Plus size={14} /> Add Application</Button>
    </div>
    {actionError && <div className="alert alert-error" role="alert">{actionError}</div>}
    <div className="external-app-toolbar">
      <label className="external-app-search"><Search size={16} /><Input value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} aria-label="Search applications" placeholder="Search name, description, category, or tags…" /></label>
      <div className="external-app-view-toggle" aria-label="Application layout">
        <button type="button" className={view === "grid" ? "active" : ""} aria-label="Grid view" aria-pressed={view === "grid"} onClick={() => setView("grid")}><Grid2X2 size={15} /></button>
        <button type="button" className={view === "list" ? "active" : ""} aria-label="List view" aria-pressed={view === "list"} onClick={() => setView("list")}><List size={15} /></button>
      </div>
    </div>
    <div className="external-app-tabs" role="tablist" aria-label="Application filters">
      {HUB_FILTERS.map(({ id, label }) => {
        const count = id === "all" ? activeApps.length
          : id === "favorites" ? activeApps.filter((app) => app.isFavorite).length
            : id === "recent" ? activeApps.filter((app) => app.lastOpenedAt).length
              : id === "archived" ? archivedApps.length : categories.length;
        return <button type="button" role="tab" aria-selected={filter === id} className={filter === id ? "active" : ""} key={id} onClick={() => selectFilter(id)}>{label}<span>{count}</span></button>;
      })}
      <button type="button" className="external-app-manage-categories" onClick={() => setCategoryManagerOpen(true)}><Settings2 size={13} />Manage categories</button>
      {filter === "categories" && <button type="button" className={`external-app-group-toggle${groupByCategory ? " active" : ""}`} onClick={() => setGroupByCategory((current) => !current)}>{groupByCategory ? "Grouped by category" : "Group by category"}</button>}
    </div>
    {filter === "categories" && <div className="external-app-category-filters"><button type="button" className={!categoryFilter ? "active" : ""} onClick={() => { setCategoryFilter(""); setPage(0); }}>All categories</button>{categories.map((category) => <button type="button" key={category} className={categoryFilter === category ? "active" : ""} onClick={() => { setCategoryFilter(category); setPage(0); }}>{category}<span>{activeApps.filter((app) => getAppCategory(app) === category).length}</span></button>)}</div>}
    {filter === "recent" && <p className="external-app-recent-note">Applications are listed by latest open activity on this device account.</p>}
    {filteredApps.length ? <div className={`external-app-results external-app-${view}-grid`}>
      {displayGroups.map(({ category, apps: groupApps }) => <section className="external-app-result-group" key={category || "all"}>
        {category && <h2>{category}</h2>}
        <div className={`external-app-grid external-app-${view}`}>{groupApps.map((app) => renderAppCard(app))}</div>
      </section>)}
    </div> : <Card><EmptyState
      icon={filter === "favorites" ? <Star size={18} /> : filter === "recent" ? <CalendarDays size={18} /> : <Search size={18} />}
      title={search ? "No matching applications" : filter === "archived" ? "No archived applications" : filter === "favorites" ? "No favorite applications" : filter === "recent" ? "No recently used applications" : "No applications yet"}
      description={search ? "Try another name, description, category, or tag." : filter === "archived" ? "Archived applications will appear here and can be restored from Edit." : filter === "favorites" ? "Mark applications as favorites from Edit." : filter === "recent" ? "Open an application to see it here." : "Add your first application to create a shortcut."}
    /></Card>}
    {pageCount > 1 && <div className="external-app-pagination"><span>Showing {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, filteredApps.length)} of {filteredApps.length}</span><div><Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage((current) => current - 1)}>Previous</Button><span>Page {page + 1} of {pageCount}</span><Button size="sm" variant="outline" disabled={page >= pageCount - 1} onClick={() => setPage((current) => current + 1)}>Next</Button></div></div>}
    {editorOpen && <ExternalAppEditor key={copyingFromId ? `copy-${copyingFromId}` : editing?.id ?? "new"} initial={editing} apps={apps} categories={categories} copyingFromId={copyingFromId} onClose={() => { setEditorOpen(false); setCopyingFromId(undefined); }} onSave={saveApp} onDelete={onDelete} />}
    {detailsApp && <ExternalAppDetails app={detailsApp} onClose={() => setDetailsApp(undefined)} onSave={saveDetails} />}
    {categoryManagerOpen && <CategoryManager categories={categories} apps={apps} onClose={() => setCategoryManagerOpen(false)} onSave={onSaveCategories} />}
  </>;
}
