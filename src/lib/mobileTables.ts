/**
 * Mobile table → card layout.
 * On narrow screens every data table that has a single header row gets the
 * `mt-cards` class and each cell a `data-label` taken from its column header, so
 * the stylesheet can render each row as a compact card (label above value).
 * Desktop layout is untouched: all rules are inside a max-width media query.
 */
const QUERY = "(max-width: 760px)";

function enhance(table: HTMLTableElement) {
  if (table.hasAttribute("data-no-cards") || table.classList.contains("mobile-card-table")) return;
  const headRows = table.tHead?.rows;
  if (!headRows || headRows.length !== 1) return;
  const headers = Array.from(headRows[0].cells);
  if (headers.length < 3) return;
  const labels = headers.map((cell) => (cell.textContent ?? "").replace(/\s+/g, " ").trim());
  table.classList.add("mt-cards");
  for (const body of Array.from(table.tBodies)) {
    for (const row of Array.from(body.rows)) {
      let index = 0;
      for (const cell of Array.from(row.cells)) {
        if (!cell.hasAttribute("data-label")) cell.setAttribute("data-label", cell.colSpan > 1 ? "" : labels[index] ?? "");
        if (cell.colSpan > 1) cell.classList.add("mt-span");
        index += cell.colSpan || 1;
      }
    }
  }
}

export function installMobileTables() {
  if (typeof window === "undefined" || !window.matchMedia) return;
  const media = window.matchMedia(QUERY);
  let frame = 0;
  const run = () => {
    frame = 0;
    if (!media.matches) return;
    document.querySelectorAll<HTMLTableElement>("table").forEach(enhance);
  };
  const schedule = () => { if (!frame) frame = window.requestAnimationFrame(run); };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  media.addEventListener?.("change", schedule);
  schedule();
}
