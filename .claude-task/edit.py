import re
p='src/App.tsx'
s=open(p,encoding='utf-8').read()
def rep(old,new,count=1):
    global s
    assert s.count(old)==count, (s.count(old), old[:80])
    s=s.replace(old,new)

# 1. state
rep('''  const [groupBy, setGroupBy] = useState(() => savedScreenSetting(savedView, "groupBy", "bank", ["bank", "accountType", "none"]));
  const [visibleAccountNumbers''','''  const [groupBy, setGroupBy] = useState(() => savedScreenSetting(savedView, "groupBy", "bank", ["bank", "accountType", "none"]));
  const [sortBy, setSortBy] = useState(() => savedScreenSetting(savedView, "sortBy", "bank", ["bank", "balance-high", "balance-low", "updated", "holder"]));
  const [pageSize, setPageSize] = useState(() => savedPageSize(savedView, 25));
  const [page, setPage] = useState(0);
  const [visibleAccountNumbers''')

# 2. sorting, paging, grouping
old_start=s.index('  const groupedAccounts = groupBy === "none"\n    ? [{ key: "all", title: "", accounts: filteredAccounts }]')
old_end=s.index('  const isCreditCard = (account: BankAccount) =>', old_start)
new_block='''  const balanceOf = (account: BankAccount) => account.currentOutstanding ?? account.currentBalance;
  const sortedAccounts = [...filteredAccounts].sort((left, right) => {
    if (sortBy === "balance-high" || sortBy === "balance-low") {
      const a = balanceOf(left);
      const b = balanceOf(right);
      if (a == null && b == null) return left.bankName.localeCompare(right.bankName);
      if (a == null) return 1;
      if (b == null) return -1;
      return (sortBy === "balance-high" ? b - a : a - b) || left.bankName.localeCompare(right.bankName);
    }
    if (sortBy === "updated") return (right.balanceAsOfDate ?? "").localeCompare(left.balanceAsOfDate ?? "") || left.bankName.localeCompare(right.bankName);
    if (sortBy === "holder") return left.accountHolder.localeCompare(right.accountHolder) || left.bankName.localeCompare(right.bankName);
    return left.bankName.localeCompare(right.bankName) || left.accountType.localeCompare(right.accountType);
  });
  const currentPage = Math.min(page, Math.max(0, Math.ceil(sortedAccounts.length / pageSize) - 1));
  const pagedAccounts = pageRecords(sortedAccounts, currentPage, pageSize);
  const groupKeyOf = (account: BankAccount) => groupBy === "bank" ? account.bankName : account.accountType;
  const groupedAccounts = groupBy === "none"
    ? [{ key: "all", title: "", accounts: pagedAccounts, assets: 0, owed: 0 }]
    : [...new Set(pagedAccounts.map(groupKeyOf))]
      .sort((a, b) => sortBy === "bank" || sortBy === "holder" ? a.localeCompare(b) : 0)
      .map((title) => {
        const everyone = filteredAccounts.filter((account) => groupKeyOf(account) === title);
        return {
          key: title,
          title,
          accounts: pagedAccounts.filter((account) => groupKeyOf(account) === title),
          assets: everyone.reduce((total, account) => total + (account.currentOutstanding == null ? account.currentBalance ?? 0 : 0), 0),
          owed: everyone.reduce((total, account) => total + (account.currentOutstanding ?? 0), 0),
        };
      });
'''
s=s[:old_start]+new_block+s[old_end:]

# 3. net position + formatters
rep('''  const formatInr = (amount: number) =>
    new Intl.NumberFormat(undefined, { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(amount);

  async function syncBalances() {''','''  const formatInr = (amount: number) =>
    new Intl.NumberFormat(undefined, { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(amount);
  const reportedAssets = savingsTotal + otherBalanceTotal;
  const netPosition = reportedAssets - creditCardTotal;
  const renderBalance = (account: BankAccount) => account.currentOutstanding != null
    ? <div className="bank-balance is-owed"><strong>{formatInr(account.currentOutstanding)}</strong><span>Outstanding{account.balanceAsOfDate ? ` · ${dateLabel(account.balanceAsOfDate)}` : ""}</span></div>
    : account.currentBalance == null
      ? <span className="bank-balance-empty">Not recorded</span>
      : <div className="bank-balance"><strong>{formatInr(account.currentBalance)}</strong><span>{account.balanceAsOfDate ? `As of ${dateLabel(account.balanceAsOfDate)}` : "Available"}</span></div>;
  const toggleAccountNumber = (accountId: string) => setVisibleAccountNumbers((visible) => {
    const next = new Set(visible);
    if (next.has(accountId)) next.delete(accountId); else next.add(accountId);
    return next;
  });

  async function syncBalances() {''')

# 4. sync badge spacing
rep('''          ? <>Last Synced <time dateTime={lastSync.syncedAt}>{new Date(lastSync.syncedAt).toLocaleString()}</time> · {lastSync.updatedCount} updated</>
          : "Last Synced: never"}''','''          ? <span>Last synced: <time dateTime={lastSync.syncedAt}>{new Date(lastSync.syncedAt).toLocaleString()}</time> · {lastSync.updatedCount} updated</span>
          : "Last synced: never"}''')

# 5. summary cards: add net position first
rep('''    <div className="asset-total-list">
      <Card className="asset-total-card">
        <div><span>Savings total · INR</span>''','''    <div className="asset-total-list">
      <Card className="asset-total-card bank-net-card">
        <div><span>Net position · INR</span><strong className={netPosition < 0 ? "negative" : "positive"}>{formatInr(netPosition)}</strong></div>
        <div><span>Reported balances</span><strong>{formatInr(reportedAssets)}</strong></div>
        <div><span>Card outstanding</span><strong className={creditCardTotal > 0 ? "negative" : undefined}>{formatInr(creditCardTotal)}</strong></div>
      </Card>
      <Card className="asset-total-card">
        <div><span>Savings total · INR</span>''')
rep('<div><span>Credit-card outstanding · INR</span><strong>{formatInr(creditCardTotal)}</strong></div>','<div><span>Credit-card outstanding · INR</span><strong className={creditCardTotal > 0 ? "negative" : undefined}>{formatInr(creditCardTotal)}</strong></div>')

# 6. filter handlers reset page; add sort
rep('aria-label="Search bank accounts" placeholder="Search bank, account holder, branch, code..." value={search} onChange={(event) => setSearch(event.target.value)}','aria-label="Search bank accounts" placeholder="Search bank, account holder, branch, code..." value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }}')
rep('options={banks} value={bankFilter} onChange={setBankFilter}','options={banks} value={bankFilter} onChange={(next) => { setBankFilter(next); setPage(0); }}')
rep('options={accountTypes} value={accountTypeFilter} onChange={setAccountTypeFilter}','options={accountTypes} value={accountTypeFilter} onChange={(next) => { setAccountTypeFilter(next); setPage(0); }}')
rep('''<Field label="Group by"><Select aria-label="Group bank accounts" value={groupBy} onChange={(event) => setGroupBy(event.target.value)}><option value="bank">Bank</option><option value="accountType">Account type</option><option value="none">No grouping</option></Select></Field>''','''<Field label="Sort by"><Select aria-label="Sort bank accounts" value={sortBy} onChange={(event) => { setSortBy(event.target.value); setPage(0); }}><option value="bank">Bank A–Z</option><option value="balance-high">Balance: high to low</option><option value="balance-low">Balance: low to high</option><option value="updated">Recently updated</option><option value="holder">Account holder</option></Select></Field>
        <Field label="Group by"><Select aria-label="Group bank accounts" value={groupBy} onChange={(event) => { setGroupBy(event.target.value); setPage(0); }}><option value="bank">Bank</option><option value="accountType">Account type</option><option value="none">No grouping</option></Select></Field>''')
rep('value={balanceFilter} onChange={(event) => setBalanceFilter(event.target.value)}><option>All balances</option>','value={balanceFilter} onChange={(event) => { setBalanceFilter(event.target.value); setPage(0); }}><option>All balances</option>')
rep('balanceFilter, groupBy }} />\n      <Badge>{filteredAccounts.length}','balanceFilter, groupBy, sortBy, pageSize: String(pageSize) }} />\n      <Badge>{filteredAccounts.length}')

# 7. group title with subtotals
rep('''      {group.title && <h2 className="shopping-record-group-title">{group.title}<span>{group.accounts.length}</span></h2>}
      {view === "table" ? <Card className="table-card"><table className="data-table mobile-card-table">
        <thead><tr><th>Bank</th><th>Holder</th><th>Type</th><th>Account number</th><th>Balance</th><th>Branch</th><th><span className="sr-only">Actions</span></th></tr></thead>''','''      {group.title && <h2 className="shopping-record-group-title">{group.title}<span>{group.accounts.length}</span>{(group.assets > 0 || group.owed > 0) && <small className="bank-group-totals">{group.assets > 0 && <>Balance {formatInr(group.assets)}</>}{group.assets > 0 && group.owed > 0 && " · "}{group.owed > 0 && <em>Outstanding {formatInr(group.owed)}</em>}</small>}</h2>}
      {view === "table" ? <Card className="table-card bank-accounts-table-card"><table className="data-table mobile-card-table bank-accounts-table">
        <thead><tr><th>Bank</th><th>Holder</th><th>Account number</th><th className="bank-col-balance">Balance</th><th>Branch</th><th><span className="sr-only">Actions</span></th></tr></thead>''')

# 8. table rows
a=s.index('<td data-label="Bank"><strong>{account.bankName}</strong></td><td data-label="Holder">{account.accountHolder}</td><td data-label="Type">{account.accountType}</td>')
b=s.index('<td data-label="Actions"><div className="table-actions"><button className="icon-button" aria-label={`Edit ${account.bankName} bank account`}',a)
new_cells='''<td data-label="Bank"><div className="table-primary">{account.bankName}</div><div className="table-secondary">{account.accountType}</div></td>
          <td data-label="Holder">{account.accountHolder}</td>
          <td data-label="Account number"><div className="bank-account-number"><span>{visibleAccountNumbers.has(account.id) ? account.accountNumber : `•••• ${account.accountNumber.slice(-4)}`}</span><button type="button" className="icon-button" aria-label={visibleAccountNumbers.has(account.id) ? `Hide ${account.bankName} account number` : `Show ${account.bankName} account number`} onClick={() => toggleAccountNumber(account.id)}>{visibleAccountNumbers.has(account.id) ? <EyeOff size={14} /> : <Eye size={14} />}</button></div></td>
          <td data-label="Balance" className="bank-col-balance">{renderBalance(account)}</td>
          <td data-label="Branch">{account.branch || "—"}</td>
          '''
s=s[:a]+new_cells+s[b:]

# 9. pagination after groups
rep('''    </section>)}</div> : <Card><EmptyState icon={<Landmark size={18} />} title={accounts.length ? "No matching bank accounts"''','''    </section>)}{sortedAccounts.length > 0 && <PaginationControls page={currentPage} pageSize={pageSize} total={sortedAccounts.length} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(0); }} />}</div> : <Card><EmptyState icon={<Landmark size={18} />} title={accounts.length ? "No matching bank accounts"''')
open(p,'w',encoding='utf-8').write(s)

css='''
/* Bank accounts screen */
.bank-accounts-table-card .data-table{min-width:760px}
.bank-accounts-table th.bank-col-balance,.bank-accounts-table td.bank-col-balance{text-align:right}
.bank-accounts-table td{vertical-align:middle}
.bank-accounts-table tbody tr:hover td{background:color-mix(in srgb,var(--accent,#4b7953) 6%,transparent)}
.bank-account-number{display:flex;align-items:center;gap:6px;white-space:nowrap;font-variant-numeric:tabular-nums}
.bank-balance{display:grid;gap:3px;justify-items:end}
.bank-balance strong{font:700 13px Manrope,sans-serif;color:#2f6b3c;white-space:nowrap;font-variant-numeric:tabular-nums}
.bank-balance span{font-size:10px;color:#8a9288;white-space:nowrap}
.bank-balance.is-owed strong{color:#b3483d}
.bank-balance-empty{color:#98a096;font-size:11px;white-space:nowrap}
.bank-group-totals{margin-left:auto;font:500 11px "DM Sans",sans-serif;color:#7a857b}
.bank-group-totals em{font-style:normal;color:#b3483d}
.bank-net-card strong.positive{color:#40834e}.bank-net-card strong.negative,.asset-total-card strong.negative{color:#b3483d}
.shopping-record-group-title{width:100%}
.app-shell.dark .bank-balance strong{color:#a8d1ad}.app-shell.dark .bank-balance.is-owed strong{color:#f0aaa0}
.app-shell.dark .bank-balance span,.app-shell.dark .bank-balance-empty,.app-shell.dark .bank-group-totals{color:#a7b0a7}
.app-shell.dark .bank-group-totals em,.app-shell.dark .bank-net-card strong.negative,.app-shell.dark .asset-total-card strong.negative{color:#f0aaa0}
.app-shell.dark .bank-net-card strong.positive{color:#a8d1ad}
@media(max-width:760px){.bank-balance{justify-items:start}.bank-accounts-table th.bank-col-balance,.bank-accounts-table td.bank-col-balance{text-align:left}.bank-group-totals{flex:1 0 100%;margin-left:0}}
'''
open('src/styles.css','a',encoding='utf-8').write(css)
