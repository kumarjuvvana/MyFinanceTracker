import { useCallback, useEffect, useMemo, useState } from "react";
import { Clock3, Database, RefreshCw, Search, ShoppingBasket, Store } from "lucide-react";
import "./ExternalMasterData.css";
import { Button, Card, EmptyState, Field, Input } from "./ui";
import { MultiSelect } from "./MultiSelect";
import { PaginationControls } from "./PaginationControls";

type MasterProduct = {
  id: string;
  name: string;
  category: string;
  unit: string;
  unitPrice: string | null;
  currency: string | null;
  lastSeen: string;
  priceEntries: string;
};
type MasterStore = {
  id: string;
  name: string;
  lastSeen: string;
  priceEntries: string;
};
type Dataset = "master_products" | "master_stores";

async function loadDataset<T>(dataset: Dataset, signal: AbortSignal): Promise<{ records: T[]; total: number }> {
  const records: T[] = [];
  let offset = 0;
  let total = 0;
  let hasMore = true;
  while (hasMore) {
    const params = new URLSearchParams({ dataset, offset: String(offset), limit: "500" });
    const response = await fetch(`/api/finance-source?${params}`, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message = body && typeof body === "object" && "error" in body && typeof body.error === "string"
        ? body.error : `Could not load external ${dataset.replace("master_", "")} data (HTTP ${response.status}).`;
      throw new Error(message);
    }
    if (!body || typeof body !== "object" || !("records" in body) || !Array.isArray(body.records) ||
      !("total" in body) || typeof body.total !== "number" || !("hasMore" in body) || typeof body.hasMore !== "boolean") {
      throw new Error("The external database returned an invalid master-data response.");
    }
    if (offset === 0) total = body.total;
    records.push(...body.records as T[]);
    hasMore = body.hasMore;
    offset += body.records.length;
    if (hasMore && body.records.length === 0) throw new Error("The external database returned an empty page while more records were expected.");
  }
  return { records, total };
}

function formatDate(value: string) {
  if (!value) return "—";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}

export function ExternalMasterData() {
  const [tab, setTab] = useState<"products" | "stores">("products");
  const [products, setProducts] = useState<MasterProduct[]>([]);
  const [stores, setStores] = useState<MasterStore[]>([]);
  const [productTotal, setProductTotal] = useState(0);
  const [storeTotal, setStoreTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async (signal?: AbortSignal) => {
    setRefreshing(true);
    setError("");
    try {
      const controller = signal ? null : new AbortController();
      const activeSignal = signal ?? controller!.signal;
      const [productResult, storeResult] = await Promise.all([
        loadDataset<MasterProduct>("master_products", activeSignal),
        loadDataset<MasterStore>("master_stores", activeSignal),
      ]);
      if (!activeSignal.aborted) {
        setProducts(productResult.records);
        setStores(storeResult.records);
        setProductTotal(productResult.total);
        setStoreTotal(storeResult.total);
      }
    } catch (caught) {
      if (!signal?.aborted) setError(caught instanceof Error ? caught.message : "Could not load master data from the external database.");
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);

  const categories = useMemo(() => [...new Set<string>(products.map((entry) => entry.category || "Uncategorized"))]
    .sort((a, b) => a.localeCompare(b)), [products]);
  const activeCategories = useMemo(() => category.filter((name) => categories.includes(name)), [category, categories]);
  const latestRecorded = useMemo(() => [...products, ...stores].map((entry) => entry.lastSeen).filter(Boolean).sort().pop() ?? "", [products, stores]);
  const filteredProducts = useMemo(() => products.filter((entry) =>
    (activeCategories.length === 0 || activeCategories.includes(entry.category || "Uncategorized")) &&
    `${entry.name} ${entry.category} ${entry.unit}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
  ), [products, search, activeCategories]);
  const filteredStores = useMemo(() => stores.filter((entry) =>
    entry.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
  ), [stores, search]);
  const count = tab === "products" ? filteredProducts.length : filteredStores.length;
  const pageCount = Math.max(1, Math.ceil(count / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const visibleProducts = filteredProducts.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const visibleStores = filteredStores.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  function selectTab(next: "products" | "stores") {
    setTab(next);
    setSearch("");
    setCategory([]);
    setPage(0);
  }
  const pagination = count > 0 && !loading
    ? <PaginationControls page={currentPage} pageSize={pageSize} total={count} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(0); }} />
    : null;

  return <>
    <div className="page-head">
      <div className="page-head-with-icon">
        <span className="page-head-icon" aria-hidden="true"><Database size={20} /></span>
        <div className="page-head-text">
          <p className="eyebrow">Shopping · External database</p>
          <h1 className="page-title">Master data</h1>
          <p className="page-subtitle">Products and stores derived from the connected price logs. This screen is read-only.</p>
        </div>
      </div>
      <div className="external-trip-actions">
        <Button type="button" variant="outline" onClick={() => void refresh()} disabled={loading || refreshing}>
          <RefreshCw size={15} className={refreshing ? "is-spinning" : ""} /> {refreshing ? "Refreshing…" : "Refresh"}
        </Button>
      </div>
    </div>
    <p className="external-trip-source-note"><Database size={12} /> Source: external <strong>product_price_logs</strong> · read only · distinct names come from existing price-log records, nothing is stored locally.</p>
    {error && <div className="alert alert-error" role="alert">{error}</div>}

    <div className="stat-grid external-trip-stats">
      <Card className="stat-card"><div className="stat-top"><span>Products</span><ShoppingBasket size={16} /></div><p className="stat-value">{loading ? "—" : productTotal}</p><div className="stat-foot">Distinct product names</div></Card>
      <Card className="stat-card"><div className="stat-top"><span>Stores</span><Store size={16} /></div><p className="stat-value">{loading ? "—" : storeTotal}</p><div className="stat-foot">Distinct store names</div></Card>
      <Card className="stat-card"><div className="stat-top"><span>Latest record</span><Clock3 size={16} /></div><p className="stat-value">{loading ? "—" : formatDate(latestRecorded)}</p><div className="stat-foot">Most recent price-log entry</div></Card>
    </div>

    <div className="asset-type-tabs" role="tablist" aria-label="Master data screens">
      <button type="button" role="tab" aria-selected={tab === "products"} onClick={() => selectTab("products")}><ShoppingBasket size={13} /> Products ({productTotal})</button>
      <button type="button" role="tab" aria-selected={tab === "stores"} onClick={() => selectTab("stores")}><Store size={13} /> Stores ({storeTotal})</button>
    </div>

    <div className="toolbar filter-toolbar shopping-filter-toolbar">
      <div className="search-wrap"><Search size={15} /><Input aria-label={tab === "products" ? "Search products" : "Search stores"} placeholder={tab === "products" ? "Search products, categories or units…" : "Search stores…"} value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} /></div>
      {tab === "products" && <Field label="Category"><MultiSelect ariaLabel="Filter by category" allLabel="All categories" options={categories} value={activeCategories} onChange={(next) => { setCategory(next); setPage(0); }} /></Field>}
    </div>
    <p className="section-description">{count} matching {tab} · {tab === "products" ? productTotal : storeTotal} total</p>

    {loading ? <Card><p className="section-description">Loading {tab} from the external database…</p></Card> :
      count === 0 ? <Card><EmptyState icon={tab === "products" ? <ShoppingBasket size={18} /> : <Store size={18} />} title={`No ${tab} found`} description={search.trim() || activeCategories.length ? "Nothing matches the current search or filters." : `No ${tab} found in external price logs.`} /></Card> : <>
        {pagination}
        <Card className="table-card">
          {tab === "products" ? <table className="data-table mobile-card-table master-data-table">
            <thead><tr><th>Product</th><th>Category</th><th>Unit</th><th className="is-numeric">Latest unit price</th><th>Last recorded</th><th className="is-numeric">Price entries</th></tr></thead>
            <tbody>{visibleProducts.map((entry) => <tr key={entry.id}>
              <td data-label="Product"><span className="table-primary">{entry.name}</span></td>
              <td data-label="Category">{entry.category || "Uncategorized"}</td>
              <td data-label="Unit">{entry.unit || "—"}</td>
              <td data-label="Latest unit price" className="is-numeric">{entry.unitPrice === null || entry.unitPrice === "" ? "—" : `${entry.currency || "INR"} ${Number(entry.unitPrice).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`}</td>
              <td data-label="Last recorded">{formatDate(entry.lastSeen)}</td>
              <td data-label="Price entries" className="is-numeric">{Number(entry.priceEntries) || 1}</td>
            </tr>)}</tbody>
          </table> : <table className="data-table mobile-card-table master-data-table">
            <thead><tr><th>Store</th><th>Last recorded</th><th className="is-numeric">Price entries</th></tr></thead>
            <tbody>{visibleStores.map((entry) => <tr key={entry.id}>
              <td data-label="Store"><span className="table-primary">{entry.name}</span></td>
              <td data-label="Last recorded">{formatDate(entry.lastSeen)}</td>
              <td data-label="Price entries" className="is-numeric">{Number(entry.priceEntries) || 1}</td>
            </tr>)}</tbody>
          </table>}
        </Card>
        {pagination}
      </>}
    <p className="section-description">Read-only view · Changes to source records are not available here.</p>
  </>;
}
