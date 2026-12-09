import { useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, Search, Pencil, Trash2, Save, X } from "lucide-react";
import { Badge, Button, Card, DateInput, EmptyState, Field, Input, Modal, RecordViewToggle, Select, type RecordViewMode, useSavedScreenView } from "./ui";

type PriceLog = {
  id: string; productName: string; priceDate: string; totalPrice: string; currency: string;
  category: string | null; brandName: string | null; shopName: string | null;
  quantity: string | null; unit: string | null; unitPrice: string | null;
  source: string | null; paymentId: string | null; notes: string | null;
};
type Draft = {
  productName: string; priceDate: string; totalPrice: string; currency: string; category: string;
  brandName: string; shopName: string; quantity: string; unit: string; unitPrice: string;
  source: string; paymentId: string; notes: string;
};
const emptyDraft = (): Draft => ({
  productName: "", priceDate: new Date().toISOString().slice(0, 10), totalPrice: "", currency: "INR",
  category: "", brandName: "", shopName: "", quantity: "", unit: "", unitPrice: "", source: "manual", paymentId: "", notes: "",
});
const text = (value: unknown) => value == null ? "" : String(value);
const dateLabel = (value: string) => value ? new Date(value + "T12:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
const money = (amount: number, currency: string) => {
  try { return new Intl.NumberFormat("en-IN", { style: "currency", currency: currency || "INR", maximumFractionDigits: 2 }).format(amount); }
  catch { return amount.toFixed(2) + " " + currency; }
};
function mapRow(row: Record<string, unknown>): PriceLog {
  return {
    id: text(row.id), productName: text(row.productName), priceDate: text(row.priceDate),
    totalPrice: text(row.totalPrice), currency: text(row.currency) || "INR", category: row.category == null ? null : text(row.category),
    brandName: row.brandName == null ? null : text(row.brandName), shopName: row.shopName == null ? null : text(row.shopName),
    quantity: row.quantity == null ? null : text(row.quantity), unit: row.unit == null ? null : text(row.unit),
    unitPrice: row.unitPrice == null ? null : text(row.unitPrice), source: row.source == null ? null : text(row.source),
    paymentId: row.paymentId == null ? null : text(row.paymentId), notes: row.notes == null ? null : text(row.notes),
  };
}
function toDraft(row?: PriceLog | null): Draft {
  if (!row) return emptyDraft();
  return {
    productName: row.productName, priceDate: row.priceDate, totalPrice: row.totalPrice, currency: row.currency,
    category: text(row.category), brandName: text(row.brandName), shopName: text(row.shopName), quantity: text(row.quantity),
    unit: text(row.unit), unitPrice: text(row.unitPrice), source: text(row.source) || "manual",
    paymentId: text(row.paymentId), notes: text(row.notes),
  };
}

export function ExternalPriceHistoryPage() {
  const saved = useSavedScreenView("external-product-price-history");
  const [records, setRecords] = useState<PriceLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState(saved.search ?? "");
  const [category, setCategory] = useState(saved.categoryFilter ?? "All categories");
  const [store, setStore] = useState(saved.storeFilter ?? "All shops");
  const [item, setItem] = useState(saved.itemFilter ?? "All items");
  const [from, setFrom] = useState(saved.from ?? "");
  const [to, setTo] = useState(saved.to ?? "");
  const [sortBy, setSortBy] = useState(saved.sortBy ?? "date-newest");
  const [view, setView] = useState<RecordViewMode>(saved.view === "grid" || saved.view === "list" || saved.view === "table" ? saved.view : "table");
  const [editor, setEditor] = useState<PriceLog | null | undefined>(undefined);
  const [draft, setDraft] = useState<Draft>(emptyDraft());

  async function reload() {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/finance-source?dataset=product_price_logs&limit=500&offset=0", { credentials: "same-origin", cache: "no-store" });
      const body: unknown = await response.json();
      if (!response.ok) throw new Error(typeof body === "object" && body !== null && "error" in body ? String((body as { error: unknown }).error) : "Could not load external product price records.");
      if (typeof body !== "object" || body === null || !("records" in body) || !Array.isArray((body as { records: unknown }).records)) throw new Error("The external price history response was invalid.");
      setRecords((body as { records: Record<string, unknown>[] }).records.map(mapRow));
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not load external price history."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void reload(); }, []);

  const categories = useMemo(() => [...new Set(records.map(r => r.category).filter((v): v is string => Boolean(v)))].sort(), [records]);
  const stores = useMemo(() => [...new Set(records.map(r => r.shopName).filter((v): v is string => Boolean(v)))].sort(), [records]);
  const names = useMemo(() => [...new Set(records.map(r => r.productName))].sort(), [records]);
  const filtered = useMemo(() => records.filter(r => {
    const haystack = [r.productName, r.category, r.brandName, r.shopName, r.notes, r.source].join(" ").toLowerCase();
    return (!search || haystack.includes(search.toLowerCase())) && (category === "All categories" || r.category === category) &&
      (store === "All shops" || r.shopName === store) && (item === "All items" || r.productName === item) &&
      (!from || r.priceDate >= from) && (!to || r.priceDate <= to);
  }).sort((a, b) => sortBy === "date-oldest" ? a.priceDate.localeCompare(b.priceDate) :
    sortBy === "price-highest" ? Number(b.totalPrice) - Number(a.totalPrice) :
    sortBy === "item" ? a.productName.localeCompare(b.productName) || b.priceDate.localeCompare(a.priceDate) :
    b.priceDate.localeCompare(a.priceDate)), [records, search, category, store, item, from, to, sortBy]);

  function openNew() { setDraft(emptyDraft()); setEditor(null); setNotice(""); }
  function openEdit(row: PriceLog) { setDraft(toDraft(row)); setEditor(row); setNotice(""); }
  async function save() {
    if (!draft.productName.trim() || !draft.priceDate || !draft.totalPrice || !Number.isFinite(Number(draft.totalPrice)) || Number(draft.totalPrice) < 0) {
      setNotice("Enter a product name, purchase date and valid non-negative total price."); return;
    }
    setSaving(true); setNotice(""); setError("");
    try {
      const response = await fetch("/api/finance-source", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: editor ? "updateProductPriceLog" : "createProductPriceLog",
          ...(editor ? { recordId: editor.id } : {}),
          ...draft, productName: draft.productName.trim(), totalPrice: Number(draft.totalPrice),
          category: draft.category.trim() || null, brandName: draft.brandName.trim() || null,
          shopName: draft.shopName.trim() || null, quantity: draft.quantity === "" ? null : Number(draft.quantity),
          unit: draft.unit.trim() || null, unitPrice: draft.unitPrice === "" ? null : Number(draft.unitPrice),
          source: draft.source.trim() || "manual", paymentId: draft.paymentId.trim() || null, notes: draft.notes.trim() || null,
        }),
      });
      const body: unknown = await response.json();
      if (!response.ok) throw new Error(typeof body === "object" && body !== null && "error" in body ? String((body as { error: unknown }).error) : "Could not save external price record.");
      setEditor(undefined); setNotice(editor ? "Price record updated in the external database." : "Price record added to the external database.");
      await reload();
    } catch (caught) { setNotice(caught instanceof Error ? caught.message : "Could not save the price record."); }
    finally { setSaving(false); }
  }
  async function remove(row: PriceLog) {
    if (!window.confirm("Delete the external price record for " + row.productName + "? This cannot be undone.")) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/finance-source", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "deleteProductPriceLog", recordId: row.id }) });
      const body: unknown = await response.json();
      if (!response.ok) throw new Error(typeof body === "object" && body !== null && "error" in body ? String((body as { error: unknown }).error) : "Could not delete the price record.");
      setNotice("Price record deleted from the external database."); await reload();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not delete the price record."); }
    finally { setSaving(false); }
  }

  const renderRows = (rows: PriceLog[]) => view === "table"
    ? <Card className="table-card"><table className="data-table mobile-card-table"><thead><tr><th>Product</th><th>Purchase date</th><th>Shop / Brand</th><th>Quantity</th><th>Price paid</th><th>Unit price</th><th>Source</th><th>Actions</th></tr></thead><tbody>{rows.map(r => <tr key={r.id}><td data-label="Product"><div className="table-primary">{r.productName}</div><div className="table-secondary">{r.category || "Uncategorised"}</div></td><td data-label="Purchase date">{dateLabel(r.priceDate)}</td><td data-label="Shop / Brand">{r.shopName || "—"}<div className="table-secondary">{r.brandName || "—"}</div></td><td data-label="Quantity">{r.quantity ? r.quantity + " " + (r.unit || "") : "—"}</td><td data-label="Price paid" className="table-total">{money(Number(r.totalPrice), r.currency)}</td><td data-label="Unit price">{r.unitPrice ? money(Number(r.unitPrice), r.currency) + (r.unit ? " / " + r.unit : "") : "—"}</td><td data-label="Source"><Badge>{r.source || "manual"}</Badge></td><td data-label="Actions"><div className="table-actions"><button className="icon-button" type="button" aria-label={"Edit " + r.productName} onClick={() => openEdit(r)}><Pencil size={14}/></button><button className="icon-button" type="button" aria-label={"Delete " + r.productName} onClick={() => void remove(r)} disabled={saving}><Trash2 size={14}/></button></div></td></tr>)}</tbody></table></Card>
    : <div className={view === "grid" ? "record-grid-layout" : "record-list-layout"}>{rows.map(r => <Card className="price-history-card" key={r.id}><div className="purchase-history-card-head"><div><div className="table-primary">{r.productName}</div><div className="table-secondary">{dateLabel(r.priceDate)} · {r.shopName || "Shop not recorded"}</div></div><strong className="table-total">{money(Number(r.totalPrice), r.currency)}</strong></div><div className="purchase-history-card-meta"><Badge>{r.category || "Uncategorised"}</Badge><span>{r.quantity ? r.quantity + " " + (r.unit || "") : "Quantity not recorded"}{r.unitPrice ? " · " + money(Number(r.unitPrice), r.currency) + " / " + (r.unit || "unit") : ""}</span></div><div className="table-actions"><Button size="sm" variant="outline" onClick={() => openEdit(r)}><Pencil size={13}/> Edit</Button><Button size="sm" variant="ghost" onClick={() => void remove(r)} disabled={saving}><Trash2 size={13}/> Delete</Button></div></Card>)}</div>;

  return <>
    <div className="page-heading"><div><p className="eyebrow">External source · product_price_logs</p><h1>Item price history</h1><p className="section-description">Every record is read and managed directly in the external Supabase database. No internal tracker data is used.</p></div><div className="page-heading-actions"><Button onClick={openNew}><Plus size={15}/> Add price record</Button><Button variant="outline" onClick={() => void reload()} disabled={loading}><RefreshCw size={14}/> Refresh</Button></div></div>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    {notice && <div className="alert alert-success" role="status">{notice}</div>}
    <div className="history-summary"><span className="section-description">{filtered.length} of {records.length} external price records</span><strong>Total recorded spend · {money(filtered.reduce((sum, r) => sum + Number(r.totalPrice || 0), 0), "INR")}</strong></div>
    <div className="toolbar filter-toolbar shopping-filter-toolbar">
      <div className="search-wrap"><Search size={15}/><Input aria-label="Search product price history" placeholder="Search product, shop, brand or notes…" value={search} onChange={e => setSearch(e.target.value)}/></div>
      <div className="shopping-quick-filters">
        <Field label="Product"><Select value={item} onChange={e => setItem(e.target.value)}><option>All items</option>{names.map(n => <option key={n}>{n}</option>)}</Select></Field>
        <Field label="Shop"><Select value={store} onChange={e => setStore(e.target.value)}><option>All shops</option>{stores.map(s => <option key={s}>{s}</option>)}</Select></Field>
        <Field label="Category"><Select value={category} onChange={e => setCategory(e.target.value)}><option>All categories</option>{categories.map(c => <option key={c}>{c}</option>)}</Select></Field>
        <Field label="From"><DateInput value={from} onValueChange={setFrom}/></Field>
        <Field label="To"><DateInput value={to} min={from || undefined} onValueChange={setTo}/></Field>
        <Field label="Sort"><Select value={sortBy} onChange={e => setSortBy(e.target.value)}><option value="date-newest">Date newest</option><option value="date-oldest">Date oldest</option><option value="item">Product A–Z</option><option value="price-highest">Price highest</option></Select></Field>
      </div>
      <RecordViewToggle value={view} onChange={setView} label="External product price history" screen="external-product-price-history" settings={{ search, itemFilter: item, storeFilter: store, categoryFilter: category, from, to, sortBy }}/>
      <Badge>{filtered.length} records</Badge>
    </div>
    {loading ? <Card><p className="section-description">Loading records from external product_price_logs…</p></Card> : filtered.length ? renderRows(filtered) : <Card><EmptyState icon={<Search size={18}/>} title="No price records found" description={records.length ? "Change your filters or add a new external price record." : "No records exist in the external product_price_logs table yet."}/></Card>}
    {editor !== undefined && <Modal title={editor ? "Edit external price record" : "Add external price record"} onClose={() => !saving && setEditor(undefined)} wide>
      <div className="form-grid">
        <Field label="Product name"><Input required value={draft.productName} onChange={e => setDraft(d => ({ ...d, productName: e.target.value }))}/></Field>
        <Field label="Purchase date"><DateInput required value={draft.priceDate} onValueChange={v => setDraft(d => ({ ...d, priceDate: v }))}/></Field>
        <Field label="Total price"><Input required type="number" min="0" step="0.01" value={draft.totalPrice} onChange={e => setDraft(d => ({ ...d, totalPrice: e.target.value }))}/></Field>
        <Field label="Currency"><Input value={draft.currency} maxLength={3} onChange={e => setDraft(d => ({ ...d, currency: e.target.value.toUpperCase() }))}/></Field>
        <Field label="Category"><Input value={draft.category} onChange={e => setDraft(d => ({ ...d, category: e.target.value }))}/></Field>
        <Field label="Brand"><Input value={draft.brandName} onChange={e => setDraft(d => ({ ...d, brandName: e.target.value }))}/></Field>
        <Field label="Shop"><Input value={draft.shopName} onChange={e => setDraft(d => ({ ...d, shopName: e.target.value }))}/></Field>
        <Field label="Quantity"><Input type="number" min="0" step="any" value={draft.quantity} onChange={e => setDraft(d => ({ ...d, quantity: e.target.value }))}/></Field>
        <Field label="Unit"><Input value={draft.unit} onChange={e => setDraft(d => ({ ...d, unit: e.target.value }))}/></Field>
        <Field label="Unit price"><Input type="number" min="0" step="0.0001" value={draft.unitPrice} onChange={e => setDraft(d => ({ ...d, unitPrice: e.target.value }))}/></Field>
        <Field label="Source"><Input value={draft.source} onChange={e => setDraft(d => ({ ...d, source: e.target.value }))}/></Field>
        <Field label="Payment reference (optional)"><Input value={draft.paymentId} onChange={e => setDraft(d => ({ ...d, paymentId: e.target.value }))}/></Field>
        <Field className="full" label="Notes"><textarea className="field textarea" rows={3} value={draft.notes} onChange={e => setDraft(d => ({ ...d, notes: e.target.value }))}/></Field>
      </div>
      <div className="modal-actions"><Button variant="outline" onClick={() => setEditor(undefined)} disabled={saving}>Cancel</Button><Button onClick={() => void save()} disabled={saving}><Save size={14}/>{saving ? "Saving…" : "Save to external database"}</Button></div>
    </Modal>}
  </>;
}
