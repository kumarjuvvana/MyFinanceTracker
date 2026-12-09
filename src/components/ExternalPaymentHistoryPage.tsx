import { useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, Search, Pencil, X, Save } from "lucide-react";
import { Badge, Button, Card, DateInput, EmptyState, Field, Input, RecordViewToggle, Select, type RecordViewMode, useSavedScreenView } from "./ui";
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

export function ExternalPaymentHistoryPage() {
  const saved = useSavedScreenView("external-payment-history");
  const [records,setRecords] = useState<Payment[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [search,setSearch] = useState(saved.search ?? "");
  const [category,setCategory] = useState(saved.categoryFilter ?? "All categories");
  const [method,setMethod] = useState(saved.methodFilter ?? "All methods");
  const [account,setAccount] = useState(saved.accountFilter ?? "All accounts");
  const [type,setType] = useState(saved.typeFilter ?? "All types");
  const [status,setStatus] = useState(saved.statusFilter ?? "All statuses");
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
      (category==="All categories" || r.category===category) && (method==="All methods" || r.method===method) &&
      (account==="All accounts" || r.account===account) && (type==="All types" || r.type===type) &&
      (status==="All statuses" || r.status===status) && (!from || r.date>=from) && (!to || r.date<=to);
  }).sort((a,b)=>sortBy==="date-oldest" ? a.date.localeCompare(b.date) : sortBy==="amount-highest" ? Number(b.amount)-Number(a.amount) : sortBy==="payee" ? String(a.traderName||a.payee).localeCompare(String(b.traderName||b.payee)) : b.date.localeCompare(a.date)),[records,search,category,method,account,type,status,from,to,sortBy]);
  const total=filtered.reduce((sum,r)=>sum+Number(r.amount||0),0);
  const pageCount=Math.max(1,Math.ceil(filtered.length/pageSize));
  const currentPage=Math.min(page,pageCount-1);
  const pageRecords=filtered.slice(currentPage*pageSize,(currentPage+1)*pageSize);
  const groups = useMemo(()=>{
    if(groupBy==="none") return [];
    const keyOf=(r:Payment)=>groupBy==="month" ? r.date.slice(0,7) : groupBy==="category" ? r.category||"Uncategorised" : groupBy==="account" ? r.account||"Unspecified account" : groupBy==="method" ? r.method||"Unspecified method" : r.date;
    const map=new Map<string,Payment[]>(); pageRecords.forEach(r=>{const k=keyOf(r);map.set(k,[...(map.get(k)||[]),r]);});
    return [...map.entries()].map(([key,items])=>({key,title:groupBy==="date"?labelDate(key):groupBy==="month"?new Date(key+"-01T12:00:00").toLocaleDateString(undefined,{month:"long",year:"numeric"}):key,items}));
  },[pageRecords,groupBy]);
  function startNew(){setEditing(null);setDraft(blankDraft());setEditorOpen(true);setNotice("");}
  function startEdit(r:Payment){setEditorOpen(true);setEditing(r);setDraft({date:value(r,"date"),amount:value(r,"amount"),currency:value(r,"currency")||"INR",category:value(r,"category"),traderName:value(r,"traderName")||value(r,"payee"),method:value(r,"method")||"UPI",type:value(r,"type")||"Bill",status:value(r,"status")||"paid",account:value(r,"account"),quantity:value(r,"quantity")||"1",unit:value(r,"unit"),notes:value(r,"notes")});setNotice("");}
  async function save(){
    if(!draft.date || !draft.amount || !draft.category.trim() || !draft.traderName.trim() || !Number.isFinite(Number(draft.amount)) || Number(draft.amount)<0){setNotice("Enter a valid date, amount, category and payee / trader.");return;}
    setSaving(true);setNotice("");
    try{
      const response=await fetch("/api/finance-source",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:editing?"updatePayment":"createPayment",paymentId:editing?.id,...draft,amount:Number(draft.amount)})});
      const body=await response.json();
      if(!response.ok) throw new Error(typeof body.error==="string"?body.error:"Could not save the external payment.");
      setEditing(null);setEditorOpen(false);setNotice(editing?"External payment updated.":"New external payment created.");await reload();
    }catch(e){setNotice(e instanceof Error?e.message:"Could not save the payment.");}
    finally{setSaving(false);}
  }
  const renderRows=(items:Payment[])=>view==="table"
    ? <Card className="table-card"><table className="data-table mobile-card-table"><thead><tr><th>Date</th><th>Payee / Trader</th><th>Category</th><th>Method / Account</th><th>Type / Status</th><th>Amount</th><th></th></tr></thead><tbody>{items.map(r=><tr key={r.id}><td data-label="Date">{labelDate(r.date)}</td><td data-label="Payee / Trader"><div className="table-primary">{r.traderName||r.payee||"—"}</div>{r.traderName&&r.payee&&r.traderName!==r.payee?<div className="table-secondary">{r.payee}</div>:null}</td><td data-label="Category"><Badge>{r.category||"Uncategorised"}</Badge></td><td data-label="Method / Account">{r.method||"—"}<div className="table-secondary">{r.account||"—"}</div></td><td data-label="Type / Status">{r.type||"—"}<div className="table-secondary">{r.status||"—"}</div></td><td data-label="Amount" className="table-total">{money(Number(r.amount||0),r.currency||"INR")}</td><td data-label="Edit"><button className="icon-button" aria-label="Edit payment" onClick={()=>startEdit(r)}><Pencil size={14}/></button></td></tr>)}</tbody></table></Card>
    : <div className={view==="grid"?"record-grid-layout":"record-list-layout"}>{items.map(r=><Card className="purchase-history-card" key={r.id}><div className="purchase-history-card-head"><div><div className="table-primary">{r.traderName||r.payee||"Payment"}</div><div className="table-secondary">{labelDate(r.date)} · {r.category||"Uncategorised"}</div></div><strong className="table-total">{money(Number(r.amount||0),r.currency||"INR")}</strong></div><div className="purchase-history-card-meta"><Badge>{r.method||"Method not set"}</Badge><span>{r.account||"Account not set"} · {r.type||"—"} · {r.status||"—"}</span></div><div className="table-actions"><button className="icon-button" aria-label="Edit payment" onClick={()=>startEdit(r)}><Pencil size={14}/></button></div></Card>)}</div>;
  const controls=(items:Payment[])=>groupBy==="none"?renderRows(items):<div className="record-date-groups">{groups.map(g=><section className="record-group" key={g.key}><div className="record-group-heading"><strong>{g.title}</strong><Badge>{g.items.length}</Badge></div>{renderRows(g.items)}</section>)}</div>;
  return <><div className="page-heading"><div><div className="page-eyebrow">External source · Lovable finance database</div><h1>Purchase history</h1><p>All payment transactions from the connected external MyFinanceTracker database.</p></div><div className="page-heading-actions"><Button onClick={startNew}><Plus size={15}/> New payment</Button><Button variant="outline" onClick={()=>void reload()} disabled={loading}><RefreshCw size={15}/> Refresh</Button></div></div>
    <div className="history-summary"><span className="section-description">{filtered.length} of {records.length} external payment records</span><strong>Total · {money(total,filtered[0]?.currency||"INR")}</strong></div>
    {notice&&<p role="status" className="section-description">{notice}</p>}
    {editorOpen && <Card className="table-card"><div className="toolbar"><strong>{editing?"Edit external payment":"Create external payment"}</strong><Button size="sm" variant="ghost" onClick={()=>{setEditing(null);setEditorOpen(false);}}><X size={14}/> Close</Button></div><div className="shopping-quick-filters">
      <Field label="Date"><DateInput value={draft.date} onValueChange={v=>setDraft(d=>({...d,date:v}))}/></Field>
      <Field label="Amount"><Input type="number" min="0" step="0.01" value={draft.amount} onChange={e=>setDraft(d=>({...d,amount:e.target.value}))}/></Field>
      <Field label="Currency"><Input value={draft.currency} onChange={e=>setDraft(d=>({...d,currency:e.target.value.toUpperCase()}))}/></Field>
      <Field label="Category"><Input value={draft.category} onChange={e=>setDraft(d=>({...d,category:e.target.value}))}/></Field>
      <Field label="Payee / Trader"><Input value={draft.traderName} onChange={e=>setDraft(d=>({...d,traderName:e.target.value}))}/></Field>
      <Field label="Payment method"><Input value={draft.method} onChange={e=>setDraft(d=>({...d,method:e.target.value}))}/></Field>
      <Field label="Account"><Input value={draft.account} onChange={e=>setDraft(d=>({...d,account:e.target.value}))}/></Field>
      <Field label="Type"><Input value={draft.type} onChange={e=>setDraft(d=>({...d,type:e.target.value}))}/></Field>
      <Field label="Status"><Input value={draft.status} onChange={e=>setDraft(d=>({...d,status:e.target.value}))}/></Field>
      <Field label="Quantity"><Input type="number" min="0" step="any" value={draft.quantity} onChange={e=>setDraft(d=>({...d,quantity:e.target.value}))}/></Field>
      <Field label="Unit"><Input value={draft.unit} onChange={e=>setDraft(d=>({...d,unit:e.target.value}))}/></Field>
      <Field label="Notes"><Input value={draft.notes} onChange={e=>setDraft(d=>({...d,notes:e.target.value}))}/></Field>
    </div><div className="table-actions"><Button onClick={()=>void save()} disabled={saving}><Save size={14}/>{saving?"Saving…":editing?"Save changes":"Create payment"}</Button></div></Card>}
    <div className="toolbar filter-toolbar shopping-filter-toolbar"><div className="search-wrap"><Search size={15}/><Input placeholder="Search payee, category, account, notes…" value={search} onChange={e=>setSearch(e.target.value)}/></div>
      <div className="shopping-quick-filters">
        <Field label="Category"><Select value={category} onChange={e=>setCategory(e.target.value)}><option>All categories</option>{categories.map(x=><option key={x}>{x}</option>)}</Select></Field>
        <Field label="Method"><Select value={method} onChange={e=>setMethod(e.target.value)}><option>All methods</option>{methods.map(x=><option key={x}>{x}</option>)}</Select></Field>
        <Field label="Account"><Select value={account} onChange={e=>setAccount(e.target.value)}><option>All accounts</option>{accounts.map(x=><option key={x}>{x}</option>)}</Select></Field>
        <Field label="Type"><Select value={type} onChange={e=>setType(e.target.value)}><option>All types</option>{types.map(x=><option key={x}>{x}</option>)}</Select></Field>
        <Field label="Status"><Select value={status} onChange={e=>setStatus(e.target.value)}><option>All statuses</option>{statuses.map(x=><option key={x}>{x}</option>)}</Select></Field>
        <Field label="Group by"><Select value={groupBy} onChange={e=>setGroupBy(e.target.value)}><option value="date">Date</option><option value="month">Month</option><option value="category">Category</option><option value="account">Account</option><option value="method">Method</option><option value="none">None</option></Select></Field>
      </div>
      <div className="shopping-quick-filters"><Field label="From"><DateInput value={from} onValueChange={setFrom}/></Field><Field label="To"><DateInput value={to} onValueChange={setTo}/></Field><Field label="Sort"><Select value={sortBy} onChange={e=>setSortBy(e.target.value)}><option value="date-newest">Date newest</option><option value="date-oldest">Date oldest</option><option value="amount-highest">Amount highest</option><option value="payee">Payee A–Z</option></Select></Field></div>
      <RecordViewToggle value={view} onChange={setView} label="External payment history" screen="external-payment-history" settings={{search,categoryFilter:category,methodFilter:method,accountFilter:account,typeFilter:type,statusFilter:status,from,to,sortBy,groupBy}}/><Badge>{filtered.length} records</Badge>
    </div>
    {loading?<Card><p>Loading external payment records…</p></Card>:error?<Card><EmptyState icon={<Search size={18}/>} title="External payments unavailable" description={error}/><Button onClick={()=>void reload()}>Retry</Button></Card>:filtered.length?<><PaginationControls page={currentPage} pageSize={pageSize} total={filtered.length} onPageChange={setPage} onPageSizeChange={(size)=>{setPageSize(size);setPage(0);}} />{controls(pageRecords)}<PaginationControls page={currentPage} pageSize={pageSize} total={filtered.length} onPageChange={setPage} onPageSizeChange={(size)=>{setPageSize(size);setPage(0);}} /></>:<Card><EmptyState icon={<Search size={18}/>} title="No payments match" description="Adjust the filters or create a new payment."/></Card>}
  </>;
}
