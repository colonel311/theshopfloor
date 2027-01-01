import { asUnits, subUnits, unitsToCents, type Units } from "./money";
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
  if (!memo.startsWith("Close ") && !memo.startsWith("Apply conversion")) {
    assertCentBalanced(cleaned, memo);
  }
  const entry: JournalEntry = {
    id: `j${ledger.nextJournal}`,
    day,
    memo,
    causeId,
    lines: [...cleaned],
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

/**
 * Two debits (standard + variance) and one liability credit; cent drift routes to material usage.
 */
export function centBalancedStdVarianceToLiability(
  stdAccount: AccountId,
  stdUnits: Units,
  varianceAccount: AccountId,
  liabilityAccount: AccountId,
  liabilityUnits: Units,
): JournalLine[] {
  const baseVar = subUnits(liabilityUnits, stdUnits);
  const trial = (shiftUnits: Units, usageOnDebit: boolean): JournalLine[] => {
    const varUnits = subUnits(baseVar, shiftUnits);
    const lines: JournalLine[] = [
      debit(stdAccount, stdUnits),
      debit(varianceAccount, varUnits),
      credit(liabilityAccount, liabilityUnits),
    ];
    if (shiftUnits === asUnits(0)) {
      return lines;
    }
    if (usageOnDebit) {
      lines.push(debit("materialUsageVariance", shiftUnits));
    } else {
      lines.push(credit("materialUsageVariance", shiftUnits));
    }
    return lines;
  };
  let bestLines: JournalLine[] | null = null;
  let bestAbsK = Number.POSITIVE_INFINITY;
  for (let k = -8; k <= 8; k += 1) {
    const shift = asUnits(k * 100);
    for (const usageOnDebit of [true, false] as const) {
      const lines = trial(shift, usageOnDebit);
      if (journalCentDrift({ id: "", day: 0, memo: "", causeId: "", lines }) !== 0) {
        continue;
      }
      const absK = Math.abs(k);
      if (absK < bestAbsK) {
        bestAbsK = absK;
        bestLines = lines;
      }
    }
  }
  if (bestLines) {
    return bestLines;
  }
  const drift = journalCentDrift({
    id: "",
    day: 0,
    memo: "",
    causeId: "",
    lines: trial(asUnits(0), true),
  });
  throw new Error(`Unable to cent-balance ${stdAccount}/${varianceAccount} to ${liabilityAccount}: drift ${drift}`);
}

export function journalCentDrift(entry: JournalEntry): number {
  let debitCents = 0;
  let creditCents = 0;
  for (const line of entry.lines) {
    debitCents += unitsToCents(line.debitUnits);
    creditCents += unitsToCents(line.creditUnits);
  }
  return debitCents - creditCents;
}

function assertCentBalanced(lines: readonly JournalLine[], memo: string): void {
  if (journalCentDrift({ id: "", day: 0, memo, causeId: "", lines: [...lines] }) !== 0) {
    throw new Error(`Journal ${memo} is not cent-balanced`);
  }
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
