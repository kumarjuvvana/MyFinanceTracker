import { useEffect, useMemo, useState } from "react";
import { CircleDollarSign, Clock3, Database, Pencil, Plus, RefreshCw, Save, Search, Wallet } from "lucide-react";
import { Badge, Button, Card, DateInput, EmptyState, Field, FilterDrawer, Input, Modal, RecordViewToggle, Select, type RecordViewMode, useSavedScreenView } from "./ui";
import { MultiSelect, parseMultiFilter } from "./MultiSelect";
import { loadFinanceSourceDataset, type FinanceSourceRecord } from "../lib/externalFinanceSource";
import { PaginationControls } from "./PaginationControls";

type Payment = FinanceSourceRecord & {
  id: string; date: string; amount: string; currency?: string; category?: string;
  payee?: string; traderName?: string; method?: string; type?: string; status?: string;
  account?: string; quantity?: string; unit?: string; notes?: string;
};
type Draft = { date: string; amount: string; currency: string; category: string; traderName: string; method: string; type: string; status: string; account: string; quantity: string; unit: string; notes: string };
const blankDraft = (): Draft => ({ date: new Date().toISOString().slice(0,10), amount: "", currency: "INR", category: "", traderName: "", method: "UPI", type: "Bill", status: "paid", account: "", quantity: "1", unit: "", notes: "" });
const value = (record: Payment, key: keyof Payment) => String(record[key] ?? "");
const labelDate = (date: string) => date ? new Date(date + "T12:00:00").toLocaleDateString(undefined,{day:"2-digit",month:"short",year:"numeric"}) : "—";
const money = (amount: number, currency: string) => { try { return new Intl.NumberFormat("en-IN",{style:"currency",currency:currency || "INR",maximumFractionDigits:2}).format(amount); } catch { return amount.toLocaleString("en-IN"); } };

const statusTone = (status?: string) => (status ?? "").toLowerCase() === "paid" ? "green" : status ? "amber" : "neutral";

export function ExternalPaymentHistoryPage() {
  const saved = useSavedScreenView("external-payment-history");
  const [records,setRecords] = useState<Payment[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [search,setSearch] = useState(saved.search ?? "");
  const [category,setCategory] = useState<string[]>(() => parseMultiFilter(saved.categoryFilter, "All categories"));
  const [method,setMethod] = useState<string[]>(() => parseMultiFilter(saved.methodFilter, "All methods"));
  const [account,setAccount] = useState<string[]>(() => parseMultiFilter(saved.accountFilter, "All accounts"));
  const [type,setType] = useState<string[]>(() => parseMultiFilter(saved.typeFilter, "All types"));
  const [status,setStatus] = useState<string[]>(() => parseMultiFilter(saved.statusFilter, "All statuses"));
  const [from,setFrom] = useState(saved.from ?? "");
  const [to,setTo] = useState(saved.to ?? "");
  const [sortBy,setSortBy] = useState(saved.sortBy ?? "date-newest");
  const [groupBy,setGroupBy] = useState(saved.groupBy ?? "date");
  const [view,setView] = useState<RecordViewMode>((saved.view === "grid" || saved.view === "list" || saved.view === "table") ? saved.view : "table");
  const [page,setPage] = useState(0);
  const [pageSize,setPageSize] = useState(25);
  useEffect(() => { setPage(0); }, [search,category,method,account,type,status,from,to,sortBy,groupBy]);
  const [editing,setEditing] = useState<Payment | null>(null);
  const [editorOpen,setEditorOpen] = useState(false);
  const [draft,setDraft] = useState<Draft>(blankDraft());
  const [saving,setSaving] = useState(false);
  const [notice,setNotice] = useState("");
  const [formError,setFormError] = useState("");
  const categories = useMemo(()=>[...new Set(records.map(r=>value(r,"category" as keyof Payment)).filter(Boolean))].sort(),[records]);
  const methods = useMemo(()=>[...new Set(records.map(r=>value(r,"method" as keyof Payment)).filter(Boolean))].sort(),[records]);
  const accounts = useMemo(()=>[...new Set(records.map(r=>value(r,"account" as keyof Payment)).filter(Boolean))].sort(),[records]);
  const types = useMemo(()=>[...new Set(records.map(r=>value(r,"type" as keyof Payment)).filter(Boolean))].sort(),[records]);
  const statuses = useMemo(()=>[...new Set(records.map(r=>value(r,"status" as keyof Payment)).filter(Boolean))].sort(),[records]);
  async function reload() {
    setLoading(true); setError("");
    const controller = new AbortController();
    try { const rows = await loadFinanceSourceDataset("payments","","",controller.signal); setRecords(rows as Payment[]); }
    catch(e) { setError(e instanceof Error ? e.message : "Could not load external payments."); }
    finally { setLoading(false); }
  }
  useEffect(()=>{ void reload(); },[]);
  const filtered = useMemo(()=>records.filter(r=>{
    const haystack=[r.payee,r.traderName,r.category,r.method,r.account,r.type,r.status,r.notes].join(" ").toLocaleLowerCase();
    return (!search || haystack.includes(search.toLocaleLowerCase())) &&
      (category.length===0 || category.includes(String(r.category??""))) && (method.length===0 || method.includes(String(r.method??""))) &&
      (account.length===0 || account.includes(String(r.account??""))) && (type.length===0 || type.includes(String(r.type??""))) &&
      (status.length===0 || status.includes(String(r.status??""))) && (!from || r.date>=from) && (!to || r.date<=to);
  }).sort((a,b)=>sortBy==="date-oldest" ? a.date.localeCompare(b.date) : sortBy==="amount-highest" ? Number(b.amount)-Number(a.amount) : sortBy==="payee" ? String(a.traderName||a.payee).localeCompare(String(b.traderName||b.payee)) : b.date.localeCompare(a.date)),[records,search,category,method,account,type,status,from,to,sortBy]);
  const total=filtered.reduce((sum,r)=>sum+Number(r.amount||0),0);
  const currency=filtered[0]?.currency||"INR";
  const categoryCount=new Set(filtered.map(r=>r.category||"Uncategorised")).size;
  const drawerActiveCount=[account.length>0,type.length>0,status.length>0,Boolean(from),Boolean(to),sortBy!=="date-newest"].filter(Boolean).length;
  const pageCount=Math.max(1,Math.ceil(filtered.length/pageSize));
  const currentPage=Math.min(page,pageCount-1);
  const pageRecords=filtered.slice(currentPage*pageSize,(currentPage+1)*pageSize);
  const groups = useMemo(()=>{
    if(groupBy==="none") return [];
    const keyOf=(r:Payment)=>groupBy==="month" ? r.date.slice(0,7) : groupBy==="category" ? r.category||"Uncategorised" : groupBy==="account" ? r.account||"Unspecified account" : groupBy==="method" ? r.method||"Unspecified method" : r.date;
    const map=new Map<string,Payment[]>(); pageRecords.forEach(r=>{const k=keyOf(r);map.set(k,[...(map.get(k)||[]),r]);});
    return [...map.entries()].map(([key,items])=>({key,title:groupBy==="date"?labelDate(key):groupBy==="month"?new Date(key+"-01T12:00:00").toLocaleDateString(undefined,{month:"long",year:"numeric"}):key,items}));
  },[pageRecords,groupBy]);
  function startNew(){setEditing(null);setDraft(blankDraft());setEditorOpen(true);setNotice("");setFormError("");}
  function startEdit(r:Payment){setEditorOpen(true);setEditing(r);setDraft({date:value(r,"date"),amount:value(r,"amount"),currency:value(r,"currency")||"INR",category:value(r,"category"),traderName:value(r,"traderName")||value(r,"payee"),method:value(r,"method")||"UPI",type:value(r,"type")||"Bill",status:value(r,"status")||"paid",account:value(r,"account"),quantity:value(r,"quantity")||"1",unit:value(r,"unit"),notes:value(r,"notes")});setNotice("");setFormError("");}
  function closeEditor(){if(saving)return;setEditing(null);setEditorOpen(false);setFormError("");}
  async function save(){
    if(!draft.date || !draft.amount || !draft.category.trim() || !draft.traderName.trim() || !Number.isFinite(Number(draft.amount)) || Number(draft.amount)<0){setFormError("Enter a valid date, amount, category and payee / trader.");return;}
    setSaving(true);setFormError("");
    try{
      const response=await fetch("/api/finance-source",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:editing?"updatePayment":"createPayment",paymentId:editing?.id,...draft,amount:Number(draft.amount)})});
      const body=await response.json();
      if(!response.ok) throw new Error(typeof body.error==="string"?body.error:"Could not save the external payment.");
      const wasEditing=Boolean(editing);
      setEditing(null);setEditorOpen(false);setNotice(wasEditing?"External payment updated.":"New external payment created.");await reload();
    }catch(e){setFormError(e instanceof Error?e.message:"Could not save the payment.");}
    finally{setSaving(false);}
  }
  const editButton=(r:Payment)=><button className="icon-button" aria-label={`Edit payment to ${r.traderName||r.payee||"payee"}`} title="Edit payment" onClick={()=>startEdit(r)}><Pencil size={14}/></button>;
  const renderRows=(items:Payment[])=>view==="table"
    ? <Card className="table-card"><table className="data-table mobile-card-table"><thead><tr><th>Date</th><th>Payee / Trader</th><th>Category</th><th>Method / Account</th><th>Type / Status</th><th>Amount</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{items.map(r=><tr key={r.id}><td data-label="Date">{labelDate(r.date)}</td><td data-label="Payee / Trader"><div className="table-primary">{r.traderName||r.payee||"—"}</div>{r.traderName&&r.payee&&r.traderName!==r.payee?<div className="table-secondary">{r.payee}</div>:null}</td><td data-label="Category"><Badge>{r.category||"Uncategorised"}</Badge></td><td data-label="Method / Account">{r.method||"—"}<div className="table-secondary">{r.account||"—"}</div></td><td data-label="Type / Status">{r.type||"—"}<div><Badge tone={statusTone(r.status)}>{r.status||"—"}</Badge></div></td><td data-label="Amount" className="table-total">{money(Number(r.amount||0),r.currency||"INR")}</td><td data-label="Actions"><div className="table-actions">{editButton(r)}</div></td></tr>)}</tbody></table></Card>
    : <div className={view==="grid"?"record-grid-layout":"record-list-layout"}>{items.map(r=><Card className="purchase-history-card" key={r.id}><div className="purchase-history-card-head"><div><div className="table-primary">{r.traderName||r.payee||"Payment"}</div><div className="table-secondary">{labelDate(r.date)} · {r.category||"Uncategorised"}</div></div><strong className="table-total">{money(Number(r.amount||0),r.currency||"INR")}</strong></div><div className="purchase-history-card-meta"><Badge>{r.method||"Method not set"}</Badge><Badge tone={statusTone(r.status)}>{r.status||"—"}</Badge><span>{r.account||"Account not set"} · {r.type||"—"}</span></div><div className="table-actions">{editButton(r)}</div></Card>)}</div>;
  const controls=(items:Payment[])=>groupBy==="none"?renderRows(items):<div className="record-date-groups">{groups.map(g=><section className="record-group" key={g.key}><div className="record-group-heading"><strong>{g.title}</strong><Badge>{g.items.length}</Badge></div>{renderRows(g.items)}</section>)}</div>;
  const pagination=<PaginationControls page={currentPage} pageSize={pageSize} total={filtered.length} onPageChange={setPage} onPageSizeChange={(size)=>{setPageSize(size);setPage(0);}} />;
  const suggestions=(id:string,options:string[])=><datalist id={id}>{options.map(option=><option key={option} value={option}/>)}</datalist>;
  return <>
    <div className="page-head"><div className="page-head-with-icon"><span className="page-head-icon" aria-hidden="true"><Clock3 size={20}/></span><div className="page-head-text"><p className="eyebrow">External finance database</p><h1 className="page-title">Purchase history</h1><p className="page-subtitle">All payment transactions from the connected external MyFinanceTracker database.</p></div></div><div className="external-trip-actions"><Button type="button" onClick={startNew}><Plus size={15}/> New payment</Button><Button type="button" variant="outline" onClick={()=>void reload()} disabled={loading}><RefreshCw size={14}/> Refresh</Button></div></div>
    <p className="external-trip-source-note"><Database size={12}/> Source: external <strong>payments</strong> table · new payments and edits save directly there, nothing is copied locally.</p>
    {notice&&<div className="alert alert-success" role="status">{notice}</div>}
    <div className="stat-grid external-trip-stats"><Card className="stat-card"><div className="stat-top"><span>Payments</span><Clock3 size={16}/></div><p className="stat-value">{loading?"—":filtered.length}</p><div className="stat-foot">of {records.length} external records</div></Card><Card className="stat-card"><div className="stat-top"><span>Total spend</span><Wallet size={16}/></div><p className="stat-value">{loading?"—":money(total,currency)}</p><div className="stat-foot">Current filtered result</div></Card><Card className="stat-card"><div className="stat-top"><span>Average payment</span><CircleDollarSign size={16}/></div><p className="stat-value">{loading?"—":money(filtered.length?total/filtered.length:0,currency)}</p><div className="stat-foot">Across {categoryCount} {categoryCount===1?"category":"categories"}</div></Card></div>
    <div className="toolbar filter-toolbar shopping-filter-toolbar"><div className="search-wrap"><Search size={15}/><Input aria-label="Search purchase history" placeholder="Search payee, category, account, notes…" value={search} onChange={e=>setSearch(e.target.value)}/></div>
      <div className="shopping-quick-filters">
        <Field label="Category"><MultiSelect ariaLabel="Filter by category" allLabel="All categories" options={categories} value={category} onChange={setCategory}/></Field>
        <Field label="Method"><MultiSelect ariaLabel="Filter by payment method" allLabel="All methods" options={methods} value={method} onChange={setMethod}/></Field>
        <Field label="Group by"><Select aria-label="Group payments" value={groupBy} onChange={e=>setGroupBy(e.target.value)}><option value="date">Date</option><option value="month">Month</option><option value="category">Category</option><option value="account">Account</option><option value="method">Method</option><option value="none">No grouping</option></Select></Field>
      </div>
      <FilterDrawer label="Apply filters" activeCount={drawerActiveCount}>
        <Field label="Account"><MultiSelect ariaLabel="Filter by account" allLabel="All accounts" options={accounts} value={account} onChange={setAccount}/></Field>
        <Field label="Type"><MultiSelect ariaLabel="Filter by type" allLabel="All types" options={types} value={type} onChange={setType}/></Field>
        <Field label="Status"><MultiSelect ariaLabel="Filter by status" allLabel="All statuses" options={statuses} value={status} onChange={setStatus}/></Field>
        <Field label="From"><DateInput aria-label="Filter payments from date" value={from} onValueChange={setFrom} max={to||undefined}/></Field>
        <Field label="To"><DateInput aria-label="Filter payments to date" value={to} onValueChange={setTo} min={from||undefined}/></Field>
        <Field label="Sort by"><Select aria-label="Sort payments" value={sortBy} onChange={e=>setSortBy(e.target.value)}><option value="date-newest">Date newest</option><option value="date-oldest">Date oldest</option><option value="amount-highest">Amount highest</option><option value="payee">Payee A–Z</option></Select></Field>
        {drawerActiveCount>0&&<Button type="button" size="sm" variant="outline" onClick={()=>{setAccount([]);setType([]);setStatus([]);setFrom("");setTo("");setSortBy("date-newest");}}>Clear these filters</Button>}
      </FilterDrawer>
      <RecordViewToggle value={view} onChange={setView} label="External payment history" screen="external-payment-history" settings={{search,categoryFilter:category.length?category.join("||"):"All categories",methodFilter:method.length?method.join("||"):"All methods",accountFilter:account.length?account.join("||"):"All accounts",typeFilter:type.length?type.join("||"):"All types",statusFilter:status.length?status.join("||"):"All statuses",from,to,sortBy,groupBy}}/><Badge>{filtered.length} {filtered.length===1?"record":"records"}</Badge>
    </div>
    {loading?<Card><p className="section-description">Loading payments from the external database…</p></Card>:error?<Card><EmptyState icon={<Search size={18}/>} title="External payments unavailable" description={error}/><Button onClick={()=>void reload()}>Retry</Button></Card>:filtered.length?<>{pagination}{controls(pageRecords)}{pagination}</>:<Card><EmptyState icon={<Search size={18}/>} title="No payments match" description="Adjust the filters or create a new payment."/></Card>}
    {editorOpen&&<Modal title={editing?"Edit external payment":"New external payment"} onClose={closeEditor} wide>
      <form onSubmit={(event)=>{event.preventDefault();void save();}}>
        <div className="form-grid">
          <Field label="Date"><DateInput required value={draft.date} onValueChange={v=>setDraft(d=>({...d,date:v}))}/></Field>
          <Field label="Amount"><Input type="number" min="0" step="0.01" required value={draft.amount} onChange={e=>setDraft(d=>({...d,amount:e.target.value}))}/></Field>
          <Field label="Currency"><Input maxLength={3} value={draft.currency} onChange={e=>setDraft(d=>({...d,currency:e.target.value.toUpperCase()}))}/></Field>
          <Field label="Payee / Trader"><Input required value={draft.traderName} onChange={e=>setDraft(d=>({...d,traderName:e.target.value}))}/></Field>
          <Field label="Category"><Input required list="purchase-history-categories" value={draft.category} onChange={e=>setDraft(d=>({...d,category:e.target.value}))}/>{suggestions("purchase-history-categories",categories)}</Field>
          <Field label="Payment method"><Input list="purchase-history-methods" value={draft.method} onChange={e=>setDraft(d=>({...d,method:e.target.value}))}/>{suggestions("purchase-history-methods",methods)}</Field>
          <Field label="Account"><Input list="purchase-history-accounts" value={draft.account} onChange={e=>setDraft(d=>({...d,account:e.target.value}))}/>{suggestions("purchase-history-accounts",accounts)}</Field>
          <Field label="Type"><Input list="purchase-history-types" value={draft.type} onChange={e=>setDraft(d=>({...d,type:e.target.value}))}/>{suggestions("purchase-history-types",types)}</Field>
          <Field label="Status"><Input list="purchase-history-statuses" value={draft.status} onChange={e=>setDraft(d=>({...d,status:e.target.value}))}/>{suggestions("purchase-history-statuses",statuses)}</Field>
          <Field label="Quantity"><Input type="number" min="0" step="any" value={draft.quantity} onChange={e=>setDraft(d=>({...d,quantity:e.target.value}))}/></Field>
          <Field label="Unit"><Input value={draft.unit} onChange={e=>setDraft(d=>({...d,unit:e.target.value}))}/></Field>
          <Field className="full" label="Notes"><textarea className="field textarea" rows={2} value={draft.notes} onChange={e=>setDraft(d=>({...d,notes:e.target.value}))}/></Field>
        </div>
        {formError&&<div className="alert alert-error" style={{marginTop:13}} role="alert">{formError}</div>}
        <div className="modal-actions"><Button type="button" variant="outline" onClick={closeEditor} disabled={saving}>Cancel</Button><Button type="submit" disabled={saving}><Save size={14}/>{saving?"Saving…":editing?"Save changes":"Create payment"}</Button></div>
      </form>
    </Modal>}
  </>;
}
