import { useMemo, useState } from "react";
import { AlertTriangle, CalendarDays, Check, Copy, Fingerprint, IndianRupee, ScanSearch, Sparkles } from "lucide-react";
import { summarizeScan } from "../lib/documentSummary";
import type { DocumentScanResult } from "../lib/document-scanner";

export function DocumentScanSummary({ result, fileName, title }: { result: DocumentScanResult; fileName: string; title: string }) {
  const summary = useMemo(() => summarizeScan({ text: result.text, fileName, title, totalPages: result.totalPages, pagesProcessed: result.pagesProcessed, readability: result.readability, confidence: result.confidence, textDetected: result.textDetected }), [fileName, result, title]);
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(summary.plain); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { setCopied(false); }
  }
  if (!result.textDetected) return null;
  return <section className="dss" aria-label="Document summary">
    <div className="dss-head">
      <span className="dss-icon"><Sparkles size={15} /></span>
      <div><span className="dss-kind">{summary.kind}</span><p>{summary.headline}</p></div>
      <button type="button" className="dss-copy" onClick={() => void copy()}>{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? "Copied" : "Copy summary"}</button>
    </div>
    <div className="dss-stats">{summary.stats.map((stat) => <div key={stat.label}><small>{stat.label}</small><b>{stat.value}</b></div>)}</div>
    {summary.highlights.length > 0 && <ul className="dss-notes">{summary.highlights.map((note) => <li key={note.text} className={`dss-${note.tone}`}><AlertTriangle size={13} />{note.text}</li>)}</ul>}
    {summary.facts.length > 0 && <div className="dss-block"><h4><ScanSearch size={13} />Key details</h4><dl>{summary.facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl></div>}
    {summary.dates.length > 0 && <div className="dss-block"><h4><CalendarDays size={13} />Dates found</h4><ul className="dss-dates">{summary.dates.map((date) => <li key={`${date.label}-${date.iso}`} className={`dss-${date.tone}`}><span>{date.label}</span><b>{date.display}</b><em>{date.relative}</em></li>)}</ul></div>}
    {summary.amounts.length > 0 && <div className="dss-block"><h4><IndianRupee size={13} />Amounts</h4><dl>{summary.amounts.map((amount, index) => <div key={`${amount.label}-${index}`}><dt>{amount.label}</dt><dd>{amount.value}</dd></div>)}</dl></div>}
    {summary.identifiers.length > 0 && <div className="dss-block"><h4><Fingerprint size={13} />Identifiers <small>masked to the last 4 characters</small></h4><dl>{summary.identifiers.map((id) => <div key={id.label}><dt>{id.label}</dt><dd>{id.value}</dd></div>)}</dl></div>}
    <p className="dss-foot">Summary is generated on this device from the scanned text, is not saved, and may miss or misread values — always check against the original.</p>
  </section>;
}
