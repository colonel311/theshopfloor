import { asUnits, type Units } from "./money";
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
  "salesReturns",
  "returnedGoodsInventory",
  "qualityScrapLoss",
  "cogs",
  "materialPriceVariance",
  "materialUsageVariance",
  "laborRateVariance",
  "laborEfficiencyVariance",
  "variableOhSpendingVariance",
  "variableOhEfficiencyVariance",
  "fixedOhSpendingVariance",
  "fixedOhVolumeVariance",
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
  const cleaned = lines.filter((line) => line.debitUnits !== 0 || line.creditUnits !== 0);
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

export function debit(account: AccountId, units: Units): JournalLine {
  const amount = units;
  if (amount < 0) {
    return { account, debitUnits: asUnits(0), creditUnits: asUnits(-amount) };
  }
  return { account, debitUnits: amount, creditUnits: asUnits(0) };
}

export function credit(account: AccountId, units: Units): JournalLine {
  const amount = units;
  if (amount < 0) {
    return { account, debitUnits: asUnits(-amount), creditUnits: asUnits(0) };
  }
  return { account, debitUnits: asUnits(0), creditUnits: amount };
}

export function balances(ledger: LedgerState): Record<AccountId, Units> {
  const result = {} as Record<AccountId, Units>;
  for (const account of ACCOUNT_IDS) {
    result[account] = asUnits(0);
  }
  for (const journal of ledger.journals) {
    for (const line of journal.lines) {
      result[line.account] = asUnits(result[line.account] + line.debitUnits - line.creditUnits);
    }
  }
  return result;
}

export function signedBalance(account: AccountId, debitMinusCredit: Units): Units {
  const signed = CREDIT_NORMAL.has(account) ? -debitMinusCredit : debitMinusCredit;
  return asUnits(signed === 0 ? 0 : signed);
}

export function trialBalanceTotals(ledger: LedgerState): { debitUnits: Units; creditUnits: Units } {
  const bals = balances(ledger);
  let debitUnits = 0;
  let creditUnits = 0;
  for (const account of ACCOUNT_IDS) {
    const value = bals[account];
    if (value > 0) {
      debitUnits += value;
    } else if (value < 0) {
      creditUnits += -value;
    }
  }
  return { debitUnits: asUnits(debitUnits), creditUnits: asUnits(creditUnits) };
}

export function journalImbalance(entry: JournalEntry): Units {
  let debitUnits = 0;
  let creditUnits = 0;
  for (const line of entry.lines) {
    debitUnits += line.debitUnits;
    creditUnits += line.creditUnits;
  }
  return asUnits(debitUnits - creditUnits);
}

function assertBalanced(lines: readonly JournalLine[], memo: string): void {
  let debitUnits = 0;
  let creditUnits = 0;
  for (const line of lines) {
    if (line.debitUnits < 0 || line.creditUnits < 0) {
      throw new Error(`Negative journal amount in ${memo}`);
    }
    if (line.debitUnits > 0 && line.creditUnits > 0) {
      throw new Error(`Two-sided journal line in ${memo}`);
    }
    debitUnits += line.debitUnits;
    creditUnits += line.creditUnits;
  }
  if (debitUnits !== creditUnits) {
    throw new Error(`Unbalanced journal ${memo}: ${debitUnits} vs ${creditUnits}`);
  }
}
