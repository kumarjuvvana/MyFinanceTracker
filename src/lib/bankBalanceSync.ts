import type { BankAccount } from "../types.js";

export interface TrackerBankAccount {
  id: string;
  kind: "savings" | "credit_card";
  bank: string;
  name: string;
  last4: string;
  balance?: number;
  outstanding?: number;
  currency: string;
}

export interface BankBalanceUpdate {
  id: string;
  currentBalance?: number;
  currentOutstanding?: number;
  balanceAsOfDate: string;
}

export interface UnmatchedBankAccount {
  id: string;
  bank: string;
  name: string;
  last4: string;
  reason: string;
}

export interface BankBalanceSyncPlan {
  updates: BankBalanceUpdate[];
  unmatched: UnmatchedBankAccount[];
}

interface BankIdentity {
  aliases: string[];
  ifscPrefixes: string[];
}

const BANK_IDENTITIES: Array<{ aliases: string[]; identity: BankIdentity }> = [
  { aliases: ["axis"], identity: { aliases: ["axis"], ifscPrefixes: ["UTIB"] } },
  { aliases: ["icici"], identity: { aliases: ["icici"], ifscPrefixes: ["ICIC"] } },
  { aliases: ["state bank", "sbi"], identity: { aliases: ["statebank", "sbi"], ifscPrefixes: ["SBIN"] } },
  { aliases: ["hdfc"], identity: { aliases: ["hdfc"], ifscPrefixes: ["HDFC"] } },
  { aliases: ["kotak"], identity: { aliases: ["kotak"], ifscPrefixes: ["KKBK"] } },
  { aliases: ["punjab national", "pnb"], identity: { aliases: ["punjabnational", "pnb"], ifscPrefixes: ["PUNB"] } },
  { aliases: ["canara"], identity: { aliases: ["canara"], ifscPrefixes: ["CNRB"] } },
];

function normalized(value: string): string {
  return value.toLocaleLowerCase().replace(/[^a-z0-9]/g, "");
}

function bankIdentity(bank: string): BankIdentity {
  const name = normalized(bank);
  return BANK_IDENTITIES.find((entry) =>
    entry.aliases.some((alias) => name.includes(normalized(alias))))?.identity ?? {
    aliases: [name],
    ifscPrefixes: [],
  };
}

function isExcluded(account: BankAccount): boolean {
  return /\b(loan|cash|wallet)\b/i.test(account.accountType);
}

function accountMatchesLast4(account: BankAccount, last4: string): boolean {
  const numberDigits = account.accountNumber.replace(/\D/g, "");
  return numberDigits.includes(last4) || account.accountHolder.includes(last4);
}

function accountMatchesBank(account: BankAccount, bank: string): boolean {
  const identity = bankIdentity(bank);
  const bankName = normalized(account.bankName);
  const routingCode = account.routingCode.replace(/[^a-z]/gi, "").toUpperCase();
  return identity.aliases.some((alias) => bankName.includes(alias)) ||
    identity.ifscPrefixes.some((prefix) => routingCode.startsWith(prefix));
}

function unmatched(source: TrackerBankAccount, reason: string): UnmatchedBankAccount {
  return { id: source.id, bank: source.bank, name: source.name, last4: source.last4, reason };
}

export function planBankBalanceUpdates(
  upstream: readonly unknown[],
  existingAccounts: readonly BankAccount[],
  balanceAsOfDate: string,
): BankBalanceSyncPlan {
  const updates: BankBalanceUpdate[] = [];
  const unmatchedAccounts: UnmatchedBankAccount[] = [];
  const updatedIds = new Set<string>();

  for (const candidate of upstream) {
    if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) {
      unmatchedAccounts.push(unmatched({
        id: "unknown",
        kind: "savings",
        bank: "",
        name: "",
        last4: "",
        currency: "",
      }, "Invalid upstream account record."));
      continue;
    }

    const record = candidate as Record<string, unknown>;
    const source: TrackerBankAccount = {
      id: typeof record.id === "string" ? record.id : "unknown",
      kind: record.kind === "savings" || record.kind === "credit_card" ? record.kind : "savings",
      bank: typeof record.bank === "string" ? record.bank : "",
      name: typeof record.name === "string" ? record.name : "",
      last4: typeof record.last4 === "string" ? record.last4 : "",
      currency: typeof record.currency === "string" ? record.currency : "",
      ...(typeof record.balance === "number" ? { balance: record.balance } : {}),
      ...(typeof record.outstanding === "number" ? { outstanding: record.outstanding } : {}),
    };

    if (!source.id || source.id === "unknown" || !source.bank || !source.name ||
      !/^\d{3,4}$/.test(source.last4) || source.currency !== "INR" ||
      (record.kind !== "savings" && record.kind !== "credit_card")) {
      unmatchedAccounts.push(unmatched(source, "The upstream account is missing required matching data or uses an unsupported kind/currency."));
      continue;
    }

    const amount = source.kind === "savings" ? source.balance : source.outstanding;
    if (typeof amount !== "number" || !Number.isFinite(amount) ||
      (source.kind === "credit_card" && amount < 0)) {
      unmatchedAccounts.push(unmatched(source, "The upstream balance amount is missing or invalid."));
      continue;
    }

    const matchingNumberAccounts = existingAccounts.filter((account) =>
      accountMatchesLast4(account, source.last4));
    const excludedMatches = matchingNumberAccounts.filter(isExcluded);
    const matchingAccounts = matchingNumberAccounts.filter((account) =>
      !isExcluded(account) && accountMatchesBank(account, source.bank));

    if (matchingAccounts.length !== 1) {
      const reason = matchingAccounts.length > 1
        ? "More than one existing account matches; skipped as ambiguous."
        : excludedMatches.length > 0
          ? "The matching account is a loan, cash account, or wallet and was excluded."
          : "No existing account matches both the masked number and bank.";
      unmatchedAccounts.push(unmatched(source, reason));
      continue;
    }

    const account = matchingAccounts[0];
    if (account.balanceAsOfDate && account.balanceAsOfDate > balanceAsOfDate) {
      unmatchedAccounts.push(unmatched(source, "The existing account snapshot is newer than the tracker data; skipped to avoid overwriting it."));
      continue;
    }
    if (updatedIds.has(account.id)) {
      unmatchedAccounts.push(unmatched(source, "Another upstream record already matched this account; skipped duplicate."));
      continue;
    }
    updatedIds.add(account.id);

    updates.push(source.kind === "savings"
      ? { id: account.id, currentBalance: amount, balanceAsOfDate }
      : { id: account.id, currentOutstanding: amount, balanceAsOfDate });
  }

  return { updates, unmatched: unmatchedAccounts };
}
