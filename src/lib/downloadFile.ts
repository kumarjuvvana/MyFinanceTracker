// Cross-browser "save this Blob as a file" helper (Chrome, Edge, Firefox, Safari incl. iOS).

/** Removes characters that browsers/OSes reject in file names and keeps a sane length. */
export function safeDownloadName(name: string, fallback = "download"): string {
  const cleaned = name.replace(/[\u0000-\u001f\\/:*?"<>|]+/g, "_").replace(/^\.+/, "").trim().slice(0, 180);
  return cleaned || fallback;
}

export function saveBlobAsFile(blob: Blob, fileName: string): void {
  const name = safeDownloadName(fileName);
  const legacy = navigator as Navigator & { msSaveOrOpenBlob?: (data: Blob, name: string) => boolean };
  if (typeof legacy.msSaveOrOpenBlob === "function") {
    legacy.msSaveOrOpenBlob(blob, name);
    return;
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  // The anchor must be in the DOM for Firefox and older Safari to honour the click.
  document.body.append(anchor);
  anchor.click();
  // Revoke late: Safari and slow disks can still be reading the blob right after the click.
  window.setTimeout(() => {
    anchor.remove();
    URL.revokeObjectURL(url);
  }, 4000);
}
