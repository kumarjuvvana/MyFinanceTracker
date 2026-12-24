import { ChevronLeft, ChevronRight } from "lucide-react";

type Props = {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  pageSizes?: number[];
  className?: string;
};

export function PaginationControls({ page, pageSize, total, onPageChange, onPageSizeChange, pageSizes = [10, 25, 50, 100], className = "" }: Props) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(0, page), pages - 1);
  const start = total ? current * pageSize + 1 : 0;
  const end = Math.min(total, (current + 1) * pageSize);
  return <div className={`shopping-pagination-controls ${className}`} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, padding: "10px 2px", color: "var(--muted, #64748b)", fontSize: 12 }}>
    <span>Showing {start}–{end} of {total}</span>
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>Rows
        <select aria-label="Rows per page" value={pageSize} onChange={(event) => onPageSizeChange(Number(event.target.value))} style={{ border: "1px solid var(--border, #dce4dc)", borderRadius: 7, padding: "5px 7px", background: "var(--surface, #fff)", color: "var(--text, inherit)" }}>
          {pageSizes.map((size) => <option key={size} value={size}>{size}</option>)}
        </select>
      </label>
      <button type="button" aria-label="Previous page" disabled={current === 0} onClick={() => onPageChange(current - 1)} style={{ display: "inline-flex", alignItems: "center", gap: 4, border: "1px solid var(--border, #dce4dc)", borderRadius: 7, padding: "5px 8px", background: "var(--surface, #fff)", color: "var(--text, inherit)", opacity: current === 0 ? .45 : 1 }}><ChevronLeft size={14}/> Previous</button>
      <span>Page {current + 1} of {pages}</span>
      <button type="button" aria-label="Next page" disabled={current >= pages - 1} onClick={() => onPageChange(current + 1)} style={{ display: "inline-flex", alignItems: "center", gap: 4, border: "1px solid var(--border, #dce4dc)", borderRadius: 7, padding: "5px 8px", background: "var(--surface, #fff)", color: "var(--text, inherit)", opacity: current >= pages - 1 ? .45 : 1 }}>Next <ChevronRight size={14}/></button>
    </div>
  </div>;
}

export function CompactPagination({ page, pageSize, total, onPageChange, onPageSizeChange, pageSizes = [5, 10, 25, 50] }: Props) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(0, page), pages - 1);
  const start = total ? current * pageSize + 1 : 0;
  const end = Math.min(total, (current + 1) * pageSize);
  return <div className="compact-pagination" role="navigation" aria-label="Pagination">
    <span>{start}–{end} of {total}</span>
    <select aria-label="Rows per page" value={pageSize} onChange={(event) => onPageSizeChange(Number(event.target.value))}>
      {pageSizes.map((size) => <option key={size} value={size}>{size} / page</option>)}
    </select>
    <button type="button" aria-label="Previous page" disabled={current === 0} onClick={() => onPageChange(current - 1)}><ChevronLeft size={14} /></button>
    <span className="compact-pagination-page">{current + 1} / {pages}</span>
    <button type="button" aria-label="Next page" disabled={current >= pages - 1} onClick={() => onPageChange(current + 1)}><ChevronRight size={14} /></button>
  </div>;
}
