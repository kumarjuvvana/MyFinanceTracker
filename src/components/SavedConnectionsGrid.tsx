import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { KeyRound, Pencil, Search, Trash2 } from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, Input, RecordViewToggle, Select, type RecordViewMode, useSavedScreenView } from "./ui";
import { MultiSelect, parseMultiFilter } from "./MultiSelect";
import { PaginationControls } from "./PaginationControls";

export type ConnectionGridRow = {
  id: string;
  name: string;
  subtitle?: string;
  provider: string;
  projectId: string;
  database: string;
  host: string;
  modules: string[];
  status: string;
  builtIn: boolean;
};

type Props = {
  rows: ConnectionGridRow[];
  busy: boolean;
  expandedId: string;
  onToggleExpand: (id: string) => void;
  onRead: (id: string) => void;
  onEdit: (id: string) => void;
  onRemove: (id: string) => void;
  renderDetails: (id: string) => ReactNode;
};

const compare = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });

export function SavedConnectionsGrid({ rows, busy, expandedId, onToggleExpand, onRead, onEdit, onRemove, renderDetails }: Props) {
  const saved = useSavedScreenView("database-connections");
  const [search, setSearch] = useState(saved.search ?? "");
  const [moduleFilter, setModuleFilter] = useState<string[]>(() => parseMultiFilter(saved.moduleFilter, "All modules"));
  const [statusFilter, setStatusFilter] = useState<string[]>(() => parseMultiFilter(saved.statusFilter, "All statuses"));
  const [sortBy, setSortBy] = useState(saved.sortBy ?? "name-asc");
  const [view, setView] = useState<RecordViewMode>((saved.view === "grid" || saved.view === "list" || saved.view === "table") ? saved.view : "table");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  useEffect(() => { setPage(0); }, [search, moduleFilter, statusFilter, sortBy]);

  const moduleOptions = useMemo(() => [...new Set(rows.flatMap((row) => row.modules))].sort(compare), [rows]);
  const statusOptions = useMemo(() => [...new Set(rows.map((row) => row.status).filter(Boolean))].sort(compare), [rows]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return rows
      .filter((row) => !needle || [row.name, row.provider, row.projectId, row.database, row.host, row.status, ...row.modules].join(" ").toLocaleLowerCase().includes(needle))
      .filter((row) => moduleFilter.length === 0 || row.modules.some((module) => moduleFilter.includes(module)))
      .filter((row) => statusFilter.length === 0 || statusFilter.includes(row.status))
      .sort((a, b) => {
        if (a.builtIn !== b.builtIn) return a.builtIn ? -1 : 1;
        if (sortBy === "name-desc") return compare(b.name, a.name);
        if (sortBy === "project") return compare(a.projectId, b.projectId) || compare(a.name, b.name);
        if (sortBy === "module") return compare(a.modules[0] ?? "", b.modules[0] ?? "") || compare(a.name, b.name);
        return compare(a.name, b.name);
      });
  }, [rows, search, moduleFilter, statusFilter, sortBy]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  const actions = (row: ConnectionGridRow) => (
    <div className="table-actions">
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => onRead(row.id)}>Read tables</Button>
      {!row.builtIn && <>
        <button type="button" className="icon-button" aria-label={`Edit ${row.name}`} onClick={() => onEdit(row.id)}><Pencil size={14} /></button>
        <button type="button" className="icon-button" aria-label={`Remove ${row.name}`} onClick={() => onRemove(row.id)}><Trash2 size={14} /></button>
      </>}
    </div>
  );

  const nameCell = (row: ConnectionGridRow) => row.builtIn
    ? <><strong>{row.name}</strong>{row.subtitle && <div className="section-description">{row.subtitle}</div>}</>
    : <button type="button" className="text-button" aria-expanded={expandedId === row.id} onClick={() => onToggleExpand(row.id)}>{row.name}</button>;

  const tableView = (
    <div className="table-scroll">
      <table className="data-table mobile-card-table">
        <thead><tr><th>Connection</th><th>Provider</th><th>Project ID</th><th>Database</th><th>Host</th><th>Modules</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>
          {pageRows.map((row) => (
            <Fragment key={row.id}>
              <tr>
                <td data-label="Connection">{nameCell(row)}</td>
                <td data-label="Provider">{row.provider}</td>
                <td data-label="Project ID">{row.projectId || "—"}</td>
                <td data-label="Database">{row.database}</td>
                <td data-label="Host">{row.host}</td>
                <td data-label="Modules">{row.modules.join(", ") || "—"}</td>
                <td data-label="Status"><Badge>{row.status}</Badge></td>
                <td data-label="Actions">{actions(row)}</td>
              </tr>
              {expandedId === row.id && <tr><td colSpan={8}>{renderDetails(row.id)}</td></tr>}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );

  const cardView = (
    <div className={view === "grid" ? "record-grid-layout" : "record-list-layout"}>
      {pageRows.map((row) => (
        <Card className="purchase-history-card" key={row.id}>
          <div className="purchase-history-card-head">
            <div>
              <div className="table-primary">{nameCell(row)}</div>
              <div className="table-secondary">{row.provider} · {row.database} · {row.projectId || "—"}</div>
            </div>
            <Badge>{row.status}</Badge>
          </div>
          <div className="purchase-history-card-meta">
            <span>{row.host}</span>
            <span>{row.modules.join(", ") || "—"}</span>
          </div>
          {actions(row)}
          {expandedId === row.id && renderDetails(row.id)}
        </Card>
      ))}
    </div>
  );

  return (
    <Card className="connector-card">
      <div className="card-head">
        <div>
          <h2 className="section-title">Saved connection profiles</h2>
          <p className="section-description">Assignments remain labels for other modules. Use Read tables to browse this database without changing any data.</p>
        </div>
        <Badge>{rows.length}</Badge>
      </div>
      <div className="toolbar filter-toolbar shopping-filter-toolbar">
        <div className="search-wrap"><Search size={15} /><Input placeholder="Search connection, project, host, module…" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
        <div className="shopping-quick-filters">
          <Field label="Module"><MultiSelect ariaLabel="Filter connections by module" allLabel="All modules" options={moduleOptions} value={moduleFilter} onChange={setModuleFilter} /></Field>
          <Field label="Status"><MultiSelect ariaLabel="Filter connections by status" allLabel="All statuses" options={statusOptions} value={statusFilter} onChange={setStatusFilter} /></Field>
          <Field label="Sort">
            <Select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
              <option value="name-asc">Name A–Z</option>
              <option value="name-desc">Name Z–A</option>
              <option value="project">Project ID</option>
              <option value="module">Module</option>
            </Select>
          </Field>
        </div>
        <RecordViewToggle
          value={view}
          onChange={setView}
          label="Database connections"
          screen="database-connections"
          settings={{
            search,
            moduleFilter: moduleFilter.length ? moduleFilter.join("||") : "All modules",
            statusFilter: statusFilter.length ? statusFilter.join("||") : "All statuses",
            sortBy,
          }}
        />
        <Badge>{filtered.length} connections</Badge>
      </div>
      {filtered.length === 0
        ? <EmptyState icon={<KeyRound size={18} />} title="No connections match" description="Adjust the search or filters, or save a new encrypted profile above." />
        : <>
          <PaginationControls page={currentPage} pageSize={pageSize} total={filtered.length} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(0); }} />
          {view === "table" ? tableView : cardView}
          <PaginationControls page={currentPage} pageSize={pageSize} total={filtered.length} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(0); }} />
        </>}
    </Card>
  );
}
