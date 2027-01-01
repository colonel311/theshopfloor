import { asUnits, unitsToCents, type Units } from "./money";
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

/** Net credit units posted to an account on Apply conversion journals only. */
export function appliedUnitsFromConversionJournals(ledger: LedgerState, account: AccountId): Units {
  let units = 0;
  for (const journal of ledger.journals) {
    if (!journal.memo.startsWith("Apply conversion")) {
      continue;
    }
    for (const line of journal.lines) {
      if (line.account === account) {
        units += line.creditUnits - line.debitUnits;
      }
    }
  }
  return asUnits(units);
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
  assertCentBalanced(cleaned, memo);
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

/** Only these accounts may receive a rounding residual. Equity is never on this list. */
export const ROUNDING_RESIDUAL_ACCOUNTS: readonly AccountId[] = [
  "materialPriceVariance",
  "materialUsageVariance",
  "laborRateVariance",
  "laborEfficiencyVariance",
  "variableOhSpendingVariance",
  "variableOhEfficiencyVariance",
  "fixedOhSpendingVariance",
  "fixedOhVolumeVariance",
];

export function assertRoundingResidualAccount(account: AccountId): void {
  if (!ROUNDING_RESIDUAL_ACCOUNTS.includes(account)) {
    throw new Error(`Rounding residual cannot post to ${account}`);
  }
}

const ZERO_CENT_UNIT_LIMIT = 49;

function pushDelta(lines: JournalLine[], account: AccountId, debitMinusCreditUnits: number): void {
  if (debitMinusCreditUnits > 0) {
    lines.push(debit(account, asUnits(debitMinusCreditUnits)));
  } else if (debitMinusCreditUnits < 0) {
    lines.push(credit(account, asUnits(-debitMinusCreditUnits)));
  }
}

/** Post a unit delta whose journal cents equal the given cent delta. Remainder units stay under half a cent. */
export function centPreservingLegs(
  account: AccountId,
  debitMinusCreditUnits: number,
  debitMinusCreditCents: number,
): JournalLine[] {
  const lines: JournalLine[] = [];
  const wholeUnits = debitMinusCreditCents * 100;
  pushDelta(lines, account, wholeUnits);
  let remainder = debitMinusCreditUnits - wholeUnits;
  while (remainder !== 0) {
    const step =
      remainder > 0
        ? Math.min(remainder, ZERO_CENT_UNIT_LIMIT)
        : Math.max(remainder, -ZERO_CENT_UNIT_LIMIT);
    pushDelta(lines, account, step);
    remainder -= step;
  }
  return lines;
}

export function journalCentBalances(ledger: LedgerState): Record<AccountId, number> {
  const result = {} as Record<AccountId, number>;
  for (const account of ACCOUNT_IDS) {
    result[account] = 0;
  }
  for (const journal of ledger.journals) {
    for (const line of journal.lines) {
      result[line.account] += unitsToCents(line.debitUnits) - unitsToCents(line.creditUnits);
    }
  }
  return result;
}

export function signedJournalCents(account: AccountId, debitMinusCreditCents: number): number {
  const signed = CREDIT_NORMAL.has(account) ? -debitMinusCreditCents : debitMinusCreditCents;
  return signed === 0 ? 0 : signed;
}

/** Cent drift a rounding residual may clear in one journal entry. */
export const MAX_ROUNDING_RESIDUAL_CENT_DRIFT = 99;

export function centBalanceWithVarianceResidual(
  lines: JournalLine[],
  variance: AccountId,
): JournalLine[] {
  const drift = journalCentDrift({ id: "", day: 0, memo: "", causeId: "", lines: [...lines] });
  if (drift === 0) {
    return lines;
  }
  if (Math.abs(drift) > MAX_ROUNDING_RESIDUAL_CENT_DRIFT) {
    throw new Error(`Rounding residual drift ${drift} exceeds cap on ${variance}`);
  }
  assertRoundingResidualAccount(variance);
  for (const sign of drift > 0 ? [1, -1] : [-1, 1]) {
    for (let piece = 1; piece <= MAX_ROUNDING_RESIDUAL_CENT_DRIFT; piece += 1) {
      const line = sign > 0 ? debit(variance, asUnits(piece)) : credit(variance, asUnits(piece));
      const trial = [...lines, line];
      if (journalCentDrift({ id: "", day: 0, memo: "", causeId: "", lines: trial }) === 0) {
        return trial;
      }
    }
  }
  throw new Error(`Journal could not cent-balance on ${variance}: drift ${drift}`);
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
