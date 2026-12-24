def edit(path, pairs):
    s = open(path, encoding='utf-8').read()
    for old, new in pairs:
        assert s.count(old) == 1, (path, s.count(old), old[:100])
        s = s.replace(old, new)
    open(path, 'w', encoding='utf-8').write(s)

# compact, single-line pager
p = 'src/components/PaginationControls.tsx'
s = open(p, encoding='utf-8').read()
s += '''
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
'''
open(p, 'w', encoding='utf-8').write(s)

# App.tsx: state, paged rows, new card
p = 'src/App.tsx'
s = open(p, encoding='utf-8').read()
def rep(old, new):
    global s
    assert s.count(old) == 1, (s.count(old), old[:100])
    s = s.replace(old, new)
rep('import { PaginationControls } from "./components/PaginationControls";',
    'import { CompactPagination, PaginationControls } from "./components/PaginationControls";')
rep('  const [sourceFilter, setSourceFilter] = useState<string[]>(() => parseMultiFilter(initialFilters?.source, ALL_SHOPPING_SOURCES));',
    '  const [sourceFilter, setSourceFilter] = useState<string[]>(() => parseMultiFilter(initialFilters?.source, ALL_SHOPPING_SOURCES));\n  const [trendSearch, setTrendSearch] = useState("");\n  const [trendPage, setTrendPage] = useState(0);\n  const [trendPageSize, setTrendPageSize] = useState(10);')
rep('  const tripRows = summarizeShoppingTrips(localPurchases, data.trips);',
    '''  const trendNeedle = trendSearch.trim().toLocaleLowerCase();
  const filteredTrendRows = trendNeedle ? categoryTrendRows.filter((row) => row.name.toLocaleLowerCase().includes(trendNeedle)) : categoryTrendRows;
  const trendPageIndex = Math.min(trendPage, Math.max(0, Math.ceil(filteredTrendRows.length / trendPageSize) - 1));
  const pagedTrendRows = filteredTrendRows.slice(trendPageIndex * trendPageSize, (trendPageIndex + 1) * trendPageSize);
  const tripRows = summarizeShoppingTrips(localPurchases, data.trips);''')
lines = s.split('\n')
idx = [i for i, l in enumerate(lines) if l.startswith('      <Card><div className="card-head"><div><h2 className="section-title">Category trend</h2>')]
assert len(idx) == 1
lines[idx[0]] = '''      <Card><div className="card-head card-head-controls"><div><h2 className="section-title">Category trend</h2><p className="section-description">Monthly recorded payments within the selected filters · {selectedCurrency}</p></div>{categoryTrendRows.length > 0 && months.length > 0 && <div className="inline-controls"><div className="inline-search"><Input aria-label="Search categories" placeholder="Search category" value={trendSearch} onChange={(event) => { setTrendSearch(event.target.value); setTrendPage(0); }} /></div><CompactPagination page={trendPageIndex} pageSize={trendPageSize} total={filteredTrendRows.length} onPageChange={setTrendPage} onPageSizeChange={(size) => { setTrendPageSize(size); setTrendPage(0); }} /></div>}</div>{categoryTrendRows.length && months.length ? <div className="shopping-report-table-wrap"><table className="data-table shopping-trend-table"><thead><tr><th>Category</th>{months.map((month) => <th key={month.key} className="is-number">{month.label}</th>)}</tr></thead><tbody>{pagedTrendRows.length ? pagedTrendRows.map((row) => <tr key={row.name}><td><div className="table-primary">{row.name}</div></td>{row.totals.map((total, index) => <td key={`${row.name}:${months[index].key}`} className={`is-number${total === 0 ? " is-zero" : ""}`}>{formatReportCurrency(total)}</td>)}</tr>) : <tr><td colSpan={months.length + 1} className="report-empty">No categories match this search.</td></tr>}</tbody></table></div> : <EmptyState icon={<ShoppingBasket size={18} />} title="No category trends yet" description="Try widening the date range or changing the store, category, source, or currency." />}</Card>'''
s = '\n'.join(lines)
open(p, 'w', encoding='utf-8').write(s)

css = '''
/* Category trend: inline controls and paging */
.card-head-controls{display:flex;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;gap:12px 16px}
.card-head-controls .inline-controls{display:flex;align-items:center;flex-wrap:wrap;gap:10px 14px;margin-left:auto}
.inline-search input{width:170px;height:30px;font-size:11px}
.compact-pagination{display:inline-flex;align-items:center;gap:8px;color:var(--muted,#7a847a);font-size:11px;white-space:nowrap}
.compact-pagination select{height:30px;padding:0 8px;border:1px solid var(--border,#dce4dc);border-radius:8px;background:transparent;color:inherit;font-size:11px}
.compact-pagination button{display:inline-grid;place-items:center;width:30px;height:30px;padding:0;border:1px solid var(--border,#dce4dc);border-radius:8px;background:transparent;color:inherit;cursor:pointer}
.compact-pagination button:disabled{opacity:.4;cursor:default}
.compact-pagination-page{min-width:56px;text-align:center;font-weight:600;color:var(--text,inherit)}
.shopping-trend-table th.is-number,.shopping-trend-table td.is-number{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.shopping-trend-table td:first-child{min-width:170px}
.shopping-trend-table td.is-zero{opacity:.45}
@media(max-width:700px){.card-head-controls .inline-controls{margin-left:0;width:100%}.inline-search{flex:1 1 140px}.inline-search input{width:100%}}
'''
open('src/styles.css', 'a', encoding='utf-8').write(css)
