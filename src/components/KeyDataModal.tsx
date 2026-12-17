import { useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { Button, Modal } from "./ui";
import { activityLinkHref, isSafeActivityLink } from "../lib/data";
import { KEY_DATA_GROUP_ORDER, copyToClipboard, extractKeyData, type KeyDataField } from "../lib/keyData";

interface KeyDataModalProps {
  title: string;
  /** Known fields of the record (title, date, category, ...). Empty values are skipped. */
  fields: { label: string; value: string }[];
  /** Free text (notes/details) that is scanned for emails, IDs, numbers, dates, links and "Label: value" lines. */
  text: string;
  onClose: () => void;
}

const isLink = (value: string) => /^(?:https?|ftp):\/\//i.test(value) && isSafeActivityLink(value);

export function KeyDataModal({ title, fields, text, onClose }: KeyDataModalProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const record: KeyDataField[] = fields.filter((field) => field.value.trim()).map((field) => ({ ...field, value: field.value.trim(), group: "Record" as const }));
  const recordValues = new Set(record.map((field) => field.value.toLocaleLowerCase()));
  const extracted = extractKeyData(text).filter((field) => !recordValues.has(field.value.toLocaleLowerCase()));
  const all = [...record, ...extracted];
  const groups = KEY_DATA_GROUP_ORDER.map((group) => ({ group, items: all.filter((field) => field.group === group) })).filter((entry) => entry.items.length);

  async function copy(key: string, value: string) {
    await copyToClipboard(value);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((current) => (current === key ? null : current)), 1600);
  }

  return <Modal title="Key data" onClose={onClose} className="key-data-modal">
    <p className="key-data-subtitle">{title}</p>
    {groups.length ? <div className="key-data-groups">{groups.map(({ group, items }) => <section className="key-data-group" key={group} aria-label={group}>
      <h3>{group}<span>{items.length}</span></h3>
      {items.map((field, index) => {
        const key = `${group}:${index}`;
        const copied = copiedKey === key;
        return <div className="key-data-row" key={key}>
          <div className="key-data-text"><span className="key-data-label">{field.label}</span>{isLink(field.value) ? <a className="key-data-value key-data-link" href={activityLinkHref(field.value)} target="_blank" rel="noopener noreferrer" title="Open link in a new tab">{field.value}</a> : <span className="key-data-value">{field.value}</span>}</div>
          {isLink(field.value) && <a className="icon-button key-data-open" href={activityLinkHref(field.value)} target="_blank" rel="noopener noreferrer" aria-label={`Open ${field.label} in a new tab`} title="Open link"><ExternalLink size={14} /></a>}
          <button type="button" className={`icon-button key-data-copy${copied ? " is-copied" : ""}`} aria-label={copied ? `${field.label} copied` : `Copy ${field.label}: ${field.value}`} title={copied ? "Copied" : "Copy"} onClick={() => void copy(key, field.value)}>{copied ? <Check size={14} /> : <Copy size={14} />}</button>
        </div>;
      })}
    </section>)}</div> : <p className="key-data-empty">No key data found in this record.</p>}
    <p className="key-data-status" role="status" aria-live="polite">{copiedKey ? "Copied to clipboard." : "Use the copy icon beside any field to copy just that value."}</p>
    <div className="modal-actions">
      <Button type="button" variant="outline" onClick={onClose}>Close</Button>
      <Button type="button" disabled={!all.length} onClick={() => void copy("all", all.map((field) => `${field.label}: ${field.value}`).join("\n"))}>{copiedKey === "all" ? <Check size={14} /> : <Copy size={14} />}{copiedKey === "all" ? "Copied" : "Copy all"}</Button>
    </div>
  </Modal>;
}
