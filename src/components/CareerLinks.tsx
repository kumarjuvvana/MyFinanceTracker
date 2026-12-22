import { useMemo, useState, type FormEvent } from "react";
import { Download, Eye, ExternalLink, FileText, Link2, NotebookText, Plus, Search, Trash2 } from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Select } from "./ui";
import type { CareerLink, CareerLinkSection, DocumentAttachment } from "../types";

export interface CareerTarget {
  section: CareerLinkSection;
  recordId: string;
  title: string;
  subtitle: string;
}

export const SECTION_LABELS: Record<CareerLinkSection, string> = {
  education: "Education",
  qualification: "Qualification",
  experience: "Work history",
  skill: "Skill",
  general: "General profile",
};

export const targetKey = (section: CareerLinkSection, recordId: string) => `${section}:${recordId}`;

function words(text: string): string[] {
  return [...new Set(text.toLocaleLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length >= 3))];
}

function relevance(target: CareerTarget | undefined, document: DocumentAttachment): number {
  if (!target) return 0;
  const haystack = [document.title, document.issuingAuthority, document.documentType, document.notes, document.personName, ...(document.tags ?? [])].join(" ").toLocaleLowerCase();
  return words(`${target.title} ${target.subtitle}`).filter((word) => haystack.includes(word)).length;
}

function safeHref(url: string): string {
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function LinkedItems({ links, documents, documentsLoaded, onOpenDocuments, onPreview, onDownload, onDelete }: {
  links: CareerLink[];
  documents: DocumentAttachment[];
  documentsLoaded: boolean;
  onOpenDocuments: () => void;
  onPreview: (documentId: string) => void;
  onDownload?: (documentId: string) => void;
  onDelete?: (link: CareerLink) => void;
}) {
  if (!links.length) return null;
  return <div className="career-link-list">{links.map((link) => {
    const document = link.kind === "document" ? documents.find((entry) => entry.id === link.documentId) : undefined;
    const missing = link.kind === "document" && documentsLoaded && !document;
    const title = link.label || document?.title || link.documentTitle || link.url || "Linked item";
    const meta = link.kind === "document"
      ? [document?.documentType, document?.issuingAuthority, document?.issueDate ? `Issued ${document.issueDate}` : "", document?.isArchived ? "Archived" : ""].filter(Boolean).join(" · ")
      : link.kind === "url" ? link.url : "";
    return <div className={`career-link-item is-${link.kind}${missing ? " is-missing" : ""}`} key={link.id}>
      <span className="career-link-icon">{link.kind === "document" ? <FileText size={15} /> : link.kind === "url" ? <Link2 size={15} /> : <NotebookText size={15} />}</span>
      <div className="career-link-main">
        <strong>{title}</strong>
        {meta && <span>{meta}</span>}
        {missing && <span className="career-link-warning">This document is no longer in the Documents screen.</span>}
        {link.notes && <span className="career-link-notes">{link.notes}</span>}
      </div>
      <div className="career-link-actions">
        {link.kind === "document" && <button type="button" className="icon-button" aria-label={`Preview ${title}`} title="Preview here (read from your Documents storage, nothing is copied)" onClick={() => onPreview(link.documentId)}><Eye size={14} /></button>}
        {link.kind === "document" && onDownload && !missing && <button type="button" className="icon-button" aria-label={`Download ${title}`} title="Download the attached file" onClick={() => onDownload(link.documentId)}><Download size={14} /></button>}
        {link.kind === "document" && <button type="button" className="icon-button" aria-label={`Show ${title} in the Documents screen`} title="Go to the Documents screen" onClick={onOpenDocuments}><ExternalLink size={14} /></button>}
        {link.kind === "url" && link.url && <a className="icon-button" href={safeHref(link.url)} target="_blank" rel="noopener noreferrer" aria-label={`Open ${title}`}><ExternalLink size={14} /></a>}
        {onDelete && <button type="button" className="icon-button" aria-label={`Remove link ${title}`} title="Remove this link (the document itself is not deleted)" onClick={() => onDelete(link)}><Trash2 size={14} /></button>}
      </div>
    </div>;
  })}</div>;
}

export function CareerLinkModal({ targets, documents, documentsLoaded, initialTarget, existing, onSave, onClose }: {
  targets: CareerTarget[];
  documents: DocumentAttachment[];
  documentsLoaded: boolean;
  initialTarget: { section: CareerLinkSection; recordId: string };
  existing: CareerLink[];
  onSave: (link: Omit<CareerLink, "id" | "createdAt">) => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<CareerLink["kind"]>("document");
  const [target, setTarget] = useState(targetKey(initialTarget.section, initialTarget.recordId));
  const [query, setQuery] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [section, recordId] = target.split(":") as [CareerLinkSection, string];
  const targetInfo = targets.find((entry) => entry.section === section && entry.recordId === recordId);
  const alreadyLinked = new Set(existing.filter((link) => link.section === section && link.recordId === recordId && link.kind === "document").map((link) => link.documentId));

  const candidates = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return documents
      .filter((document) => document.isArchived !== true)
      .filter((document) => !needle || [document.title, document.personName, document.documentType, document.issuingAuthority, ...(document.tags ?? [])].join(" ").toLocaleLowerCase().includes(needle))
      .map((document) => ({ document, score: relevance(targetInfo, document) }))
      .sort((a, b) => b.score - a.score || a.document.title.localeCompare(b.document.title))
      .slice(0, 60);
  }, [documents, query, targetInfo]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (kind === "document") {
      const document = documents.find((entry) => entry.id === documentId);
      if (!document) { setError("Choose a document to link."); return; }
      if (alreadyLinked.has(document.id)) { setError("This document is already linked here."); return; }
      onSave({ section, recordId, kind, documentId: document.id, documentTitle: document.title, label: label.trim(), url: "", notes: notes.trim() });
      return;
    }
    if (kind === "url") {
      if (!url.trim()) { setError("Enter a web address."); return; }
      onSave({ section, recordId, kind, documentId: "", documentTitle: "", label: label.trim() || url.trim(), url: url.trim(), notes: notes.trim() });
      return;
    }
    if (!label.trim() && !notes.trim()) { setError("Write a title or a note."); return; }
    onSave({ section, recordId, kind, documentId: "", documentTitle: "", label: label.trim(), url: "", notes: notes.trim() });
  }

  const grouped = (["general", "education", "qualification", "experience", "skill"] as CareerLinkSection[]).map((value) => ({ value, items: targets.filter((entry) => entry.section === value) }));

  return <Modal title="Link to your profile" onClose={onClose} wide>
    <form className="form-grid career-link-form" onSubmit={submit}>
      <div className="career-link-kinds full-span" role="group" aria-label="What to link">
        {([["document", "Document", <FileText size={14} key="d" />], ["url", "Web link", <Link2 size={14} key="u" />], ["note", "Note", <NotebookText size={14} key="n" />]] as const).map(([value, text, icon]) =>
          <button type="button" key={value} className={kind === value ? "is-active" : ""} aria-pressed={kind === value} onClick={() => { setKind(value); setError(""); }}>{icon}{text}</button>)}
      </div>
      <Field label="Attach to" className="full-span"><Select value={target} onChange={(event) => { setTarget(event.target.value); setError(""); }}>
        <option value={targetKey("general", "")}>General profile (not tied to one record)</option>
        {grouped.filter((group) => group.value !== "general" && group.items.length).map((group) => <optgroup key={group.value} label={SECTION_LABELS[group.value]}>{group.items.map((entry) => <option key={entry.recordId} value={targetKey(entry.section, entry.recordId)}>{entry.title}{entry.subtitle ? ` — ${entry.subtitle}` : ""}</option>)}</optgroup>)}
      </Select></Field>
      {kind === "document" && <div className="full-span">
        {!documentsLoaded ? <p className="career-link-hint">Your Documents are not loaded yet. Open the Documents screen once, unlock it, then come back here to link documents.</p> : <>
          <div className="search-wrap"><Search size={14} /><Input aria-label="Search documents" placeholder="Search your documents by title, person, type or issuer..." value={query} onChange={(event) => setQuery(event.target.value)} /></div>
          <div className="career-doc-picker" role="listbox" aria-label="Documents">
            {candidates.map(({ document, score }) => <button type="button" role="option" aria-selected={documentId === document.id} key={document.id} className={`${documentId === document.id ? "is-selected" : ""}${alreadyLinked.has(document.id) ? " is-linked" : ""}`} onClick={() => { setDocumentId(document.id); setError(""); }}>
              <FileText size={15} />
              <span><strong>{document.title}</strong><small>{[document.documentType, document.personName, document.issuingAuthority, document.issueDate].filter(Boolean).join(" · ") || document.fileName}</small></span>
              {score > 0 && !query && <Badge tone="green">Suggested</Badge>}
              {alreadyLinked.has(document.id) && <Badge>Linked</Badge>}
            </button>)}
            {!candidates.length && <p className="career-link-hint">No documents match.</p>}
          </div>
        </>}
      </div>}
      {kind === "url" && <Field label="Web address" className="full-span"><Input type="url" placeholder="https://..." value={url} onChange={(event) => setUrl(event.target.value)} /></Field>}
      <Field label={kind === "note" ? "Title" : "Label (optional)"}><Input maxLength={200} placeholder={kind === "document" ? "Defaults to the document title" : kind === "url" ? "e.g. Online certificate" : "e.g. Reference contact"} value={label} onChange={(event) => setLabel(event.target.value)} /></Field>
      <Field label="Notes" className="full-span"><textarea className="input" rows={3} maxLength={5000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Why it is linked, where the original is kept, who to contact..." /></Field>
      {error && <p className="form-error full-span" role="alert">{error}</p>}
      <div className="modal-actions full-span"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit">Add link</Button></div>
    </form>
  </Modal>;
}

export function CareerLinksTab({ targets, links, documents, documentsLoaded, onAdd, onDelete, onOpenDocuments, onPreview, onDownload }: {
  targets: CareerTarget[];
  links: CareerLink[];
  documents: DocumentAttachment[];
  documentsLoaded: boolean;
  onAdd: (target: { section: CareerLinkSection; recordId: string }) => void;
  onDelete: (link: CareerLink) => void;
  onOpenDocuments: () => void;
  onPreview: (documentId: string) => void;
  onDownload?: (documentId: string) => void;
}) {
  const [sectionFilter, setSectionFilter] = useState<"all" | CareerLinkSection>("all");
  const [search, setSearch] = useState("");
  const [showEmpty, setShowEmpty] = useState(false);
  const needle = search.trim().toLocaleLowerCase();
  const all: CareerTarget[] = [{ section: "general", recordId: "", title: "General profile", subtitle: "Links that are not tied to one record" }, ...targets];
  const rows = all
    .filter((entry) => sectionFilter === "all" || entry.section === sectionFilter)
    .map((entry) => ({ entry, items: links.filter((link) => link.section === entry.section && link.recordId === entry.recordId) }))
    .filter(({ entry, items }) => (!needle || `${entry.title} ${entry.subtitle} ${items.map((link) => `${link.label} ${link.documentTitle} ${link.url} ${link.notes}`).join(" ")}`.toLocaleLowerCase().includes(needle)) && (showEmpty || items.length > 0));
  const documentCount = links.filter((link) => link.kind === "document").length;
  const orphaned = documentsLoaded ? links.filter((link) => link.kind === "document" && !documents.some((entry) => entry.id === link.documentId)).length : 0;

  return <section className="career-section career-links-tab">
    <div className="career-section-head"><div><h2><Link2 size={16} />Links & documents</h2><p>{links.length} {links.length === 1 ? "link" : "links"} · {documentCount} from the Documents screen{orphaned ? ` · ${orphaned} no longer found` : ""}</p></div>
      <Button variant="outline" onClick={() => onAdd({ section: "general", recordId: "" })}><Plus size={13} /> Add link</Button></div>
    {!documentsLoaded && <p className="career-link-hint">Documents are not loaded in this session, so titles come from when each link was made. <button type="button" className="career-link-inline" onClick={onOpenDocuments}>Open Documents</button> to load and refresh them.</p>}
    <div className="toolbar filter-toolbar career-links-toolbar">
      <div className="search-wrap"><Search size={15} /><Input aria-label="Search links" placeholder="Search records, documents or links..." value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      <Field label="Section"><Select value={sectionFilter} onChange={(event) => setSectionFilter(event.target.value as "all" | CareerLinkSection)}><option value="all">All sections</option>{(Object.keys(SECTION_LABELS) as CareerLinkSection[]).map((value) => <option key={value} value={value}>{SECTION_LABELS[value]}</option>)}</Select></Field>
      <label className="career-links-toggle"><input type="checkbox" checked={showEmpty} onChange={(event) => setShowEmpty(event.target.checked)} /> Show records without links</label>
    </div>
    {rows.length ? <div className="career-link-groups">{rows.map(({ entry, items }) => <Card className="career-link-group" key={targetKey(entry.section, entry.recordId)}>
      <div className="career-link-group-head"><div><Badge>{SECTION_LABELS[entry.section]}</Badge><h3>{entry.title}</h3>{entry.subtitle && <p>{entry.subtitle}</p>}</div><Button size="sm" variant="outline" onClick={() => onAdd({ section: entry.section, recordId: entry.recordId })}><Plus size={13} /> Link</Button></div>
      {items.length ? <LinkedItems links={items} documents={documents} documentsLoaded={documentsLoaded} onOpenDocuments={onOpenDocuments} onPreview={onPreview} onDownload={onDownload} onDelete={onDelete} /> : <p className="career-link-hint">Nothing linked yet.</p>}
    </Card>)}</div> : <Card><EmptyState icon={<Link2 size={18} />} title="No links yet" description="Link certificates, mark sheets, offer letters or any document from your Documents screen to an education, qualification, work or skill record." /></Card>}
  </section>;
}
