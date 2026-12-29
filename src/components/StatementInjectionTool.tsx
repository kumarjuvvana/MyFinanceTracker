import { useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle, Check, CheckCircle2, ChevronDown, CircleHelp, FileKey2, FileText,
  FolderOpen, KeyRound, Landmark, LockKeyhole, Mail, Plus, Search, Settings2,
  ShieldCheck, Upload, X,
} from "lucide-react";
import { Badge, Button, Card, Field, Input, Modal, Select } from "./ui";
import type { BankAccount } from "../types";
import "./StatementInjectionTool.css";

type ScreenTab = "ingestion" | "accounts" | "keys" | "database" | "email";
type ConflictChoice = "overwrite" | "skip" | "duplicate";
type StatementFile = {
  id: string;
  name: string;
  account: string;
  period: string;
  received: string;
  size: string;
  status: "Ready" | "Conflict";
  selected: boolean;
};

const DEMO_SIZES = ["284 KB", "412 KB", "271 KB"];

const DEMO_CONFLICTS = [
  { date: "May 14, 2025", description: "NEFT transfer · ACME SERVICES", field: "Amount", existing: "₹24,500.00", incoming: "₹25,400.00" },
  { date: "May 21, 2025", description: "UPI · RAVI KUMAR", field: "Description", existing: "UPI/483012/RAVI K", incoming: "UPI/483012/RAVI KUMAR" },
];

function monthRange() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const toDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return { start: toDate(start), end: toDate(end) };
}

function newAccountId() {
  return globalThis.crypto?.randomUUID?.() ?? `bank-${Date.now()}`;
}

export function StatementInjectionTool({ accounts, onSaveAccount }: {
  accounts: BankAccount[];
  onSaveAccount: (account: BankAccount) => Promise<void>;
}) {
  const [tab, setTab] = useState<ScreenTab>("ingestion");
  const initialRange = useMemo(monthRange, []);
  const [from, setFrom] = useState(initialRange.start);
  const [to, setTo] = useState(initialRange.end);
  const [selectedAccounts, setSelectedAccounts] = useState<string[]>([]);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [editingEmail, setEditingEmail] = useState(false);
  const [emailDraft, setEmailDraft] = useState("");
  const [keyDraft, setKeyDraft] = useState("");
  const [keyConfigured, setKeyConfigured] = useState(false);
  const [databaseTarget, setDatabaseTarget] = useState("primary");
  const [fetching, setFetching] = useState(false);
  const [files, setFiles] = useState<StatementFile[]>([]);
  const [showFiles, setShowFiles] = useState(false);
  const [query, setQuery] = useState("");
  const [conflictsOpen, setConflictsOpen] = useState(false);
  const [choices, setChoices] = useState<ConflictChoice[]>(["overwrite", "skip"]);
  const [addAccountOpen, setAddAccountOpen] = useState(false);
  const [savingAccount, setSavingAccount] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountKind, setAccountKind] = useState("Savings");
  const [runMessage, setRunMessage] = useState("");
  const [runError, setRunError] = useState("");

  const selectedFileCount = files.filter((file) => file.selected).length;
  const visibleFiles = files.filter((file) =>
    `${file.name} ${file.account} ${file.period}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const selectedAccountLabels = accounts.filter((account) => selectedAccounts.includes(account.id))
    .map((account) => `${account.bankName} · ${account.accountType || "Account"}`);

  function toggleAccount(id: string) {
    setSelectedAccounts((current) => current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]);
  }

  async function saveNewAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const bankName = accountName.trim();
    if (!bankName) {
      setAccountError("Enter a bank or institution name.");
      return;
    }
    setSavingAccount(true);
    setAccountError("");
    const id = newAccountId();
    try {
      await onSaveAccount({
        id, bankName, accountHolder: "", accountType: accountKind, accountNumber: "",
        routingCode: "", branch: "", website: "", customerService: "", notes: "",
      });
      setSelectedAccounts((current) => [...current, id]);
      setAccountName("");
      setAddAccountOpen(false);
    } catch (caught) {
      setAccountError(caught instanceof Error ? caught.message : "The account could not be saved.");
    } finally {
      setSavingAccount(false);
    }
  }

  function fetchStatements() {
    if (!selectedAccounts.length) {
      setRunError("Select at least one account to find matching statements.");
      return;
    }
    if (!from || !to || from > to) {
      setRunError("Choose a valid date range.");
      return;
    }
    setRunError("");
    setRunMessage("");
    setFetching(true);
    window.setTimeout(() => {
      const start = new Date(`${from}T12:00:00`);
      const end = new Date(`${to}T12:00:00`);
      const month = start.toLocaleDateString(undefined, { month: "long", year: "numeric" }).replace(" ", "_");
      const period = `${start.toLocaleDateString(undefined, { month: "short", day: "numeric" })}–${end.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
      const received = new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
      setFiles(selectedAccountLabels.map((account, index) => ({
        id: `statement-${index + 1}`,
        name: `${account.split(" · ")[0].replace(/\s+/g, "_")}_Statement_${month}.pdf`,
        account,
        period,
        received,
        size: DEMO_SIZES[index % DEMO_SIZES.length],
        status: index === 0 ? "Conflict" : "Ready",
        selected: index < 2,
      })));
      setFetching(false);
      setShowFiles(true);
    }, 450);
  }

  function startConflictReview() {
    if (!selectedFileCount) return;
    setChoices(["overwrite", "skip"]);
    setConflictsOpen(true);
  }

  function applyConflictChoices() {
    const tally = choices.reduce((result, choice) => ({ ...result, [choice]: result[choice] + 1 }), {
      overwrite: 0, skip: 0, duplicate: 0,
    });
    const selected = files.filter((file) => file.selected).length;
    setConflictsOpen(false);
    setShowFiles(false);
    setRunMessage(`Preview complete · ${selected} statement${selected === 1 ? "" : "s"} reviewed · ${tally.overwrite} overwrite, ${tally.skip} skipped, ${tally.duplicate} duplicate${tally.duplicate === 1 ? "" : "s"}. No database records were changed.`);
  }

  function saveEmail() {
    const value = emailDraft.trim();
    if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setRunError("Enter a valid Gmail address.");
      return;
    }
    setEmail(value);
    setEditingEmail(false);
    setRunError("");
  }

  const tabs: { id: ScreenTab; label: string; icon: typeof Upload }[] = [
    { id: "ingestion", label: "Statement Injection", icon: Upload },
    { id: "accounts", label: "Account Management", icon: Landmark },
    { id: "keys", label: "Key Management", icon: KeyRound },
    { id: "database", label: "Database Management", icon: Settings2 },
    { id: "email", label: "Email Management", icon: Mail },
  ];

  return <div className="statement-tool">
    <header className="statement-hero">
      <div className="statement-hero-copy">
        <div className="statement-eyebrow"><span className="statement-eyebrow-dot" />FINANCE OPERATIONS</div>
        <h1>Statement Injection Tool</h1>
        <p>Bring bank statements into your ledger with a review at every step.</p>
      </div>
      <div className="statement-secure-note"><ShieldCheck size={17} /><span><strong>Private by design</strong><small>Credentials stay in this browser session</small></span></div>
    </header>

    <nav className="statement-tabs" aria-label="Statement tool sections">
      {tabs.map(({ id, label, icon: Icon }) => <button key={id} type="button" className={tab === id ? "is-active" : ""}
        aria-current={tab === id ? "page" : undefined} onClick={() => { setTab(id); setRunError(""); }}>
        <Icon size={15} /><span>{label}</span>
      </button>)}
    </nav>

    {runMessage && <div className="statement-notice" role="status"><CheckCircle2 size={16} />{runMessage}<button type="button" aria-label="Dismiss message" onClick={() => setRunMessage("")}><X size={15} /></button></div>}
    {runError && <div className="statement-error" role="alert"><AlertTriangle size={15} />{runError}</div>}

    {tab === "ingestion" && <div className="statement-workspace">
      <Card className="statement-setup-card">
        <div className="statement-card-heading"><div><span className="statement-step">01</span><div><h2>Choose what to fetch</h2><p>Set the accounts and period to look for.</p></div></div><Badge tone="green">READY TO SCAN</Badge></div>
        <div className="statement-form-grid">
          <div className="statement-account-picker">
            <span className="field-label">Bank accounts</span>
            <button type="button" className={`field statement-account-trigger${accountMenuOpen ? " open" : ""}`} aria-expanded={accountMenuOpen}
              onClick={() => setAccountMenuOpen((open) => !open)}>
              <span>{selectedAccounts.length ? `${selectedAccounts.length} account${selectedAccounts.length === 1 ? "" : "s"} selected` : "Select accounts"}</span><ChevronDown size={15} />
            </button>
            {accountMenuOpen && <div className="statement-account-menu" role="group" aria-label="Select bank accounts">
              {accounts.map((account) => <label key={account.id} className="statement-account-option">
                <input type="checkbox" checked={selectedAccounts.includes(account.id)} onChange={() => toggleAccount(account.id)} />
                <span className="statement-account-mark"><Landmark size={15} /></span>
                <span><strong>{account.bankName}</strong><small>{account.accountType || "Bank account"}{account.accountNumber ? ` · ••${account.accountNumber.slice(-4)}` : ""}</small></span>
              </label>)}
              {!accounts.length && <p className="statement-no-accounts">No accounts yet. Add one to get started.</p>}
              <button type="button" className="statement-add-account" onClick={() => { setAccountMenuOpen(false); setAddAccountOpen(true); }}><Plus size={14} /> Add new account</button>
            </div>}
            <span className="statement-field-hint">{selectedAccounts.length ? selectedAccountLabels.join(", ") : "Choose one or more accounts"}</span>
          </div>
          <Field label="From"><Input type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} /></Field>
          <Field label="To"><Input type="date" value={to} min={from} onChange={(event) => setTo(event.target.value)} /></Field>
        </div>
        <div className="statement-email-summary">
          <div className="statement-email-icon"><Mail size={17} /></div>
          <div className="statement-email-copy"><span>LINKED GMAIL ACCOUNT</span><strong>{email || "No Gmail account linked"}</strong></div>
          <button type="button" className="statement-edit-link" onClick={() => { setEmailDraft(email); setTab("email"); setEditingEmail(true); }}>Edit email</button>
        </div>
        <div className="statement-fetch-row">
          <div><strong>Ready to find statements?</strong><small>PDF attachments in your selected date range.</small></div>
          <Button type="button" disabled={fetching || !email} onClick={fetchStatements}><Upload size={15} />{fetching ? "Searching Gmail..." : "Fetch Statements"}</Button>
        </div>
        {!email && <p className="statement-fetch-hint"><CircleHelp size={13} />Link a Gmail address in Email Management before searching.</p>}
      </Card>
      <aside className="statement-side-column">
        <Card className="statement-flow-card"><div className="statement-side-title"><span><Check size={14} /></span><h3>Safe import flow</h3></div>
          <ol className="statement-flow-list"><li className="complete"><i>1</i><span><strong>Set criteria</strong><small>Choose accounts and dates</small></span></li><li><i>2</i><span><strong>Review statements</strong><small>Filter and select PDF files</small></span></li><li><i>3</i><span><strong>Resolve conflicts</strong><small>Compare before any write</small></span></li><li><i>4</i><span><strong>Confirm import</strong><small>Apply your choices</small></span></li></ol>
        </Card>
        <Card className="statement-tip-card"><LockKeyhole size={16} /><div><strong>Encrypted PDFs?</strong><p>Configure a statement key in Key Management. The key is kept only for this session.</p><button type="button" onClick={() => setTab("keys")}>Set up a key <span>→</span></button></div></Card>
      </aside>
    </div>}

    {tab === "accounts" && <div className="statement-config-layout">
      <Card className="statement-config-card"><div className="statement-card-heading"><div><span className="statement-step">A</span><div><h2>Account Management</h2><p>Choose which bank accounts can receive statements.</p></div></div><Button type="button" size="sm" onClick={() => setAddAccountOpen(true)}><Plus size={14} />Add account</Button></div>
        {accounts.length ? <div className="statement-config-list">{accounts.map((account) => <label key={account.id} className="statement-config-account">
          <input type="checkbox" checked={selectedAccounts.includes(account.id)} onChange={() => toggleAccount(account.id)} />
          <span className="statement-account-mark"><Landmark size={15} /></span><span className="statement-config-account-copy"><strong>{account.bankName}</strong><small>{account.accountType || "Bank account"}{account.accountNumber ? ` · ••${account.accountNumber.slice(-4)}` : ""}</small></span>
          <Badge tone={selectedAccounts.includes(account.id) ? "green" : "neutral"}>{selectedAccounts.includes(account.id) ? "Included" : "Available"}</Badge>
        </label>)}</div> : <div className="statement-empty"><Landmark size={21} /><strong>No bank accounts added</strong><span>Add an account to include it in statement searches.</span></div>}
      </Card>
      <Card className="statement-config-note"><ShieldCheck size={17} /><div><strong>Account details are protected</strong><p>Account numbers are masked here. Add bank accounts from this screen or manage full details in Bank accounts.</p></div></Card>
    </div>}

    {tab === "keys" && <div className="statement-config-layout">
      <Card className="statement-config-card statement-key-card"><div className="statement-card-heading"><div><span className="statement-step"><KeyRound size={15} /></span><div><h2>PDF key management</h2><p>Provide a password to open encrypted bank statements.</p></div></div><Badge tone={keyConfigured ? "green" : "neutral"}>{keyConfigured ? "SESSION KEY SET" : "NOT CONFIGURED"}</Badge></div>
        <div className="statement-key-note"><LockKeyhole size={16} /><span>Statement keys are held in memory for this session only. They are never saved to your database or sent to the app server.</span></div>
        <Field label="PDF open password"><Input type="password" autoComplete="new-password" value={keyDraft} onChange={(event) => setKeyDraft(event.target.value)} placeholder="Enter the statement password" /></Field>
        <div className="statement-key-actions"><Button type="button" onClick={() => { setKeyConfigured(Boolean(keyDraft)); setRunMessage(keyDraft ? "PDF key is available for this session." : "PDF key cleared."); }}>Save for this session</Button><Button type="button" variant="outline" onClick={() => { setKeyDraft(""); setKeyConfigured(false); }}>Clear key</Button></div>
      </Card>
      <Card className="statement-config-note"><FileKey2 size={18} /><div><strong>Encrypted statement support</strong><p>For your security, the password is not remembered after you leave or reload this screen.</p></div></Card>
    </div>}

    {tab === "database" && <div className="statement-config-layout">
      <Card className="statement-config-card"><div className="statement-card-heading"><div><span className="statement-step"><Settings2 size={15} /></span><div><h2>Database Management</h2><p>Select where imported records should be reviewed and written.</p></div></div><Badge tone="green">CONNECTED</Badge></div>
        <Field label="Import destination"><Select value={databaseTarget} onChange={(event) => setDatabaseTarget(event.target.value)}><option value="primary">Everyday Tracker · Bank transactions</option><option value="review">Review queue · Do not write automatically</option></Select></Field>
        <div className="statement-db-summary"><span><DatabaseIcon /></span><div><strong>{databaseTarget === "primary" ? "Primary finance database" : "Review queue"}</strong><small>{databaseTarget === "primary" ? "Bank transaction records · connected" : "Records will remain pending review"}</small></div><CheckCircle2 size={16} /></div>
        <div className="statement-key-note"><AlertTriangle size={15} /><span>Existing records are compared before any database write. Every conflict requires an explicit overwrite, skip, or duplicate choice.</span></div>
      </Card>
    </div>}

    {tab === "email" && <div className="statement-config-layout">
      <Card className="statement-config-card"><div className="statement-card-heading"><div><span className="statement-step"><Mail size={15} /></span><div><h2>Email Management</h2><p>Link the Gmail inbox that receives your bank statements.</p></div></div><Badge tone={email ? "green" : "amber"}>{email ? "ADDRESS SAVED" : "NOT LINKED"}</Badge></div>
        {editingEmail ? <div className="statement-email-editor"><Field label="Gmail address"><Input type="email" autoFocus autoComplete="email" value={emailDraft} placeholder="you@gmail.com" onChange={(event) => setEmailDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") saveEmail(); }} /></Field><div className="statement-key-actions"><Button type="button" onClick={saveEmail}>Save address</Button><Button type="button" variant="outline" onClick={() => setEditingEmail(false)}>Cancel</Button></div></div> : <div className="statement-email-connected"><span className="statement-email-icon"><Mail size={17} /></span><div><small>LINKED ADDRESS</small><strong>{email || "No Gmail address configured"}</strong></div><Button type="button" variant="outline" size="sm" onClick={() => { setEmailDraft(email); setEditingEmail(true); }}>{email ? "Edit" : "Add address"}</Button></div>}
        <div className="statement-key-note"><ShieldCheck size={15} /><span>Only PDF attachments matching your selected dates and accounts should be reviewed. Gmail access is read-only.</span></div>
      </Card>
    </div>}

    {showFiles && <Modal title="Statements found" wide onClose={() => setShowFiles(false)} className="statement-files-modal">
      <div className="statement-modal-intro"><div><p>Review the matching PDF attachments. Select only the statements you want to continue with.</p><span className="statement-demo-label">PREVIEW DATA · NO GMAIL REQUEST WAS MADE</span></div><Badge tone="blue">{files.length} PDFs</Badge></div>
      <div className="statement-file-toolbar"><div className="statement-file-search"><Search size={14} /><Input aria-label="Filter statements" placeholder="Filter by file or account..." value={query} onChange={(event) => setQuery(event.target.value)} /></div><button type="button" className="statement-select-all" onClick={() => {
        const allVisibleSelected = visibleFiles.every((file) => file.selected);
        const visibleIds = new Set(visibleFiles.map((file) => file.id));
        setFiles((current) => current.map((file) => visibleIds.has(file.id) ? { ...file, selected: !allVisibleSelected } : file));
      }}>{visibleFiles.every((file) => file.selected) ? "Clear visible" : "Select visible"}</button></div>
      <div className="statement-file-list">{visibleFiles.map((file) => <label key={file.id} className={`statement-file-row${file.selected ? " selected" : ""}`}>
        <input type="checkbox" checked={file.selected} onChange={() => setFiles((current) => current.map((entry) => entry.id === file.id ? { ...entry, selected: !entry.selected } : entry))} />
        <span className="statement-file-icon"><FileText size={17} /></span><span className="statement-file-main"><strong>{file.name}</strong><small>{file.account} <i /> {file.period}</small></span>
        <span className="statement-file-meta">{file.size}<small>{file.received}</small></span><Badge tone={file.status === "Conflict" ? "amber" : "green"}>{file.status}</Badge>
      </label>)}
      {!visibleFiles.length && <div className="statement-empty"><FolderOpen size={19} /><strong>No matching statements</strong><span>Try a different search.</span></div>}</div>
      <div className="statement-modal-footer"><span>{selectedFileCount} selected <small> · {files.filter((file) => file.selected && file.status === "Conflict").length} potential conflicts</small></span><div><Button type="button" variant="outline" onClick={() => setShowFiles(false)}>Cancel</Button><Button type="button" disabled={!selectedFileCount} onClick={startConflictReview}>Review conflicts <span aria-hidden="true">→</span></Button></div></div>
    </Modal>}

    {conflictsOpen && <Modal title="Resolve data conflicts" wide onClose={() => setConflictsOpen(false)} className="statement-conflict-modal">
      <div className="statement-conflict-callout"><AlertTriangle size={17} /><span><strong>2 records need your attention</strong><small>Existing and incoming values differ. Nothing will be written until you confirm below.</small></span></div>
      <div className="statement-conflict-list">{DEMO_CONFLICTS.map((conflict, index) => <section className="statement-conflict-item" key={`${conflict.date}-${conflict.field}`}>
        <div className="statement-conflict-title"><span>{String(index + 1).padStart(2, "0")}</span><div><strong>{conflict.description}</strong><small>{conflict.date} · {conflict.field} differs</small></div></div>
        <div className="statement-compare"><div><small>EXISTING RECORD</small><strong>{conflict.existing}</strong></div><span>→</span><div className="incoming"><small>INCOMING PDF</small><strong>{conflict.incoming}</strong></div></div>
        <fieldset className="statement-choice-group"><legend>Choose how to handle this record</legend>{(["overwrite", "skip", "duplicate"] as const).map((choice) => <label key={choice}><input type="radio" name={`conflict-${index}`} checked={choices[index] === choice} onChange={() => setChoices((current) => current.map((entry, row) => row === index ? choice : entry))} /><span><strong>{choice === "overwrite" ? "Overwrite" : choice === "skip" ? "Skip" : "Create duplicate"}</strong><small>{choice === "overwrite" ? "Replace the existing values" : choice === "skip" ? "Keep the existing record unchanged" : "Add the incoming record as a separate entry"}</small></span></label>)}</fieldset>
      </section>)}</div>
      <div className="statement-modal-footer"><span><LockKeyhole size={13} />No changes until you confirm</span><div><Button type="button" variant="outline" onClick={() => setConflictsOpen(false)}>Back to statements</Button><Button type="button" onClick={applyConflictChoices}>Confirm choices</Button></div></div>
    </Modal>}

    {addAccountOpen && <Modal title="Add bank account" onClose={() => { if (!savingAccount) setAddAccountOpen(false); }}>
      <form className="statement-add-account-form" onSubmit={(event) => void saveNewAccount(event)}>
        <Field label="Bank or institution"><Input autoFocus maxLength={100} value={accountName} placeholder="e.g. HDFC Bank" onChange={(event) => setAccountName(event.target.value)} /></Field>
        <Field label="Account type"><Select value={accountKind} onChange={(event) => setAccountKind(event.target.value)}><option>Savings</option><option>Current</option><option>Credit card</option><option>Other</option></Select></Field>
        {accountError && <div className="statement-error" role="alert"><AlertTriangle size={14} />{accountError}</div>}
        <div className="modal-actions"><Button type="button" variant="outline" disabled={savingAccount} onClick={() => setAddAccountOpen(false)}>Cancel</Button><Button type="submit" disabled={savingAccount}>{savingAccount ? "Saving..." : "Add account"}</Button></div>
      </form>
    </Modal>}
  </div>;
}

function DatabaseIcon() {
  return <span aria-hidden="true" className="statement-database-icon"><Settings2 size={15} /></span>;
}
