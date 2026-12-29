import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle, Check, CheckCircle2, ChevronDown, CircleHelp, FileKey2, FileText,
  FolderOpen, KeyRound, Landmark, LockKeyhole, Mail, Plus, Search, Settings2,
  ShieldCheck, Upload, X,
} from "lucide-react";
import { Badge, Button, Card, Field, Input, Modal, Select } from "./ui";
import type { BankAccount, BankTransaction } from "../types";
import {
  deleteStatementPdfKey,
  disconnectStatementGmail,
  extractStatementPdf,
  fetchStatementAttachments,
  loadStatementToolConfiguration,
  saveStatementReviewQueue,
  saveStatementPdfKey,
  saveStatementToolConfiguration,
  startStatementGmailConnection,
  StatementPdfPasswordRequiredError,
  type ExtractedStatementTransaction,
  type StatementAttachment,
  type StatementDocumentType,
  type StatementPdfKeySummary,
  type StatementReviewTransaction,
  type StatementToolSettings,
} from "../lib/statementToolApi";
import "./StatementInjectionTool.css";

type ScreenTab = "ingestion" | "accounts" | "keys" | "database" | "email";
type ConflictChoice = "overwrite" | "skip" | "duplicate";
type StatementFile = StatementAttachment & {
  accountId: string;
  documentType: StatementDocumentType;
  selected: boolean;
  transactions?: ExtractedStatementTransaction[];
  pageCount?: number;
};

const DOCUMENT_TYPE_OPTIONS: { value: StatementDocumentType; label: string }[] = [
  { value: "bank-statement", label: "Bank statement" },
  { value: "credit-card-statement", label: "Credit card statement" },
  { value: "loan-statement", label: "Loan statement" },
  { value: "other", label: "Other PDF" },
];

const INR = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

function reviewRowKey(file: StatementFile, transaction: ExtractedStatementTransaction) {
  return `${file.id}:${transaction.rowIndex}`;
}

function sameTransactionIdentity(
  existing: BankTransaction,
  incoming: ExtractedStatementTransaction,
): boolean {
  return existing.transactionDate === incoming.transactionDate &&
    Math.abs(existing.amount - incoming.amount) < 0.005 &&
    (incoming.direction === null || existing.direction === incoming.direction);
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function newAccountId() {
  return globalThis.crypto?.randomUUID?.() ?? `bank-${Date.now()}`;
}

export function StatementInjectionTool({ accounts, onSaveAccount, onImportTransactions }: {
  accounts: BankAccount[];
  onSaveAccount: (account: BankAccount) => Promise<void>;
  onImportTransactions: (accounts: BankAccount[]) => Promise<void>;
}) {
  const [tab, setTab] = useState<ScreenTab>("ingestion");
  const [settings, setSettings] = useState<StatementToolSettings | null>(null);
  const [pdfKeys, setPdfKeys] = useState<StatementPdfKeySummary[]>([]);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [emailBusy, setEmailBusy] = useState(false);
  const [keyAccountId, setKeyAccountId] = useState("");
  const [keyDocumentType, setKeyDocumentType] = useState<StatementDocumentType>("bank-statement");
  const [keyDraft, setKeyDraft] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [files, setFiles] = useState<StatementFile[]>([]);
  const [showFiles, setShowFiles] = useState(false);
  const [query, setQuery] = useState("");
  const [conflictsOpen, setConflictsOpen] = useState(false);
  const [choices, setChoices] = useState<Record<string, ConflictChoice>>({});
  const [edits, setEdits] = useState<Record<string, Partial<ExtractedStatementTransaction>>>({});
  const [pdfPasswordPrompt, setPdfPasswordPrompt] = useState<{ fileId: string; password: string; error: string } | null>(null);
  const sessionPdfKeys = useRef(new Map<string, string>());
  const [addAccountOpen, setAddAccountOpen] = useState(false);
  const [savingAccount, setSavingAccount] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountKind, setAccountKind] = useState("Savings");
  const [runMessage, setRunMessage] = useState("");
  const [runError, setRunError] = useState("");

  useEffect(() => {
    let active = true;
    loadStatementToolConfiguration().then((configuration) => {
      if (!active) return;
      setSettings(configuration.settings);
      setPdfKeys(configuration.pdfKeys);
      setEmail(configuration.email.connectedEmail);
    }).catch((caught: unknown) => {
      if (active) setSettingsError(caught instanceof Error ? caught.message : "Could not load statement tool settings.");
    }).finally(() => {
      if (active) setLoadingSettings(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => () => sessionPdfKeys.current.clear(), []);

  useEffect(() => {
    const handleGmailConnection = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin || typeof event.data !== "object" || event.data === null ||
        !("type" in event.data) || event.data.type !== "daybook-statement-gmail-oauth") return;
      if (!("success" in event.data) || typeof event.data.success !== "boolean") return;
      if (!event.data.success) {
        setRunError("Gmail authorization was not completed. Try connecting the account again.");
        setEmailBusy(false);
        return;
      }
      setEmailBusy(true);
      loadStatementToolConfiguration().then((configuration) => {
        setSettings(configuration.settings);
        setPdfKeys(configuration.pdfKeys);
        setEmail(configuration.email.connectedEmail);
        setRunError("");
        setRunMessage("Gmail credentials were encrypted and saved on the server.");
      }).catch((caught: unknown) => {
        setRunError(caught instanceof Error ? caught.message : "Could not reload the saved Gmail connection.");
      }).finally(() => setEmailBusy(false));
    };
    window.addEventListener("message", handleGmailConnection);
    return () => window.removeEventListener("message", handleGmailConnection);
  }, []);

  useEffect(() => {
    if (!keyAccountId && accounts.length) {
      setKeyAccountId(settings?.selectedAccountIds.find((id) => accounts.some((account) => account.id === id)) ?? accounts[0].id);
    }
  }, [accounts, keyAccountId, settings]);

  const selectedAccounts = settings?.selectedAccountIds ?? [];
  const from = settings?.dateFrom ?? "";
  const to = settings?.dateTo ?? "";
  const selectedFileCount = files.filter((file) => file.selected).length;
  const visibleFiles = files.filter((file) =>
    `${file.filename} ${file.subject} ${file.from}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const selectedAccountLabels = accounts.filter((account) => selectedAccounts.includes(account.id))
    .map((account) => `${account.bankName} · ${account.accountType || "Account"}`);

  async function persistSettings(next: StatementToolSettings): Promise<boolean> {
    setSavingSettings(true);
    setSettingsError("");
    try {
      const saved = await saveStatementToolConfiguration(next);
      setSettings(saved);
      return true;
    } catch (caught) {
      setSettingsError(caught instanceof Error ? caught.message : "Could not save statement tool settings.");
      return false;
    } finally {
      setSavingSettings(false);
    }
  }

  function toggleAccount(id: string) {
    if (!settings || savingSettings) return;
    const next = {
      ...settings,
      selectedAccountIds: selectedAccounts.includes(id)
        ? selectedAccounts.filter((entry) => entry !== id)
        : [...selectedAccounts, id],
    };
    void persistSettings(next);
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
      if (!settings || !await persistSettings({
        ...settings,
        selectedAccountIds: [...settings.selectedAccountIds, id],
      })) throw new Error("The new account was saved, but its selection could not be saved to the server.");
      setAccountName("");
      setAddAccountOpen(false);
    } catch (caught) {
      setAccountError(caught instanceof Error ? caught.message : "The account could not be saved.");
    } finally {
      setSavingAccount(false);
    }
  }

  async function fetchStatements() {
    if (!settings) {
      setRunError("Server-side statement settings are not loaded yet.");
      return;
    }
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
    try {
      const result = await fetchStatementAttachments();
      sessionPdfKeys.current.clear();
      setFiles(result.attachments.map((attachment) => ({
        ...attachment,
        accountId: attachment.suggestedAccountId,
        documentType: "bank-statement",
        selected: false,
      })));
      setShowFiles(true);
      setRunMessage(result.truncated
        ? "Gmail returned the first 100 matching messages. Narrow the date range to search further."
        : `${result.attachments.length} PDF attachment${result.attachments.length === 1 ? "" : "s"} found in the linked Gmail inbox.`);
    } catch (caught) {
      setRunError(caught instanceof Error ? caught.message : "Could not fetch statement PDFs from Gmail.");
    } finally {
      setFetching(false);
    }
  }

  async function savePdfPassword() {
    if (!keyAccountId || !keyDraft) {
      setRunError("Choose an account and document type, then enter the PDF password.");
      return;
    }
    setSavingKey(true);
    setRunError("");
    try {
      await saveStatementPdfKey(keyAccountId, keyDocumentType, keyDraft);
      setKeyDraft("");
      const configuration = await loadStatementToolConfiguration();
      setPdfKeys(configuration.pdfKeys);
      setRunMessage("PDF password encrypted and saved to the server database.");
    } catch (caught) {
      setRunError(caught instanceof Error ? caught.message : "Could not save the PDF password.");
    } finally {
      setSavingKey(false);
    }
  }

  async function removePdfPassword(key: StatementPdfKeySummary) {
    setRunError("");
    try {
      await deleteStatementPdfKey(key.accountId, key.documentType);
      setPdfKeys((current) => current.filter((entry) =>
        entry.accountId !== key.accountId || entry.documentType !== key.documentType));
      setRunMessage("PDF password removed from the server database.");
    } catch (caught) {
      setRunError(caught instanceof Error ? caught.message : "Could not remove the PDF password.");
    }
  }

  async function connectGmail() {
    setEmailBusy(true);
    setRunError("");
    let popup: Window | null = null;
    try {
      popup = window.open("about:blank", "statement-gmail-oauth", "popup,width=600,height=720");
      if (!popup) throw new Error("Allow pop-ups to connect the statement Gmail account.");
      const authorizationUrl = await startStatementGmailConnection();
      popup.location.assign(authorizationUrl);
      const popupWindow = popup;
      const closeWatcher = window.setInterval(() => {
        if (popupWindow.closed) {
          window.clearInterval(closeWatcher);
          setEmailBusy(false);
        }
      }, 500);
    } catch (caught) {
      popup?.close();
      setRunError(caught instanceof Error ? caught.message : "Could not start Gmail authorization.");
      setEmailBusy(false);
    }
  }

  async function disconnectGmail() {
    setEmailBusy(true);
    setRunError("");
    try {
      await disconnectStatementGmail();
      setEmail(null);
      setRunMessage("Gmail credentials were revoked and removed from the server database.");
    } catch (caught) {
      setRunError(caught instanceof Error ? caught.message : "Could not disconnect the Gmail account.");
    } finally {
      setEmailBusy(false);
    }
  }

  function matchingLedgerRecord(file: StatementFile, transaction: ExtractedStatementTransaction): BankTransaction | null {
    const account = accounts.find((entry) => entry.id === file.accountId);
    if (!account) return null;
    const matches = (account.importedTransactions ?? []).filter((entry) => sameTransactionIdentity(entry, transaction));
    const normalizedDescription = transaction.description.trim().toLocaleLowerCase();
    return matches.find((entry) => entry.description.trim().toLocaleLowerCase() === normalizedDescription) ??
      matches[0] ?? null;
  }

  async function prepareStatementReview(passwordOverride?: { fileId: string; password: string }) {
    const selected = files.filter((file) => file.selected);
    if (!selected.length) return;
    if (selected.some((file) => !file.accountId || !selectedAccounts.includes(file.accountId))) {
      setRunError("Assign each selected statement to one of the selected bank accounts.");
      return;
    }
    setFetching(true);
    setRunError("");
    let updated = files;
    try {
      for (const file of selected) {
        const current = updated.find((entry) => entry.id === file.id);
        if (!current || current.transactions) continue;
        const keyId = `${current.accountId}:${current.documentType}`;
        const override = passwordOverride?.fileId === current.id ? passwordOverride.password : undefined;
        const password = override ?? sessionPdfKeys.current.get(keyId);
        try {
          const extracted = await extractStatementPdf(current, current.accountId, current.documentType, password);
          if (password) sessionPdfKeys.current.set(keyId, password);
          updated = updated.map((entry) => entry.id === current.id
            ? { ...entry, transactions: extracted.transactions, pageCount: extracted.pageCount }
            : entry);
        } catch (caught) {
          const incorrect = caught instanceof Error && /did not unlock/i.test(caught.message);
          if (caught instanceof StatementPdfPasswordRequiredError || incorrect) {
            if (incorrect) sessionPdfKeys.current.delete(keyId);
            setFiles(updated);
            setPdfPasswordPrompt({
              fileId: current.id,
              password: incorrect ? "" : (override ?? ""),
              error: incorrect ? "The saved/session key did not unlock this PDF. Enter the correct password." : "",
            });
            return;
          }
          throw new Error(`${current.filename}: ${caught instanceof Error ? caught.message : "PDF extraction failed."}`);
        }
      }
      setFiles(updated);
      setChoices(Object.fromEntries(updated.flatMap((file) => file.selected
        ? (file.transactions ?? []).map((transaction) => [
          reviewRowKey(file, transaction),
          matchingLedgerRecord(file, transaction) ? "skip" : "overwrite",
        ])
        : [])) as Record<string, ConflictChoice>);
      setEdits({});
      setShowFiles(false);
      setConflictsOpen(true);
    } catch (caught) {
      setRunError(caught instanceof Error ? caught.message : "Could not extract the selected PDF statements.");
    } finally {
      setFetching(false);
    }
  }

  async function submitPdfPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pdfPasswordPrompt?.password) return;
    const prompt = pdfPasswordPrompt;
    setPdfPasswordPrompt(null);
    await prepareStatementReview({ fileId: prompt.fileId, password: prompt.password });
  }

  async function applyConflictChoices() {
    const reviewTransactions: StatementReviewTransaction[] = [];
    const updatedAccounts = new Map(accounts.map((account) => [account.id, {
      ...account,
      importedTransactions: [...(account.importedTransactions ?? [])],
    }]));
    let skipped = 0;
    let overwritten = 0;
    let duplicated = 0;
    let added = 0;
    for (const file of files.filter((entry) => entry.selected)) {
      const account = updatedAccounts.get(file.accountId);
      if (!account) {
        setRunError("A selected bank account is no longer available. Reload the page and retry.");
        return;
      }
      for (const transaction of file.transactions ?? []) {
        const key = reviewRowKey(file, transaction);
        const match = matchingLedgerRecord(file, transaction);
        const choice = match ? choices[key] ?? "skip" : "overwrite";
        if (match && choice === "skip") {
          skipped += 1;
          continue;
        }
        const edited = { ...transaction, ...edits[key] };
        if (!validDate(edited.transactionDate) || !edited.direction ||
          !Number.isFinite(edited.amount) || edited.amount <= 0 ||
          !edited.description?.trim()) {
          setRunError(`Complete the date, amount, direction, and description for ${file.filename} row ${transaction.rowIndex}.`);
          return;
        }
        const normalized = {
          transactionDate: edited.transactionDate,
          direction: edited.direction,
          amount: Math.round(edited.amount * 100) / 100,
          description: edited.description.trim().slice(0, 300),
        };
        const resolution: StatementReviewTransaction["resolution"] = !match
          ? "new"
          : choice === "duplicate" ? "duplicate" : "overwrite";
        reviewTransactions.push({
          messageId: file.messageId,
          attachmentPartId: file.partId,
          accountId: file.accountId,
          ...normalized,
          resolution,
          matchedTransactionId: match?.gmailMessageId ?? null,
        });
        if (settings?.databaseSource === "review") {
          if (resolution === "overwrite") overwritten += 1;
          else if (resolution === "duplicate") duplicated += 1;
          else added += 1;
          continue;
        }
        const importedAt = new Date().toISOString();
        if (match && choice === "overwrite") {
          account.importedTransactions = (account.importedTransactions ?? []).map((entry) =>
            entry.gmailMessageId === match.gmailMessageId
              ? { ...entry, ...normalized, importedAt }
              : entry);
          overwritten += 1;
          continue;
        }
        const baseId = `statement:${file.messageId}:${file.partId}:${transaction.rowIndex}`;
        const gmailMessageId = match && choice === "duplicate"
          ? `${baseId}:${globalThis.crypto.randomUUID()}`
          : baseId;
        if ((account.importedTransactions ?? []).some((entry) => entry.gmailMessageId === gmailMessageId)) {
          skipped += 1;
          reviewTransactions.pop();
          continue;
        }
        account.importedTransactions = [...(account.importedTransactions ?? []), {
          gmailMessageId,
          ...normalized,
          importedAt,
        }];
        if (match) duplicated += 1;
        else added += 1;
      }
    }
    if (!reviewTransactions.length) {
      setConflictsOpen(false);
      setShowFiles(false);
      setRunMessage("No records changed; every extracted row was skipped.");
      return;
    }
    setFetching(true);
    setRunError("");
    try {
      if (settings?.databaseSource === "review") {
        const savedCount = await saveStatementReviewQueue(reviewTransactions);
        setRunMessage(`${savedCount} transaction${savedCount === 1 ? "" : "s"} saved to the server-side review queue; bank records were not changed.`);
      } else {
        await onImportTransactions([...updatedAccounts.values()]);
        setRunMessage(`Imported ${added} new, overwrote ${overwritten}, created ${duplicated} duplicate${duplicated === 1 ? "" : "s"}, skipped ${skipped}.`);
      }
      setConflictsOpen(false);
      setShowFiles(false);
      setFiles([]);
      setPdfPasswordPrompt(null);
      sessionPdfKeys.current.clear();
    } catch (caught) {
      setRunError(caught instanceof Error ? caught.message : "Statement transactions could not be saved.");
    } finally {
      setFetching(false);
    }
  }

  const tabs: { id: ScreenTab; label: string; icon: typeof Upload }[] = [
    { id: "ingestion", label: "Statement Injection", icon: Upload },
    { id: "accounts", label: "Account Management", icon: Landmark },
    { id: "keys", label: "Key Management", icon: KeyRound },
    { id: "database", label: "Database Management", icon: Settings2 },
    { id: "email", label: "Email Management", icon: Mail },
  ];

  if (loadingSettings) {
    return <div className="statement-tool"><Card className="statement-config-card" role="status">Loading saved statement tool settings from the server database…</Card></div>;
  }

  return <div className="statement-tool">
    <header className="statement-hero">
      <div className="statement-hero-copy">
        <div className="statement-eyebrow"><span className="statement-eyebrow-dot" />FINANCE OPERATIONS</div>
        <h1>Statement Injection Tool</h1>
        <p>Bring bank statements into your ledger with a review at every step.</p>
      </div>
      <div className="statement-secure-note"><ShieldCheck size={17} /><span><strong>Server-side settings</strong><small>Secrets are encrypted before database storage</small></span></div>
    </header>

    <nav className="statement-tabs" aria-label="Statement tool sections">
      {tabs.map(({ id, label, icon: Icon }) => <button key={id} type="button" className={tab === id ? "is-active" : ""}
        aria-current={tab === id ? "page" : undefined} onClick={() => { setTab(id); setRunError(""); }}>
        <Icon size={15} /><span>{label}</span>
      </button>)}
    </nav>

    {settingsError && <div className="statement-error" role="alert"><AlertTriangle size={15} />{settingsError}</div>}
    {runMessage && <div className="statement-notice" role="status"><CheckCircle2 size={16} />{runMessage}<button type="button" aria-label="Dismiss message" onClick={() => setRunMessage("")}><X size={15} /></button></div>}
    {runError && <div className="statement-error" role="alert"><AlertTriangle size={15} />{runError}</div>}

    {tab === "ingestion" && <div className="statement-workspace">
      <Card className="statement-setup-card">
        <div className="statement-card-heading"><div><span className="statement-step">01</span><div><h2>Choose what to fetch</h2><p>Set the accounts and period to look for.</p></div></div><Badge tone="green">READY TO SCAN</Badge></div>
        <div className="statement-form-grid">
          <div className="statement-account-picker">
            <span className="field-label">Bank accounts</span>
            <button type="button" className={`field statement-account-trigger${accountMenuOpen ? " open" : ""}`} aria-expanded={accountMenuOpen} disabled={!settings || savingSettings}
              onClick={() => setAccountMenuOpen((open) => !open)}>
              <span>{selectedAccounts.length ? `${selectedAccounts.length} account${selectedAccounts.length === 1 ? "" : "s"} selected` : "Select accounts"}</span><ChevronDown size={15} />
            </button>
            {accountMenuOpen && <div className="statement-account-menu" role="group" aria-label="Select bank accounts">
              {accounts.map((account) => <label key={account.id} className="statement-account-option">
                <input type="checkbox" disabled={savingSettings} checked={selectedAccounts.includes(account.id)} onChange={() => toggleAccount(account.id)} />
                <span className="statement-account-mark"><Landmark size={15} /></span>
                <span><strong>{account.bankName}</strong><small>{account.accountType || "Bank account"}{account.accountNumber ? ` · ••${account.accountNumber.slice(-4)}` : ""}</small></span>
              </label>)}
              {!accounts.length && <p className="statement-no-accounts">No accounts yet. Add one to get started.</p>}
              <button type="button" className="statement-add-account" onClick={() => { setAccountMenuOpen(false); setAddAccountOpen(true); }}><Plus size={14} /> Add new account</button>
            </div>}
            <span className="statement-field-hint">{selectedAccounts.length ? selectedAccountLabels.join(", ") : "Choose one or more accounts"}</span>
          </div>
          <Field label="From"><Input type="date" value={from} max={to} disabled={!settings || savingSettings} onChange={(event) => {
            if (settings && event.target.value) void persistSettings({ ...settings, dateFrom: event.target.value });
          }} /></Field>
          <Field label="To"><Input type="date" value={to} min={from} disabled={!settings || savingSettings} onChange={(event) => {
            if (settings && event.target.value) void persistSettings({ ...settings, dateTo: event.target.value });
          }} /></Field>
        </div>
        <div className="statement-email-summary">
          <div className="statement-email-icon"><Mail size={17} /></div>
          <div className="statement-email-copy"><span>LINKED GMAIL ACCOUNT</span><strong>{email || "No Gmail account linked"}</strong></div>
          <button type="button" className="statement-edit-link" onClick={() => setTab("email")}>Edit connection</button>
        </div>
        <div className="statement-fetch-row">
          <div><strong>Ready to find statements?</strong><small>PDF attachments in your selected date range.</small></div>
          <Button type="button" disabled={fetching || !email || !selectedAccounts.length || savingSettings} onClick={() => void fetchStatements()}><Upload size={15} />{fetching ? "Searching Gmail..." : "Fetch Statements"}</Button>
        </div>
        {!email && <p className="statement-fetch-hint"><CircleHelp size={13} />Link a Gmail address in Email Management before searching.</p>}
      </Card>
      <aside className="statement-side-column">
        <Card className="statement-flow-card"><div className="statement-side-title"><span><Check size={14} /></span><h3>Safe import flow</h3></div>
          <ol className="statement-flow-list"><li className="complete"><i>1</i><span><strong>Set criteria</strong><small>Choose accounts and dates</small></span></li><li><i>2</i><span><strong>Review statements</strong><small>Filter and select PDF files</small></span></li><li><i>3</i><span><strong>Resolve conflicts</strong><small>Compare before any write</small></span></li><li><i>4</i><span><strong>Confirm import</strong><small>Apply your choices</small></span></li></ol>
        </Card>
        <Card className="statement-tip-card"><LockKeyhole size={16} /><div><strong>Encrypted PDFs?</strong><p>Map a PDF password to an account and document type. It stays encrypted in the server database.</p><button type="button" onClick={() => setTab("keys")}>Set up a key <span>→</span></button></div></Card>
      </aside>
    </div>}

    {tab === "accounts" && <div className="statement-config-layout">
      <Card className="statement-config-card"><div className="statement-card-heading"><div><span className="statement-step">A</span><div><h2>Account Management</h2><p>Choose which bank accounts can receive statements.</p></div></div><Button type="button" size="sm" onClick={() => setAddAccountOpen(true)}><Plus size={14} />Add account</Button></div>
        {accounts.length ? <div className="statement-config-list">{accounts.map((account) => <label key={account.id} className="statement-config-account">
          <input type="checkbox" disabled={savingSettings} checked={selectedAccounts.includes(account.id)} onChange={() => toggleAccount(account.id)} />
          <span className="statement-account-mark"><Landmark size={15} /></span><span className="statement-config-account-copy"><strong>{account.bankName}</strong><small>{account.accountType || "Bank account"}{account.accountNumber ? ` · ••${account.accountNumber.slice(-4)}` : ""}</small></span>
          <Badge tone={selectedAccounts.includes(account.id) ? "green" : "neutral"}>{selectedAccounts.includes(account.id) ? "Included" : "Available"}</Badge>
        </label>)}</div> : <div className="statement-empty"><Landmark size={21} /><strong>No bank accounts added</strong><span>Add an account to include it in statement searches.</span></div>}
      </Card>
      <Card className="statement-config-note"><ShieldCheck size={17} /><div><strong>Account details are protected</strong><p>Account numbers are masked here. Add bank accounts from this screen or manage full details in Bank accounts.</p></div></Card>
    </div>}

    {tab === "keys" && <div className="statement-config-layout">
      <Card className="statement-config-card statement-key-card"><div className="statement-card-heading"><div><span className="statement-step"><KeyRound size={15} /></span><div><h2>PDF key management</h2><p>Save a password mapping for each bank and document type.</p></div></div><Badge tone={pdfKeys.length ? "green" : "neutral"}>{pdfKeys.length ? `${pdfKeys.length} SAVED` : "NO KEYS SAVED"}</Badge></div>
        <div className="statement-key-note"><LockKeyhole size={16} /><span>Passwords are encrypted server-side with AES-256-GCM. When a PDF needs a key, the server tries the saved mapping first; any prompted key is kept only in this page's memory for the current session.</span></div>
        <div className="statement-form-grid statement-key-mapping">
          <Field label="Bank account"><Select value={keyAccountId} disabled={!accounts.length || savingKey} onChange={(event) => setKeyAccountId(event.target.value)}>{accounts.map((account) => <option key={account.id} value={account.id}>{account.bankName} · {account.accountType || "Account"}</option>)}</Select></Field>
          <Field label="Document type"><Select value={keyDocumentType} disabled={savingKey} onChange={(event) => setKeyDocumentType(event.target.value as StatementDocumentType)}>{DOCUMENT_TYPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</Select></Field>
        </div>
        <Field label="PDF open password"><Input type="password" autoComplete="new-password" value={keyDraft} disabled={!accounts.length || savingKey} onChange={(event) => setKeyDraft(event.target.value)} placeholder="Enter password to encrypt and save" /></Field>
        <div className="statement-key-actions"><Button type="button" disabled={!accounts.length || !keyDraft || savingKey} onClick={() => void savePdfPassword()}>{savingKey ? "Saving securely..." : "Save encrypted key"}</Button><Button type="button" variant="outline" disabled={!keyDraft || savingKey} onClick={() => setKeyDraft("")}>Clear input</Button></div>
        <div className="statement-config-list statement-saved-keys">{pdfKeys.map((key) => {
          const account = accounts.find((entry) => entry.id === key.accountId);
          const documentType = DOCUMENT_TYPE_OPTIONS.find((option) => option.value === key.documentType)?.label ?? key.documentType;
          return <div className="statement-config-account" key={`${key.accountId}:${key.documentType}`}>
            <span className="statement-account-mark"><KeyRound size={15} /></span><span className="statement-config-account-copy"><strong>{account?.bankName ?? "Unavailable bank account"} · {documentType}</strong><small>Encrypted on server · updated {new Date(key.updatedAt).toLocaleDateString()}</small></span>
            <Button type="button" size="sm" variant="outline" onClick={() => void removePdfPassword(key)}>Remove</Button>
          </div>;
        })}</div>
      </Card>
      <Card className="statement-config-note"><FileKey2 size={18} /><div><strong>Encrypted statement support</strong><p>Keys are associated with the selected account and statement type. Server-side PDF processing uses saved encrypted keys or securely prompts for a transient session key; plaintext passwords are not returned to the browser or persisted there.</p></div></Card>
    </div>}

    {tab === "database" && <div className="statement-config-layout">
      <Card className="statement-config-card"><div className="statement-card-heading"><div><span className="statement-step"><Settings2 size={15} /></span><div><h2>Database Management</h2><p>Choose and persist the destination used by statement imports.</p></div></div><Badge tone="green">SERVER CONFIG</Badge></div>
        <Field label="Import destination"><Select value={settings?.databaseSource ?? "primary"} disabled={!settings || savingSettings} onChange={(event) => {
          if (settings) void persistSettings({ ...settings, databaseSource: event.target.value as StatementToolSettings["databaseSource"] });
        }}><option value="primary">Everyday Tracker · Bank transactions</option><option value="review">Review queue · Do not write automatically</option></Select></Field>
        <div className="statement-db-summary"><span><DatabaseIcon /></span><div><strong>{settings?.databaseSource === "primary" ? "Primary finance database" : "Review queue"}</strong><small>{settings?.databaseSource === "primary" ? "Bank transaction records · selected in server database" : "Records remain pending review · selected in server database"}</small></div><CheckCircle2 size={16} /></div>
        <div className="statement-key-note"><AlertTriangle size={15} /><span>Existing records are compared before any database write. Every conflict requires an explicit overwrite, skip, or duplicate choice.</span></div>
      </Card>
    </div>}

    {tab === "email" && <div className="statement-config-layout">
      <Card className="statement-config-card"><div className="statement-card-heading"><div><span className="statement-step"><Mail size={15} /></span><div><h2>Email Management</h2><p>Connect a Gmail inbox securely for statement access.</p></div></div><Badge tone={email ? "green" : "amber"}>{email ? "SERVER CREDENTIAL SAVED" : "NOT CONNECTED"}</Badge></div>
        <div className="statement-email-connected"><span className="statement-email-icon"><Mail size={17} /></span><div><small>GMAIL ACCOUNT</small><strong>{email || "No Gmail account connected"}</strong></div><Button type="button" variant="outline" size="sm" disabled={emailBusy} onClick={() => void connectGmail()}>{emailBusy ? "Connecting..." : email ? "Change account" : "Connect Gmail"}</Button></div>
        {email && <div className="statement-key-actions"><Button type="button" variant="danger" disabled={emailBusy} onClick={() => void disconnectGmail()}>{emailBusy ? "Working..." : "Disconnect and revoke"}</Button></div>}
        <div className="statement-key-note"><ShieldCheck size={15} /><span>OAuth refresh credentials are encrypted by the server and stored in Supabase. They are never sent back to this browser. Only read-only Gmail access is requested.</span></div>
      </Card>
    </div>}

    {showFiles && <Modal title="Gmail statement PDFs" wide onClose={() => setShowFiles(false)} className="statement-files-modal">
      <div className="statement-modal-intro"><div><p>Live Gmail search for the server-saved account and date criteria. Assign each selected PDF to an account before extracting transactions.</p><span className="statement-demo-label">ATTACHMENT CONTENTS STAY SERVER-SIDE</span></div><Badge tone="blue">{files.length} PDFs</Badge></div>
      <div className="statement-file-toolbar"><div className="statement-file-search"><Search size={14} /><Input aria-label="Filter statements" placeholder="Filter by file, subject, or sender..." value={query} onChange={(event) => setQuery(event.target.value)} /></div><button type="button" className="statement-select-all" onClick={() => {
        const allVisibleSelected = visibleFiles.length > 0 && visibleFiles.every((file) => file.selected);
        const visibleIds = new Set(visibleFiles.map((file) => file.id));
        setFiles((current) => current.map((file) => visibleIds.has(file.id) ? { ...file, selected: !allVisibleSelected } : file));
      }}>{visibleFiles.length > 0 && visibleFiles.every((file) => file.selected) ? "Clear visible" : "Select visible"}</button></div>
      <div className="statement-file-list">{visibleFiles.map((file) =>
        <div key={file.id} className={`statement-file-row${file.selected ? " selected" : ""}`}>
          <input type="checkbox" aria-label={`Select ${file.filename}`} checked={file.selected} onChange={() => setFiles((current) => current.map((entry) => entry.id === file.id ? { ...entry, selected: !entry.selected } : entry))} />
          <span className="statement-file-icon"><FileText size={17} /></span>
          <span className="statement-file-main"><strong>{file.filename}</strong><small>{file.subject || file.from || "Gmail attachment"} <i /> {file.receivedAt ? new Date(file.receivedAt).toLocaleDateString() : "Date unavailable"}</small>
            <span className="statement-file-controls">
              <Select aria-label={`Account for ${file.filename}`} value={file.accountId} onChange={(event) => setFiles((current) => current.map((entry) => entry.id === file.id ? { ...entry, accountId: event.target.value, transactions: undefined } : entry))}>
                <option value="">Assign account…</option>{accounts.filter((entry) => selectedAccounts.includes(entry.id)).map((entry) => <option key={entry.id} value={entry.id}>{entry.bankName} · {entry.accountType || "Account"}</option>)}
              </Select>
              <Select aria-label={`Document type for ${file.filename}`} value={file.documentType} onChange={(event) => setFiles((current) => current.map((entry) => entry.id === file.id ? { ...entry, documentType: event.target.value as StatementDocumentType, transactions: undefined } : entry))}>
                {DOCUMENT_TYPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </Select>
            </span>
          </span>
          <span className="statement-file-meta">{file.size ? `${Math.max(1, Math.round(file.size / 1024))} KB` : "PDF"}<small>{file.from || "Sender unavailable"}</small></span>
        </div>)}
      {!visibleFiles.length && <div className="statement-empty"><FolderOpen size={19} /><strong>{files.length ? "No matching statements" : "No PDF attachments found"}</strong><span>{files.length ? "Try a different search." : "Check the selected accounts and date range, then fetch again."}</span></div>}</div>
      <div className="statement-modal-footer"><span>{selectedFileCount} selected</span><div><Button type="button" variant="outline" disabled={fetching} onClick={() => setShowFiles(false)}>Cancel</Button><Button type="button" disabled={!selectedFileCount || fetching} onClick={() => void prepareStatementReview()}>{fetching ? "Extracting PDFs..." : "Extract & verify"} <span aria-hidden="true">→</span></Button></div></div>
    </Modal>}

    {pdfPasswordPrompt && <Modal title="Unlock encrypted statement" onClose={() => { setPdfPasswordPrompt(null); sessionPdfKeys.current.clear(); }}>
      <form className="statement-add-account-form" onSubmit={(event) => void submitPdfPassword(event)}>
        <p className="statement-modal-intro-text">Enter the PDF open password for {files.find((file) => file.id === pdfPasswordPrompt.fileId)?.filename}. It will be used only for this page session unless you save a separate encrypted account/document mapping in Key Management.</p>
        <Field label="PDF open password"><Input autoFocus type="password" autoComplete="current-password" value={pdfPasswordPrompt.password} onChange={(event) => setPdfPasswordPrompt((current) => current ? { ...current, password: event.target.value, error: "" } : current)} /></Field>
        {pdfPasswordPrompt.error && <div className="statement-error" role="alert"><AlertTriangle size={14} />{pdfPasswordPrompt.error}</div>}
        <div className="modal-actions"><Button type="button" variant="outline" onClick={() => { setPdfPasswordPrompt(null); sessionPdfKeys.current.clear(); }}>Cancel</Button><Button type="submit" disabled={!pdfPasswordPrompt.password || fetching}>{fetching ? "Decrypting..." : "Decrypt and extract"}</Button></div>
      </form>
    </Modal>}

    {conflictsOpen && <Modal title="Verify extracted transactions" wide onClose={() => setConflictsOpen(false)} className="statement-conflict-modal">
      <div className="statement-conflict-callout"><AlertTriangle size={17} /><span><strong>Compare PDF extraction with ledger records</strong><small>Review the extracted values and matching account ledger entries. Nothing is saved until you confirm.</small></span></div>
      <div className="statement-conflict-list">{files.filter((file) => file.selected).flatMap((file) =>
        (file.transactions ?? []).map((transaction) => {
          const key = reviewRowKey(file, transaction);
          const match = matchingLedgerRecord(file, transaction);
          const incoming = { ...transaction, ...edits[key] };
          return <section className="statement-conflict-item" key={key}>
            <div className="statement-conflict-title"><span>{String(transaction.rowIndex).padStart(2, "0")}</span><div><strong>{file.filename} · {accounts.find((entry) => entry.id === file.accountId)?.bankName ?? "Account"}</strong><small>PDF row {transaction.rowIndex} · {match ? "Matching ledger record found" : "No corresponding ledger record"}</small></div></div>
            <div className="statement-compare">
              <div><small>EXTRACTED FROM PDF</small>
                <Input aria-label="Extracted transaction date" type="date" value={incoming.transactionDate} onChange={(event) => setEdits((current) => ({ ...current, [key]: { ...current[key], transactionDate: event.target.value } }))} />
                <Input aria-label="Extracted transaction amount" type="number" min="0.01" step="0.01" value={incoming.amount} onChange={(event) => setEdits((current) => ({ ...current, [key]: { ...current[key], amount: Number(event.target.value) } }))} />
                <Select aria-label="Extracted transaction direction" value={incoming.direction ?? ""} onChange={(event) => setEdits((current) => ({ ...current, [key]: { ...current[key], direction: event.target.value === "debit" || event.target.value === "credit" ? event.target.value : null } }))}><option value="">Choose direction…</option><option value="debit">Debit</option><option value="credit">Credit</option></Select>
                <Input aria-label="Extracted transaction description" maxLength={300} value={incoming.description} onChange={(event) => setEdits((current) => ({ ...current, [key]: { ...current[key], description: event.target.value } }))} />
                <small className="statement-source-line">Source: {transaction.sourceLine}</small>
              </div><span>↔</span>
              <div className="incoming"><small>EXISTING LEDGER RECORD</small>{match
                ? <><strong>{match.transactionDate} · {INR.format(match.amount)} · {match.direction}</strong><strong>{match.description}</strong><small>Record ID: {match.gmailMessageId}</small></>
                : <strong>No matching record; this row will be added.</strong>}
              </div>
            </div>
            {match && <fieldset className="statement-choice-group"><legend>Resolve this ledger match</legend>{(["overwrite", "skip", "duplicate"] as const).map((choice) => <label key={choice}><input type="radio" name={`conflict-${key}`} checked={(choices[key] ?? "skip") === choice} onChange={() => setChoices((current) => ({ ...current, [key]: choice }))} /><span><strong>{choice === "overwrite" ? "Overwrite" : choice === "skip" ? "Skip" : "Create duplicate"}</strong><small>{choice === "overwrite" ? "Update the matched ledger record" : choice === "skip" ? "Leave the existing record unchanged" : "Add a separate transaction"}</small></span></label>)}</fieldset>}
          </section>;
        }))}</div>
      <div className="statement-modal-footer"><span><LockKeyhole size={13} />Destination: {settings?.databaseSource === "review" ? "Server review queue" : "Bank account ledger"}</span><div><Button type="button" variant="outline" disabled={fetching} onClick={() => { setConflictsOpen(false); setShowFiles(true); }}>Back to statements</Button><Button type="button" disabled={fetching} onClick={() => void applyConflictChoices()}>{fetching ? "Saving..." : "Confirm and import"}</Button></div></div>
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
