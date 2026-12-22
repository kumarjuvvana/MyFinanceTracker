import fs from "node:fs";

const file = "src/App.tsx";
let s = fs.readFileSync(file, "utf8");

function replaceOnce(from, to) {
  const first = s.indexOf(from);
  if (first === -1 || s.indexOf(from, first + 1) !== -1) throw new Error("Anchor not found exactly once: " + from.slice(0, 80));
  s = s.slice(0, first) + to + s.slice(first + from.length);
}

// 1. Helpers.
replaceOnce(
  "function formatFileSize(sizeBytes: number): string {",
  [
    "function attachmentExtension(name: string): string {",
    '  const ext = name.includes(".") ? (name.split(".").pop() ?? "").toUpperCase() : "";',
    '  return ext.length > 0 && ext.length <= 5 ? ext : "FILE";',
    "}",
    "function AttachmentFileIcon({ name }: { name: string }) {",
    '  return ["XLS", "XLSX", "CSV"].includes(attachmentExtension(name)) ? <FileSpreadsheet size={17} /> : <FileText size={17} />;',
    "}",
    "",
    "function formatFileSize(sizeBytes: number): string {",
  ].join("\n"),
);

// 2. Replace the attachments picker markup.
const startMarker = '      <div className="document-attachments-picker full">';
const endMarker = '      <Field className="full" label="External document link (optional)">';
const start = s.indexOf(startMarker);
const end = s.indexOf(endMarker);
if (start === -1 || end === -1 || end < start || s.indexOf(startMarker, start + 1) !== -1) throw new Error("Attachments picker markers not found exactly once");
const oldBlock = s.slice(start, end);
const supported = oldBlock.match(/        <span className="section-description">Supported:[^\n]*<\/span>\n/);
if (!supported) throw new Error("Supported-types note not found");

const removeButton =
  '<button type="button" className="icon-button" aria-label={`Remove attachment row ${index + 1}`} title="Remove attachment" disabled={savingRename} onClick={() => setAttachmentDrafts((current) => current.filter((entry) => entry.id !== attachment.id))}><Trash2 size={14} /></button>';

const newBlock = [
  '      <div className="document-attachments-picker full">',
  '        <div className="document-attachments-heading"><span className="field-label">Attachments <span className="attachment-count">{attachmentDrafts.length}</span></span><Button type="button" size="sm" variant="outline" disabled={attachmentDrafts.length >= MAX_DOCUMENT_ATTACHMENTS} onClick={() => setAttachmentDrafts((current) => [...current, { id: createId() }])}><Plus size={13} />Add file</Button></div>',
  '        <div className="document-attachment-drafts attachment-list">{attachmentDrafts.map((attachment, index) => {',
  '          const fileName = attachment.file?.name ?? attachment.existing?.fileName ?? "";',
  '          const sizeBytes = attachment.file?.size ?? attachment.existing?.sizeBytes ?? 0;',
  '          const renaming = renamingAttachmentId === attachment.id && !attachment.file && Boolean(attachment.existing);',
  '          const pickFile = (picked?: File) => {',
  '            if (!picked) return;',
  '            setAttachmentDrafts((current) => current.map((entry) => entry.id === attachment.id ? { id: entry.id, file: picked } : entry));',
  '          };',
  '          return <div className="attachment-row" key={attachment.id}>',
  '            {fileName ? <>',
  '              <span className="attachment-icon" aria-hidden="true"><AttachmentFileIcon name={fileName} /></span>',
  '              {renaming && attachment.existing ? <div className="attachment-rename">',
  '                <Input autoFocus aria-label={`Rename ${attachment.existing.fileName}`} maxLength={255} value={renameFileName} onChange={(event) => setRenameFileName(event.target.value)} />',
  '                <button type="button" className="icon-button" aria-label="Save attachment name" title="Save name" disabled={savingRename} onClick={() => { if (attachment.existing) void saveAttachmentName(attachment.existing); }}><Check size={14} /></button>',
  '                <button type="button" className="icon-button" aria-label="Cancel attachment rename" title="Cancel" disabled={savingRename} onClick={() => { setRenamingAttachmentId(null); setRenameError(""); }}><X size={14} /></button>',
  '                {renameError && <span className="document-attachment-rename-error" role="alert">{renameError}</span>}',
  '              </div> : <div className="attachment-info"><span className="attachment-name" title={fileName}>{fileName}</span><span className="attachment-meta">{attachmentExtension(fileName)} · {formatFileSize(sizeBytes)}{attachment.file && <span className="attachment-badge">New</span>}</span></div>}',
  '              {!renaming && <div className="attachment-actions">',
  '                {attachment.existing && !attachment.file && <button type="button" className="icon-button" aria-label={`Rename ${attachment.existing.fileName}`} title="Rename file" disabled={savingRename} onClick={() => { setRenameFileName(attachment.existing?.fileName ?? ""); setRenameError(""); setRenamingAttachmentId(attachment.id); }}><Pencil size={14} /></button>}',
  '                <label className="icon-button attachment-replace" title={attachment.file ? "Choose a different file" : "Replace file (the old file is removed when you save)"}><Upload size={14} /><input className="sr-only" type="file" accept={accept} aria-label={`${attachment.file ? "Change" : "Replace"} attachment ${index + 1}`} onChange={(event) => pickFile(event.currentTarget.files?.[0])} /></label>',
  '                ' + removeButton,
  '              </div>}',
  '            </> : <>',
  '              <label className="attachment-empty"><Upload size={15} /><span>Choose a file to attach</span><input className="sr-only" type="file" accept={accept} aria-label={`Choose attachment ${index + 1}`} onChange={(event) => pickFile(event.currentTarget.files?.[0])} /></label>',
  '              <div className="attachment-actions">' + removeButton + '</div>',
  '            </>}',
  '          </div>;',
  '        })}</div>',
  supported[0].replace(/\n$/, ""),
  '      </div>',
  '',
].join("\n");
s = s.slice(0, start) + newBlock + s.slice(end);
fs.writeFileSync(file, s);

// 3. Styles (appended so they win ties).
const css = `
/* Documents: compact attachment rows */
.attachment-count{display:inline-grid;place-items:center;min-width:18px;height:18px;margin-left:4px;padding:0 5px;border-radius:999px;background:#e3f2e6;color:#1f7a4d;font-size:10px;font-weight:700}
.document-attachments-picker .attachment-list{display:grid;gap:6px;max-height:300px;overflow-y:auto;padding-right:2px}
.attachment-row{display:flex;align-items:center;gap:10px;min-height:46px;padding:6px 8px;border:1px solid var(--panel-line,#e8ece6);border-radius:9px;background:transparent}
.attachment-icon{display:grid;place-items:center;flex:none;width:32px;height:32px;border-radius:8px;background:#eaf3ec;color:#1f7a4d}
.attachment-info{display:grid;gap:1px;min-width:0;flex:1}
.attachment-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px;font-weight:600}
.attachment-meta{display:flex;align-items:center;gap:6px;font-size:11px;color:#6b756c}
.attachment-badge{padding:1px 6px;border-radius:999px;background:#e3f2e6;color:#1f7a4d;font-size:10px;font-weight:700}
.attachment-rename{display:flex;align-items:center;flex-wrap:wrap;gap:6px;flex:1;min-width:0}
.attachment-rename>.field{flex:1;min-width:140px;height:30px;padding:0 8px;font-size:12px}
.attachment-actions{display:flex;align-items:center;gap:2px;flex:none}
.attachment-row .icon-button,.attachment-replace{display:inline-grid;place-items:center;width:30px;height:30px;cursor:pointer}
.attachment-empty{display:flex;align-items:center;gap:8px;flex:1;min-height:32px;padding:0 10px;border:1px dashed #b9c8bb;border-radius:8px;cursor:pointer;font-size:12px;color:#5e675f}
.attachment-empty:hover{background:#f3f8f4}
.attachment-empty:focus-within,.attachment-replace:focus-within{outline:2px solid #85a78a;outline-offset:1px}
.app-shell.dark .attachment-row{border-color:#2f3a33}
.app-shell.dark .attachment-icon,.app-shell.dark .attachment-count,.app-shell.dark .attachment-badge{background:#1f3a2b;color:#7fd1a0}
.app-shell.dark .attachment-meta{color:#9fb0a3}
.app-shell.dark .attachment-empty{border-color:#46544a;color:#b5c2b6}
.app-shell.dark .attachment-empty:hover{background:#1c2a21}
`;
const styles = fs.readFileSync("src/styles.css", "utf8");
fs.writeFileSync("src/styles.css", styles.replace(/\s*$/, "\n") + css);

console.log("APPLIED");
fs.rmSync(new URL(import.meta.url), { force: true });
