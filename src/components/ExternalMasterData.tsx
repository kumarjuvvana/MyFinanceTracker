import { useCallback, useEffect, useMemo, useState } from "react";
import { Database, RefreshCw, Search, ShoppingBasket, Store } from "lucide-react";
import "./ExternalMasterData.css";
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

  const filteredProducts = useMemo(() => products.filter((entry) =>
    `${entry.name} ${entry.category} ${entry.unit}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
  ), [products, search]);
  const filteredStores = useMemo(() => stores.filter((entry) =>
    entry.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
  ), [stores, search]);
  const count = tab === "products" ? filteredProducts.length : filteredStores.length;
  const pageCount = Math.max(1, Math.ceil(count / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const visibleProducts = filteredProducts.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const visibleStores = filteredStores.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  return <section className="external-master">
    <header className="external-master-heading">
      <div>
        <p className="external-master-eyebrow">Shopping · External database</p>
        <h1>Master data</h1>
        <p className="external-master-subtitle">Products and stores are displayed directly from the connected Supabase source. This screen is read-only.</p>
      </div>
      <button type="button" className="external-master-refresh" onClick={() => void refresh()} disabled={loading || refreshing}>
        <RefreshCw size={15} className={refreshing ? "is-spinning" : ""} /> {refreshing ? "Refreshing…" : "Refresh"}
      </button>
    </header>

    <div className="external-master-source">
      <Database size={16} />
      <div><strong>External source: product_price_logs</strong><span>Distinct product and store names are derived from existing price-log records. No local JSON or application database is used.</span></div>
      <span className="external-master-readonly">READ ONLY</span>
    </div>

    <div className="external-master-tabs" role="tablist" aria-label="Master data screens">
      <button type="button" role="tab" aria-selected={tab === "products"} className={tab === "products" ? "active" : ""} onClick={() => { setTab("products"); setSearch(""); setPage(0); }}>
        <ShoppingBasket size={16} /> Products <span>{productTotal}</span>
      </button>
      <button type="button" role="tab" aria-selected={tab === "stores"} className={tab === "stores" ? "active" : ""} onClick={() => { setTab("stores"); setSearch(""); setPage(0); }}>
        <Store size={16} /> Stores <span>{storeTotal}</span>
      </button>
    </div>

    <div className="external-master-toolbar">
      <label><Search size={15} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} placeholder={tab === "products" ? "Search products, categories or units…" : "Search stores…"} /></label>
      <span>{count} matching {tab} · {tab === "products" ? productTotal : storeTotal} total</span>
    </div>

    {error && <div className="external-master-error" role="alert">{error}</div>}
    {loading ? <div className="external-master-empty">Loading {tab} from Supabase…</div> :
      tab === "products" ? filteredProducts.length ? <div className="external-master-table-wrap"><table className="external-master-table">
        <thead><tr><th>Product</th><th>Category</th><th>Unit</th><th>Latest unit price</th><th>Last recorded</th><th>Price entries</th></tr></thead>
        <tbody>{visibleProducts.map((entry) => <tr key={entry.id}><td><strong>{entry.name}</strong></td><td>{entry.category || "Uncategorized"}</td><td>{entry.unit || "—"}</td><td>{entry.unitPrice === null || entry.unitPrice === "" ? "—" : `${entry.currency || "INR"} ${Number(entry.unitPrice).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`}</td><td>{formatDate(entry.lastSeen)}</td><td>{Number(entry.priceEntries) || 1}</td></tr>)}</tbody>
      </table></div> : <div className="external-master-empty">No products found in external price logs.</div>
      : filteredStores.length ? <div className="external-master-table-wrap"><table className="external-master-table">
        <thead><tr><th>Store</th><th>Last recorded</th><th>Price entries</th></tr></thead>
        <tbody>{visibleStores.map((entry) => <tr key={entry.id}><td><strong>{entry.name}</strong></td><td>{formatDate(entry.lastSeen)}</td><td>{Number(entry.priceEntries) || 1}</td></tr>)}</tbody>
      </table></div> : <div className="external-master-empty">No stores found in external price logs.</div>}
    {count > 0 && <PaginationControls page={currentPage} pageSize={pageSize} total={count} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(0); }} />}
    <p className="external-master-footnote">Read-only view · Changes to source records are not available here.</p>
  </section>;
}
