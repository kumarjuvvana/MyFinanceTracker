import { useEffect, useMemo, useState } from "react";
import { DownloadCloud, LoaderCircle } from "lucide-react";
import { Badge, Button, Input, Modal } from "./ui";
import { loadSavedProfileBankAnalytics } from "../lib/databaseApi";
import { readMasterKey, saveMasterKey } from "../lib/masterKey";
import type { BankAccount } from "../types";

interface ScannerAccount { id: string; bank: string; kind: string; data?: Record<string, unknown> | null }

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const num = (value: unknown) => { const n = typeof value === "number" ? value : Number(value); return Number.isFinite(n) ? n : null; };
const last4 = (value: string) => value.replace(/\D/g, "").slice(-4);
const bankKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Maps one Gmail-BanksAccounts-Scanner row onto the app's own Bank accounts record. */
export function scannerToBankAccount(row: ScannerAccount): BankAccount {
  const d = row.data ?? {};
  const isDebt = row.kind === "cards" || row.kind === "loans" || /card|loan/i.test(text(d.accountType));
  const balance = num(d.balance) ?? num(d.outstanding) ?? num(d.lastStatementBalance);
  const asOf = text(d.lastStatementDate).slice(0, 10) || null;
  return {
    id: `scanner-${row.id}`,
    bankName: row.bank || text(d.bank),
    accountHolder: text(d.holder) || text(d.name) || row.bank,
    accountType: text(d.accountType) || row.kind || "Savings",
    accountNumber: text(d.accountNumber),
    routingCode: text(d.ifsc),
    branch: text(d.branch),
    website: "",
    customerService: "",
    notes: "Imported from Gmail-BanksAccounts-Scanner. Account number is masked as stored there.",
    currentBalance: isDebt ? null : balance,
    currentOutstanding: isDebt ? balance : null,
    balanceAsOfDate: asOf,
  };
}

export function ScannerAccountImport({ accounts, onSave }: { accounts: BankAccount[]; onSave: (account: BankAccount) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ScannerAccount[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const missing = useMemo(() => (rows ?? []).filter((row) => {
    const candidate = scannerToBankAccount(row);
    const digits = last4(candidate.accountNumber);
    return !accounts.some((account) => account.id === candidate.id
      || (digits && last4(account.accountNumber) === digits && bankKey(account.bankName).slice(0, 4) === bankKey(candidate.bankName).slice(0, 4)));
  }), [rows, accounts]);

  async function load(secret: string) {
    setBusy(true); setError("");
    try {
      const result = await loadSavedProfileBankAnalytics(secret);
      saveMasterKey(secret, readMasterKey().remembered);
      setRows(result.accounts as ScannerAccount[]);
      setPassphrase("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not read the scanner database.");
    } finally { setBusy(false); }
  }
  useEffect(() => {
    if (!open || rows || busy) return;
    const saved = readMasterKey().value ?? "";
    if (saved.length >= 16) void load(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => { setPicked(new Set(missing.map((row) => row.id))); }, [missing.length]);

  async function importPicked() {
    setBusy(true); setError("");
    try {
      for (const row of missing.filter((entry) => picked.has(entry.id))) await onSave(scannerToBankAccount(row));
      setDone(`Added ${picked.size} account${picked.size === 1 ? "" : "s"} to Bank accounts.`);
      setRows(null);
      setOpen(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the accounts.");
    } finally { setBusy(false); }
  }

  return <>
    <Button type="button" variant="outline" onClick={() => { setDone(""); setOpen(true); }}><DownloadCloud size={15} />Import from scanner</Button>
    {done && <Badge tone="green">{done}</Badge>}
    {open && <Modal title="Import accounts from scanner" onClose={() => setOpen(false)}>
      {!rows && <form className="form-stack" onSubmit={(event) => { event.preventDefault(); void load(passphrase); }}>
        <p className="muted">Reads accounts from your saved Gmail-BanksAccounts-Scanner connection. Enter your master passphrase to unlock it.</p>
        <Input type="password" autoComplete="current-password" aria-label="Master passphrase" placeholder="Master passphrase" value={passphrase} onChange={(event) => setPassphrase(event.target.value)} />
        {error && <div className="alert" role="alert">{error}</div>}
        <div className="modal-actions"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={busy || passphrase.length < 16}>{busy ? <LoaderCircle size={15} className="spin" /> : null}{busy ? "Loading..." : "Load accounts"}</Button></div>
      </form>}
      {rows && <div className="form-stack">
        {missing.length === 0
          ? <p className="muted">Every scanner account is already in your Bank accounts list.</p>
          : <>
            <p className="muted">{missing.length} scanner account{missing.length === 1 ? " is" : "s are"} not in your list yet.</p>
            <div className="scanner-import-list">{missing.map((row) => { const a = scannerToBankAccount(row); return <label key={row.id} className="scanner-import-row">
              <input type="checkbox" checked={picked.has(row.id)} onChange={() => setPicked((current) => { const next = new Set(current); if (next.has(row.id)) next.delete(row.id); else next.add(row.id); return next; })} />
              <span><strong>{a.bankName}</strong> <small>{a.accountType} · {a.accountNumber || "no number"}</small></span>
              <span className="scanner-import-bal">{(a.currentBalance ?? a.currentOutstanding) !== null && (a.currentBalance ?? a.currentOutstanding) !== undefined ? `₹${(a.currentBalance ?? a.currentOutstanding as number).toLocaleString("en-IN", { minimumFractionDigits: 2 })}` : ""}</span>
            </label>; })}</div>
          </>}
        {error && <div className="alert" role="alert">{error}</div>}
        <div className="modal-actions"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Close</Button>{missing.length > 0 && <Button type="button" disabled={busy || !picked.size} onClick={() => void importPicked()}>{busy ? "Adding..." : `Add ${picked.size} selected`}</Button>}</div>
      </div>}
    </Modal>}
  </>;
}
