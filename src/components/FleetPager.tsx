import { useRef } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";

type FleetPagerProps = {
  label: string;
  total: number;
  totalAll: number | string;
  first: number;
  last: number;
  page: number;
  pageCount: number;
  pageSize: number;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
};

const PAGE_SIZES = [10, 25, 50, 100];

type PageItem = number | "gap-start" | "gap-end";

/** Page numbers to show: first, last, and a window around the current page, with ellipses between. */
function pageItems(page: number, pageCount: number): PageItem[] {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, index) => index);
  const items: PageItem[] = [0];
  const from = Math.max(1, Math.min(page - 1, pageCount - 4));
  const to = Math.min(pageCount - 2, Math.max(page + 1, 3));
  if (from > 1) items.push("gap-start");
  for (let index = from; index <= to; index += 1) items.push(index);
  if (to < pageCount - 2) items.push("gap-end");
  items.push(pageCount - 1);
  return items;
}

/** Shared pagination for every Fleet Management table and grid: rows per page, first/previous/numbers/next/last. */
export function FleetPager({ label, total, totalAll, first, last, page, pageCount, pageSize, onPage, onPageSize }: FleetPagerProps) {
  const rootRef = useRef<HTMLElement>(null);

  function go(next: number) {
    const target = Math.max(0, Math.min(pageCount - 1, next));
    if (target === page) return;
    onPage(target);
    // Bring the top of the list back into view so a long page does not leave the user at the footer.
    rootRef.current?.closest(".rider-fleet-registry-panel, .database-browser")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const sizes = PAGE_SIZES.includes(pageSize) ? PAGE_SIZES : [...PAGE_SIZES, pageSize].sort((a, b) => a - b);
  const atStart = page <= 0;
  const atEnd = page >= pageCount - 1;

  return <nav ref={rootRef} className="fleet-pager" aria-label={`${label} pagination`}>
    <span className="fleet-pager-info" aria-live="polite">
      {total === 0 ? "No matching records" : <><strong>{first}–{last}</strong> of {total} matching</>} · {totalAll} total
    </span>
    <div className="fleet-pager-controls">
      <label className="fleet-pager-size">
        <span>Rows</span>
        <select className="field" aria-label={`${label} rows per page`} value={String(pageSize)} onChange={(event) => onPageSize(Number(event.target.value))}>
          {sizes.map((size) => <option key={size} value={String(size)}>{size}</option>)}
        </select>
      </label>
      <div className="fleet-pager-buttons">
        <button type="button" className="fleet-pager-btn" aria-label="First page" title="First page" disabled={atStart} onClick={() => go(0)}><ChevronsLeft size={14} /></button>
        <button type="button" className="fleet-pager-btn" aria-label="Previous page" title="Previous page" disabled={atStart} onClick={() => go(page - 1)}><ChevronLeft size={14} /></button>
        {pageItems(page, pageCount).map((item) => typeof item === "number"
          ? <button key={item} type="button" className={`fleet-pager-btn fleet-pager-num${item === page ? " is-current" : ""}`} aria-label={`Page ${item + 1}`} aria-current={item === page ? "page" : undefined} onClick={() => go(item)}>{item + 1}</button>
          : <span key={item} className="fleet-pager-gap" aria-hidden="true">…</span>)}
        <button type="button" className="fleet-pager-btn" aria-label="Next page" title="Next page" disabled={atEnd} onClick={() => go(page + 1)}><ChevronRight size={14} /></button>
        <button type="button" className="fleet-pager-btn" aria-label="Last page" title="Last page" disabled={atEnd} onClick={() => go(pageCount - 1)}><ChevronsRight size={14} /></button>
      </div>
    </div>
  </nav>;
}
