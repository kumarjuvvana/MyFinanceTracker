import { useEffect, useMemo, useState, type FormEvent } from "react";
import { CalendarDays, CircleDollarSign, Database, Wallet, ChevronDown, Grid2X2, List, Pencil, Plus, RefreshCw, Save, Search, ShoppingBag, Store as StoreIcon, Table2 } from "lucide-react";
import { Badge, Button, Card, DateInput, EmptyState, Field, Input, Modal, Select } from "./ui";
import { loadExternalShoppingPayments, type ExternalShoppingPayment } from "../lib/shoppingCashflow";
import { today } from "../lib/data";
import { PaginationControls } from "./PaginationControls";

const SHOPPING_CATEGORIES = ["Groceries","Vegetables","Fruits","Food & Tiffins","Coffees & Teas","Coffee Mixures","Water & SoftDrinks","Bakery Products","Shopping-Clothes","Pickles","Curries","ICE  Creams","Self Care & Grooming","Electricals","Constructions","Medicine"] as const;
type RecordViewMode = "grid" | "list" | "table";
type SavedTripsView = { search?: string; storeFilter?: string; categoryFilter?: string; from?: string; to?: string; groupBy?: string; sortBy?: string; view?: RecordViewMode };
const TRIPS_VIEW_KEY = "myfinancetracker.external-shopping-trips.view";
function readSavedTripsView(): SavedTripsView { try { return JSON.parse(window.localStorage.getItem(TRIPS_VIEW_KEY) ?? "{}") as SavedTripsView; } catch { return {}; } }
type PaymentDraft = { id?: string; date: string; traderName: string; category: string; amount: string; notes: string; method: string; account: string };
type TripGroup = { id: string; date: string; store: string; payments: ExternalShoppingPayment[]; total: number };
function money(value: number, currency = "INR") { try { return new Intl.NumberFormat("en-IN",{style:"currency",currency,maximumFractionDigits:2}).format(value); } catch { return value.toFixed(2); } }
function dateText(value: string) { return value ? new Date(`${value}T12:00:00`).toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"}) : "Date not recorded"; }
function errorText(body: unknown, fallback: string) { return typeof body==="object" && body!==null && "error" in body && typeof (body as {error?:unknown}).error==="string" ? (body as {error:string}).error : fallback; }

export function ExternalShoppingTripsPage() {
  const [saved] = useState(readSavedTripsView);
  const [payments,setPayments] = useState<ExternalShoppingPayment[]>([]);
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [refreshVersion,setRefreshVersion] = useState(0);
  const [search,setSearch] = useState(saved.search ?? "");
  const [storeFilter,setStoreFilter] = useState(saved.storeFilter === "All stores" ? "All shops" : saved.storeFilter ?? "All shops");
  const [categoryFilter,setCategoryFilter] = useState(saved.categoryFilter ?? "All categories");
  const [from,setFrom] = useState(saved.from ?? "");
  const [to,setTo] = useState(saved.to ?? "");
  const [groupBy,setGroupBy] = useState(saved.groupBy === "store" ? "shop" : ["date","month","shop","none"].includes(saved.groupBy ?? "") ? saved.groupBy! : "date");
  const [sortBy,setSortBy] = useState(saved.sortBy === "store" ? "shop" : saved.sortBy === "total-highest" ? "amount-highest" : ["date-newest","date-oldest","shop","amount-highest"].includes(saved.sortBy ?? "") ? saved.sortBy! : "date-newest");
  const [view,setView] = useState<RecordViewMode>(saved.view==="grid"||saved.view==="list"||saved.view==="table" ? saved.view : "table");
  const [page,setPage] = useState(0);
  const [pageSize,setPageSize] = useState(25);
  useEffect(() => { setPage(0); }, [search,storeFilter,categoryFilter,from,to,sortBy,groupBy]);
  const [editor,setEditor] = useState<PaymentDraft|null>(null);
  const [expanded,setExpanded] = useState<string[]>([]);
  const [viewSaved,setViewSaved] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError("");
    loadExternalShoppingPayments("","",controller.signal).then((rows) => { if(!controller.signal.aborted) setPayments(rows); })
      .catch((caught:unknown) => { if(!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "Could not load external shopping payments."); })
      .finally(() => { if(!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  },[refreshVersion]);

  const eligible = useMemo(() => payments.filter((p) => p.status.toLocaleLowerCase()==="paid" &&
    SHOPPING_CATEGORIES.some((c) => c.toLocaleLowerCase()===p.category.trim().toLocaleLowerCase()) &&
    !/\b(emi|loan|mortgage|bank transfer)\b/i.test([p.category,p.traderName,p.payee,p.notes].join(" "))),[payments]);
  const shops = useMemo(() => [...new Set(eligible.map((p) => p.traderName||p.payee||"Unknown shop"))].sort((a,b)=>a.localeCompare(b)),[eligible]);
  const trips = useMemo(() => {
    const grouped = new Map<string,TripGroup>();
    const categoryPayments = categoryFilter === "All categories" ? eligible : eligible.filter((p) => p.category === categoryFilter);
    for(const p of categoryPayments) {
      const store=p.traderName||p.payee||"Unknown shop", id=`${p.date}::${store.toLocaleLowerCase()}`;
      const group=grouped.get(id)??{id,date:p.date,store,payments:[],total:0};
      group.payments.push(p); group.total+=p.amount; grouped.set(id,group);
    }
    const query=search.trim().toLocaleLowerCase();
    return [...grouped.values()].filter((trip) => {
      const haystack=[trip.date,trip.store,...trip.payments.flatMap((p)=>[p.category,p.notes,p.payee,p.method,p.account])].join(" ").toLocaleLowerCase();
      return (!query||haystack.includes(query))&&(storeFilter==="All shops"||trip.store===storeFilter)&&(!from||trip.date>=from)&&(!to||trip.date<=to)&&
        (categoryFilter==="All categories"||trip.payments.some((p)=>p.category===categoryFilter));
    }).sort((a,b)=>sortBy==="date-oldest"?a.date.localeCompare(b.date):sortBy==="shop"?a.store.localeCompare(b.store)||b.date.localeCompare(a.date):sortBy==="amount-highest"?b.total-a.total||b.date.localeCompare(a.date):b.date.localeCompare(a.date));
  },[eligible,search,storeFilter,categoryFilter,from,to,sortBy]);

  const pageCount=Math.max(1,Math.ceil(trips.length/pageSize));
  const currentPage=Math.min(page,pageCount-1);
  const pageTrips=trips.slice(currentPage*pageSize,(currentPage+1)*pageSize);
  const tripGroups=useMemo(()=>{
    if(groupBy==="none") return [{key:"all",title:"All shopping trips",trips:pageTrips}];
    const map=new Map<string,TripGroup[]>();
    for(const trip of pageTrips) { const key=groupBy==="shop"?trip.store:groupBy==="month"?trip.date.slice(0,7):trip.date; map.set(key,[...(map.get(key)??[]),trip]); }
    return [...map.entries()].map(([key,records])=>({key,title:groupBy==="shop"?key:groupBy==="month"?new Date(`${key}-01T12:00:00`).toLocaleDateString("en-IN",{month:"long",year:"numeric"}):dateText(key),trips:records}));
  },[pageTrips,groupBy]);

  async function persistPayment(draft:PaymentDraft) {
    setSaving(true);setError("");setNotice("");
    try {
      const response=await fetch("/api/finance-source",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:draft.id?"updatePayment":"createPayment",...(draft.id?{paymentId:draft.id}:{}),date:draft.date,traderName:draft.traderName.trim(),category:draft.category,amount:Number(draft.amount),notes:draft.notes.trim(),method:draft.method,account:draft.account.trim()})});
      let body:unknown;try{body=await response.json();}catch{throw new Error(`External database returned an invalid response (HTTP ${response.status}).`);}
      if(!response.ok)throw new Error(errorText(body,"Could not save the external payment."));
      setEditor(null);setNotice(draft.id?"Payment details saved to the external payments table.":"Purchase payment added to the external payments table.");setRefreshVersion((v)=>v+1);
    }catch(caught){setError(caught instanceof Error?caught.message:"Could not save the external payment.");}
    finally{setSaving(false);}
  }

  const paymentCount=trips.reduce((sum,t)=>sum+t.payments.length,0), totalSpend=trips.reduce((sum,t)=>sum+t.total,0);
  const activeFilters=[search.trim(),storeFilter!=="All shops",categoryFilter!=="All categories",from,to].filter(Boolean).length;
  function editPayment(p:ExternalShoppingPayment,store:string) { setEditor({id:p.id,date:p.date,traderName:p.traderName||p.payee||store,category:p.category,amount:String(p.amount),notes:p.notes,method:p.method||"UPI",account:p.account||""}); }
  function renderTrip(trip:TripGroup) {
    const open=expanded.includes(trip.id);
    return <Card className="trip-card external-trip-card" key={trip.id}>
      <div className="trip-card-top"><div><div className="trip-store"><StoreIcon size={15}/> {trip.store}</div><div className="trip-date"><CalendarDays size={12}/> {dateText(trip.date)}</div></div><div className="trip-total">{money(trip.total)}</div><Badge>{trip.payments.length} {trip.payments.length===1?"payment":"payments"}</Badge><Button type="button" size="sm" variant="outline" onClick={()=>setExpanded((cur)=>open?cur.filter((id)=>id!==trip.id):[...cur,trip.id])}>{open?"Hide details":"Details"}</Button></div>
      <div className="trip-items">{[...new Set(trip.payments.map((p)=>p.category))].join(" · ")}</div>
      {open&&<div className="external-trip-payments">{trip.payments.map((p)=><div className="external-trip-payment" key={p.id}><div className="external-trip-payment-main"><strong><span className="trip-chip">{p.category}</span>{p.method||"Method not recorded"}{p.account?` · ${p.account}`:""}</strong>{itemChips(p.notes)}</div><strong className="trip-payment-amount">{money(p.amount,p.currency)}</strong><button className="icon-button" type="button" aria-label="Edit payment" onClick={()=>editPayment(p,trip.store)}><Pencil size={14}/></button></div>)}</div>}
    </Card>;
  }

  const itemsOf=(notes:string)=>notes.split(/[\n;,]+/).map((x)=>x.trim()).filter(Boolean);
  const itemChips=(notes:string)=>{const list=itemsOf(notes);return list.length?<span className="trip-items-line">{list.map((item,i)=><span className="trip-item" key={`${item}-${i}`}>{item}</span>)}</span>:<span className="trip-items-line is-empty">No items recorded · use edit to add them</span>;};
  const toggleTrip=(id:string)=>setExpanded((cur)=>cur.includes(id)?cur.filter((x)=>x!==id):[...cur,id]);
  const tableView=<Card className="table-card external-trip-table-card"><table className="data-table external-trip-table"><thead><tr><th>Date</th><th>Shop</th><th className="is-numeric">Payments</th><th>Categories</th><th className="is-numeric">Total</th><th>Details</th></tr></thead>
    {tripGroups.map((group)=><tbody key={group.key}>
      {groupBy!=="none"&&<tr className="trip-group-row"><td colSpan={6}><strong>{group.title}</strong> <Badge>{group.trips.length}</Badge></td></tr>}
      {group.trips.flatMap((trip)=>{const open=expanded.includes(trip.id);return [
        <tr key={trip.id} className={open?"is-open":""}><td data-label="Date">{dateText(trip.date)}</td><td data-label="Shop"><strong>{trip.store}</strong></td><td data-label="Payments" className="is-numeric">{trip.payments.length}</td><td data-label="Categories">{[...new Set(trip.payments.map((p)=>p.category))].map((c)=><span className="trip-chip" key={c}>{c}</span>)}</td><td data-label="Total" className="table-total is-numeric">{money(trip.total)}</td><td data-label="Details"><button className="trip-toggle" type="button" aria-expanded={open} onClick={()=>toggleTrip(trip.id)}>{open?"Hide":"View"} payments <ChevronDown size={13} className={open?"is-open":""}/></button></td></tr>,
        ...(open?[<tr key={`${trip.id}-details`} className="trip-detail-row"><td colSpan={6}><div className="trip-payment-list">{trip.payments.map((p)=><div className="trip-payment" key={p.id}><div className="trip-payment-main"><strong><span className="trip-chip">{p.category}</span>{p.method||"Method not recorded"}{p.account?` · ${p.account}`:""}</strong>{itemChips(p.notes)}</div><strong className="trip-payment-amount">{money(p.amount,p.currency)}</strong><button className="icon-button" type="button" aria-label="Edit payment" onClick={()=>editPayment(p,trip.store)}><Pencil size={13}/></button></div>)}</div></td></tr>]:[])];})}
    </tbody>)}
  </table></Card>;

  return <>
    <div className="page-head"><div className="page-head-with-icon"><span className="page-head-icon" aria-hidden="true"><ShoppingBag size={20}/></span><div className="page-head-text"><p className="eyebrow">External finance database</p><h1 className="page-title">Shopping trips</h1><p className="page-subtitle">Payments grouped into shopping visits by date and trader.</p></div></div><div className="external-trip-actions"><Button type="button" onClick={()=>setEditor({date:today(),traderName:"",category:"Groceries",amount:"",notes:"",method:"UPI",account:""})}><Plus size={15}/> Add purchase</Button><Button type="button" variant="outline" onClick={()=>setRefreshVersion((v)=>v+1)} disabled={loading}><RefreshCw size={14}/> Refresh</Button></div></div>
    <p className="external-trip-source-note"><Database size={12}/> Source: external <strong>payments</strong> table · edits save directly there, nothing is copied locally.</p>
    {error&&<div className="alert alert-error" role="alert">{error}</div>}{notice&&<div className="alert alert-success" role="status">{notice}</div>}
    <div className="stat-grid external-trip-stats"><Card className="stat-card"><div className="stat-top"><span>Shopping trips</span><ShoppingBag size={16}/></div><p className="stat-value">{loading?"—":trips.length}</p><div className="stat-foot">Unique date + shop groups</div></Card><Card className="stat-card"><div className="stat-top"><span>Payments</span><CircleDollarSign size={16}/></div><p className="stat-value">{loading?"—":paymentCount}</p><div className="stat-foot">Paid shopping payments</div></Card><Card className="stat-card"><div className="stat-top"><span>Total spend</span><Wallet size={16}/></div><p className="stat-value">{loading?"—":money(totalSpend)}</p><div className="stat-foot">Current filtered result</div></Card></div>
    <div className="toolbar filter-toolbar shopping-filter-toolbar external-trip-toolbar"><div className="search-wrap"><Search size={15}/><Input aria-label="Search shopping trips" placeholder="Search shop, category, or receipt notes…" value={search} onChange={(e)=>setSearch(e.target.value)}/></div>
      <Field label="Shop"><Select value={storeFilter} onChange={(e)=>setStoreFilter(e.target.value)}><option>All shops</option>{shops.map((s)=><option key={s}>{s}</option>)}</Select></Field>
      <Field label="Category"><Select value={categoryFilter} onChange={(e)=>setCategoryFilter(e.target.value)}><option>All categories</option>{SHOPPING_CATEGORIES.map((c)=><option key={c}>{c}</option>)}</Select></Field>
      <Field label="Group by"><Select value={groupBy} onChange={(e)=>setGroupBy(e.target.value)}><option value="date">Date</option><option value="month">Month</option><option value="shop">Shop</option><option value="none">No grouping</option></Select></Field>
      <Field label="Sort"><Select value={sortBy} onChange={(e)=>setSortBy(e.target.value)}><option value="date-newest">Date newest</option><option value="date-oldest">Date oldest</option><option value="shop">Shop A–Z</option><option value="amount-highest">Amount highest</option></Select></Field>
      <div className="external-trip-date-filters"><Field label="From"><DateInput value={from} onValueChange={setFrom}/></Field><Field label="To"><DateInput value={to} min={from||undefined} onValueChange={setTo}/></Field></div>
      <div className="document-view-switch" role="group" aria-label="Shopping trips display mode"><Button type="button" size="sm" variant={view==="grid"?"primary":"outline"} aria-pressed={view==="grid"} onClick={()=>setView("grid")}><Grid2X2 size={14}/>Grid</Button><Button type="button" size="sm" variant={view==="list"?"primary":"outline"} aria-pressed={view==="list"} onClick={()=>setView("list")}><List size={14}/>List</Button><Button type="button" size="sm" variant={view==="table"?"primary":"outline"} aria-pressed={view==="table"} onClick={()=>setView("table")}><Table2 size={14}/>Table</Button><Button type="button" size="sm" variant="outline" onClick={()=>{try{window.localStorage.setItem(TRIPS_VIEW_KEY,JSON.stringify({search,storeFilter,categoryFilter,from,to,groupBy,sortBy,view}));setViewSaved(true);setNotice("Shopping trips view saved in this browser only. No internal database was used.");}catch{setError("Could not save this view in browser storage.");}}}><Save size={14}/>{viewSaved?"Saved":"Save view"}</Button></div><Badge>{trips.length} trips</Badge></div>
    {activeFilters>0&&<p className="section-description">{activeFilters} active filters · {paymentCount} source payments match.</p>}{!loading&&trips.length>0&&<PaginationControls page={currentPage} pageSize={pageSize} total={trips.length} onPageChange={setPage} onPageSizeChange={(size)=>{setPageSize(size);setPage(0);}} />}
    {loading?<Card><p className="section-description">Loading payments from the external database…</p></Card>:trips.length?view==="table"?tableView:<div className="external-trip-groups">{tripGroups.map((group)=><section key={group.key} className="external-trip-group">{groupBy!=="none"&&<h2 className="section-title">{group.title} <Badge>{group.trips.length}</Badge></h2>}
      <div className={`trip-grid ${view==="grid"?"record-grid-layout":"record-list-layout"}`}>{group.trips.map(renderTrip)}</div>
    </section>)}</div>:<Card><EmptyState icon={<ShoppingBag size={18}/>} title="No shopping trips found" description="No paid payments match the shopping categories and filters. Add a purchase or change the filters."/></Card>}
    {!loading&&trips.length>0&&<PaginationControls page={currentPage} pageSize={pageSize} total={trips.length} onPageChange={setPage} onPageSizeChange={(size)=>{setPageSize(size);setPage(0);}} />}
    <p className="section-description">Showing {paymentCount} of {eligible.length} eligible external payments · {eligible.length} payments across {new Set(eligible.map((p)=>p.date+"|"+(p.traderName||p.payee))).size} inferred visits before filters.</p>
    {editor&&<Modal title={editor.id?"Edit external shopping payment":"Add purchase payment"} onClose={()=>!saving&&setEditor(null)} wide><form className="form-grid" onSubmit={(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();void persistPayment(editor);}}>
      <Field label="Purchase date"><DateInput required value={editor.date} onValueChange={(date)=>setEditor((cur)=>cur?{...cur,date}:cur)}/></Field>
      <Field label="Shop / trader"><Input required maxLength={120} value={editor.traderName} onChange={(e)=>setEditor((cur)=>cur?{...cur,traderName:e.target.value}:cur)}/></Field>
      <Field label="Category"><Select value={editor.category} onChange={(e)=>setEditor((cur)=>cur?{...cur,category:e.target.value}:cur)}>{SHOPPING_CATEGORIES.map((c)=><option key={c}>{c}</option>)}</Select></Field>
      <Field label="Amount (INR)"><Input required type="number" min="0" step="0.01" value={editor.amount} onChange={(e)=>setEditor((cur)=>cur?{...cur,amount:e.target.value}:cur)}/></Field>
      <Field label="Payment method"><Select value={editor.method} onChange={(e)=>setEditor((cur)=>cur?{...cur,method:e.target.value}:cur)}><option>UPI</option><option>Cash</option><option>Debit card</option><option>Credit card</option><option>Net banking</option><option>Bank transfer</option><option>Other</option></Select></Field>
      <Field label="Account / wallet"><Input maxLength={120} value={editor.account} onChange={(e)=>setEditor((cur)=>cur?{...cur,account:e.target.value}:cur)} placeholder="Optional account or wallet"/></Field>
      <Field className="full" label="Items / receipt notes"><textarea className="field textarea" rows={4} maxLength={5000} value={editor.notes} onChange={(e)=>setEditor((cur)=>cur?{...cur,notes:e.target.value}:cur)} placeholder="Enter item names, quantities, receipt details…"/></Field>
      <p className="section-description full">Saves directly to the external payments table. New entries are paid INR bills with the selected payment method and account; existing payment IDs are retained when editing.</p>
      <div className="modal-actions full"><Button type="button" variant="outline" onClick={()=>setEditor(null)} disabled={saving}>Cancel</Button><Button type="submit" disabled={saving}>{saving?"Saving…":"Save external payment"}</Button></div>
    </form></Modal>}
  </>;
}
