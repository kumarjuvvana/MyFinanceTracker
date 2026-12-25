import { useMemo, useState, useSyncExternalStore } from "react";
import { AlertTriangle, CalendarDays, Check, Copy, Eye, EyeOff, FileText, Fingerprint, IndianRupee, ListChecks, ScanSearch, Sparkles } from "lucide-react";
import { maskFieldValue, summarizeScan } from "../lib/documentSummary";
import type { DocumentScanResult } from "../lib/document-scanner";

// "Show full data" preference, shared by every scan panel and remembered on this device.
const REVEAL_KEY = "mft-scan-reveal";
const listeners = new Set<() => void>();
const readReveal = () => { try { return window.localStorage.getItem(REVEAL_KEY) !== "0"; } catch { return true; } };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export function useRevealSensitive(): [boolean, (value: boolean) => void] {
  const reveal = useSyncExternalStore(subscribe, readReveal, () => true);
  return [reveal, (value) => { try { window.localStorage.setItem(REVEAL_KEY, value ? "1" : "0"); } catch { /* storage unavailable */ } listeners.forEach((fn) => fn()); }];
}

/** Text that is masked only while "Show full data" is switched off. */
export function MaskedText({ value, mask }: { value: string; mask: (value: string) => string }) {
  const [reveal] = useRevealSensitive();
  return <>{reveal ? value : mask(value)}</>;
}

async function writeClipboard(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

function CopyChip({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" className="dss-chip" title={`Copy ${label}`} aria-label={`Copy ${label}`} onClick={() => void writeClipboard(value).then((ok) => { if (ok) { setDone(true); window.setTimeout(() => setDone(false), 1400); } })}>{done ? <Check size={12} /> : <Copy size={12} />}</button>;
}

export function DocumentScanSummary({ result, fileName, title, mask }: { result: DocumentScanResult; fileName: string; title: string; mask: (value: string) => string }) {
  const summary = useMemo(() => summarizeScan({ text: result.text, fileName, title, totalPages: result.totalPages, pagesProcessed: result.pagesProcessed, readability: result.readability, confidence: result.confidence, textDetected: result.textDetected }), [fileName, result, title]);
  const [reveal, setReveal] = useRevealSensitive();
  const [copiedAll, setCopiedAll] = useState(false);
  const [showRaw, setShowRaw] = useState(false);
  if (!result.textDetected) return null;
  const shown = (label: string, value: string, sensitive: boolean) => reveal || !sensitive ? value : maskFieldValue(label, value);
  const fullPlain = [
    summary.plain.split("\n").filter((line) => !summary.identifiers.some((id) => line.startsWith(`${id.label}: `))).join("\n"),
    ...summary.identifiers.map((id) => `${id.label}: ${reveal ? id.raw ?? id.value : id.value}`),
  ].join("\n");
  async function copyAll() { if (await writeClipboard(fullPlain)) { setCopiedAll(true); window.setTimeout(() => setCopiedAll(false), 1600); } }
  return <section className="dss" aria-label="Document summary">
    <div className="dss-head">
      <span className="dss-icon"><Sparkles size={15} /></span>
      <div><span className="dss-kind">{summary.kind}</span><p>{summary.headline}</p></div>
      <div className="dss-actions">
        <button type="button" className={`dss-copy${reveal ? " on" : ""}`} aria-pressed={reveal} onClick={() => setReveal(!reveal)}>{reveal ? <EyeOff size={13} /> : <Eye size={13} />}{reveal ? "Hide sensitive" : "Show full data"}</button>
        <button type="button" className="dss-copy" onClick={() => void copyAll()}>{copiedAll ? <Check size={13} /> : <Copy size={13} />}{copiedAll ? "Copied" : "Copy summary"}</button>
      </div>
    </div>
    <div className="dss-stats">{summary.stats.map((stat) => <div key={stat.label}><small>{stat.label}</small><b>{stat.value}</b></div>)}</div>
    {summary.highlights.length > 0 && <ul className="dss-notes">{summary.highlights.map((note) => <li key={note.text} className={`dss-${note.tone}`}><AlertTriangle size={13} />{note.text}</li>)}</ul>}
    {summary.facts.length > 0 && <div className="dss-block"><h4><ScanSearch size={13} />Key details</h4><dl>{summary.facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd><CopyChip value={fact.value} label={fact.label} /></div>)}</dl></div>}
    {summary.dates.length > 0 && <div className="dss-block"><h4><CalendarDays size={13} />Dates found</h4><ul className="dss-dates">{summary.dates.map((date) => <li key={`${date.label}-${date.iso}`} className={`dss-${date.tone}`}><span>{date.label}</span><b>{date.display}</b><em>{date.relative}</em><CopyChip value={date.display} label={date.label} /></li>)}</ul></div>}
    {summary.amounts.length > 0 && <div className="dss-block"><h4><IndianRupee size={13} />Amounts</h4><dl>{summary.amounts.map((amount, index) => <div key={`${amount.label}-${index}`}><dt>{amount.label}</dt><dd>{amount.value}</dd><CopyChip value={amount.value} label={amount.label} /></div>)}</dl></div>}
    {summary.identifiers.length > 0 && <div className="dss-block"><h4><Fingerprint size={13} />Identifiers <small>{reveal ? "full values shown" : "masked to the last 4 characters"}</small></h4><dl>{summary.identifiers.map((id) => <div key={id.label}><dt>{id.label}</dt><dd>{reveal ? id.raw ?? id.value : id.value}</dd><CopyChip value={id.raw ?? id.value} label={id.label} /></div>)}</dl></div>}
    {summary.fields.length > 0 && <div className="dss-block"><h4><ListChecks size={13} />All extracted fields <small>{summary.fields.length} found</small></h4><dl className="dss-fields">{summary.fields.map((field, index) => <div key={`${field.label}-${index}`}><dt>{field.label}</dt><dd>{shown(field.label, field.value, field.sensitive)}</dd><CopyChip value={field.value} label={field.label} /></div>)}</dl></div>}
    <details className="dss-raw">
      <summary><FileText size={13} />Review extracted text</summary>
      {summary.preamble && <p className="dss-preamble">{reveal ? summary.preamble : mask(summary.preamble)}</p>}
      <div className="dss-lines">{summary.fields.map((field, index) => <div key={`${field.label}-${index}`}><b>{field.label}</b><span>{shown(field.label, field.value, field.sensitive)}</span></div>)}</div>
      <div className="dss-raw-actions">
        <button type="button" className="dss-copy" onClick={() => setShowRaw((value) => !value)}>{showRaw ? "Hide original text" : "Show original text"}</button>
        <button type="button" className="dss-copy" onClick={() => void writeClipboard(result.text)}><Copy size={13} />Copy full text</button>
      </div>
      {showRaw && <pre className="dss-pre">{reveal ? result.text : mask(result.text)}</pre>}
    </details>
    <p className="dss-foot">Generated on this device from the scanned text and not saved. It may miss or misread values — always check against the original.</p>
  </section>;
}
