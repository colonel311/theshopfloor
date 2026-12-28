import type { AccountId, JournalEntry, JournalLine, LedgerState } from "./types";

export const ACCOUNT_IDS: readonly AccountId[] = [
  "cash",
  "receivables",
  "rawInventory",
  "wipInventory",
  "finishedInventory",
  "payables",
  "accruedPayroll",
  "equity",
  "retainedEarnings",
  "revenue",
  "cogs",
  "materialPriceVariance",
  "materialUsageVariance",
  "laborRateVariance",
  "laborEfficiencyVariance",
  "variableOhSpendingVariance",
  "variableOhEfficiencyVariance",
  "fixedOhSpendingVariance",
  "fixedOhVolumeVariance",
  "roundingVariance",
  "fixedOhControl",
  "fixedOhAbsorbed",
  "laborApplied",
  "variableOhApplied",
  "rentExpense",
  "otherOperatingExpense",
];

const CREDIT_NORMAL: ReadonlySet<AccountId> = new Set([
  "payables",
  "accruedPayroll",
  "equity",
  "retainedEarnings",
  "revenue",
  "fixedOhAbsorbed",
  "laborApplied",
  "variableOhApplied",
]);

export function emptyLedger(): LedgerState {
  return { journals: [], nextJournal: 1 };
}

export function post(
  ledger: LedgerState,
  day: number,
  memo: string,
  causeId: string,
  lines: readonly JournalLine[],
): LedgerState {
  const cleaned = lines.filter((line) => line.debitCents !== 0 || line.creditCents !== 0);
  if (cleaned.length === 0) {
    return ledger;
  }
  assertBalanced(cleaned, memo);
  const entry: JournalEntry = {
    id: `j${ledger.nextJournal}`,
    day,
    memo,
    causeId,
    lines: cleaned,
  };
  return {
    journals: [...ledger.journals, entry],
    nextJournal: ledger.nextJournal + 1,
  };
}

export function debit(account: AccountId, cents: number): JournalLine {
  if (cents < 0) {
    return { account, debitCents: 0, creditCents: -cents };
  }
  return { account, debitCents: cents, creditCents: 0 };
}

export function credit(account: AccountId, cents: number): JournalLine {
  if (cents < 0) {
    return { account, debitCents: -cents, creditCents: 0 };
  }
  return { account, debitCents: 0, creditCents: cents };
}

export function balances(ledger: LedgerState): Record<AccountId, number> {
  const result = {} as Record<AccountId, number>;
  for (const account of ACCOUNT_IDS) {
    result[account] = 0;
  }
  for (const journal of ledger.journals) {
    for (const line of journal.lines) {
      result[line.account] += line.debitCents - line.creditCents;
    }
  }
  return result;
}

export function signedBalance(account: AccountId, debitMinusCredit: number): number {
  const signed = CREDIT_NORMAL.has(account) ? -debitMinusCredit : debitMinusCredit;
  return signed === 0 ? 0 : signed;
}

export function trialBalanceTotals(ledger: LedgerState): { debitCents: number; creditCents: number } {
  const bals = balances(ledger);
  let debitCents = 0;
  let creditCents = 0;
  for (const account of ACCOUNT_IDS) {
    const value = bals[account];
    if (value > 0) {
      debitCents += value;
    } else if (value < 0) {
      creditCents += -value;
    }
  }
  return { debitCents, creditCents };
}

export function journalImbalance(entry: JournalEntry): number {
  let debitCents = 0;
  let creditCents = 0;
  for (const line of entry.lines) {
    debitCents += line.debitCents;
    creditCents += line.creditCents;
  }
  return debitCents - creditCents;
}

function assertBalanced(lines: readonly JournalLine[], memo: string): void {
  let debitCents = 0;
  let creditCents = 0;
  for (const line of lines) {
    if (line.debitCents < 0 || line.creditCents < 0) {
      throw new Error(`Negative journal amount in ${memo}`);
    }
    if (line.debitCents > 0 && line.creditCents > 0) {
      throw new Error(`Two-sided journal line in ${memo}`);
    }
    debitCents += line.debitCents;
    creditCents += line.creditCents;
  }
  if (debitCents !== creditCents) {
    throw new Error(`Unbalanced journal ${memo}: ${debitCents} vs ${creditCents}`);
  }
}
