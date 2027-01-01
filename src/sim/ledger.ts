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
  const centered = centBalanceLines(cleaned, memo);
  assertBalanced(centered, memo);
  assertCentBalanced(centered, memo);
  const entry: JournalEntry = {
    id: `j${ledger.nextJournal}`,
    day,
    memo,
    causeId,
    lines: centered,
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

const SPLIT_ACCOUNT_ORDER: readonly AccountId[] = [
  "materialUsageVariance",
  "materialPriceVariance",
  "laborEfficiencyVariance",
  "laborRateVariance",
  "variableOhSpendingVariance",
  "variableOhEfficiencyVariance",
  "fixedOhSpendingVariance",
  "fixedOhVolumeVariance",
  "cogs",
  "laborApplied",
  "variableOhApplied",
  "fixedOhAbsorbed",
  "qualityScrapLoss",
  "rentExpense",
  "otherOperatingExpense",
  "revenue",
  "salesReturns",
  "retainedEarnings",
  "equity",
  "accruedPayroll",
  "fixedOhControl",
];

function lineUnits(line: JournalLine): Units {
  return line.debitUnits > 0 ? line.debitUnits : line.creditUnits;
}

function splitLine(line: JournalLine, piece: Units): JournalLine[] {
  const total = lineUnits(line);
  const rest = asUnits(total - piece);
  if (line.debitUnits > 0) {
    return [debit(line.account, piece), debit(line.account, rest)];
  }
  return [credit(line.account, piece), credit(line.account, rest)];
}

function replaceLine(lines: readonly JournalLine[], index: number, replacement: readonly JournalLine[]): JournalLine[] {
  return [...lines.slice(0, index), ...replacement, ...lines.slice(index + 1)];
}

/**
 * Keep unit totals. Split one line so rounded line cents balance.
 * Prefer variance accounts so leftover rounding stays on the variance that owns it.
 */
function centBalanceLines(lines: readonly JournalLine[], memo: string): JournalLine[] {
  let current = [...lines];
  for (let guard = 0; guard < 4; guard += 1) {
    const drift = journalCentDrift({ id: "", day: 0, memo, causeId: "", lines: current });
    if (drift === 0) {
      return current;
    }
    const next = splitOnceToFixDrift(current, drift);
    if (!next) {
      throw new Error(`Journal ${memo} cent drift ${drift} cannot be split-balanced`);
    }
    current = next;
  }
  throw new Error(`Journal ${memo} still cent-unbalanced after splits`);
}

function splitOnceToFixDrift(lines: readonly JournalLine[], drift: number): JournalLine[] | null {
  const order = [...lines.keys()].sort((left, right) => {
    const leftRank = SPLIT_ACCOUNT_ORDER.indexOf(lines[left]!.account);
    const rightRank = SPLIT_ACCOUNT_ORDER.indexOf(lines[right]!.account);
    if (leftRank < 0 && rightRank < 0) {
      return 0;
    }
    if (leftRank < 0) {
      return 1;
    }
    if (rightRank < 0) {
      return -1;
    }
    return leftRank - rightRank;
  });
  for (const index of order) {
    const line = lines[index]!;
    if (!SPLIT_ACCOUNT_ORDER.includes(line.account)) {
      continue;
    }
    const units = lineUnits(line);
    if (units < 2) {
      continue;
    }
    const limit = Math.min(units - 1, 200);
    for (let piece = 1; piece <= limit; piece += 1) {
      for (const candidate of [piece, units - piece]) {
        if (candidate <= 0 || candidate >= units) {
          continue;
        }
        const trial = replaceLine(lines, index, splitLine(line, asUnits(candidate)));
        if (journalCentDrift({ id: "", day: 0, memo: "", causeId: "", lines: trial }) === 0) {
          return trial;
        }
      }
    }
  }
  void drift;
  return null;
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
