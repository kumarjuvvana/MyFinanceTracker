import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";

const MAX_TEXT_BYTES = 2 * 1024 * 1024;

/** Renders .txt / .text / .csv attachments as styled, theme-aware text instead of a bare browser frame. */
export function TextDocumentViewer({ source }: { source: string }) {
  const [text, setText] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setText(null);
    setTruncated(false);
    setError("");
    (async () => {
      try {
        const response = await fetch(source, { cache: "no-store" });
        if (!response.ok) throw new Error("The text file could not be loaded.");
        const blob = await response.blob();
        const slice = blob.size > MAX_TEXT_BYTES ? blob.slice(0, MAX_TEXT_BYTES) : blob;
        const content = await slice.text();
        if (cancelled) return;
        setTruncated(blob.size > MAX_TEXT_BYTES);
        setText(content.replace(/^\uFEFF/, ""));
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "The text file could not be loaded.");
      }
    })();
    return () => { cancelled = true; };
  }, [source]);

  if (error) return <p className="text-document-message" role="alert">{error}</p>;
  if (text === null) return <p className="text-document-message" role="status"><LoaderCircle size={14} className="spin" /> Loading text…</p>;
  return <div className="text-document">
    {truncated && <p className="text-document-note">Showing the first 2 MB. Download the file to read the rest.</p>}
    {text.trim() ? <pre className="text-document-body" tabIndex={0}>{text}</pre> : <p className="text-document-message">This text file is empty.</p>}
  </div>;
}
