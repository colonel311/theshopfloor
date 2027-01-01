import {
  ACCOUNT_IDS,
  assertBalanced,
  assertCentBalanced,
  balances,
  centPreservingLegs,
  journalCentBalances,
} from "./ledger";
import { asUnits } from "./money";
import type { JournalEntry, JournalLine, LedgerState } from "./types";

/** Current month plus twelve prior closed months keep full journal detail. */
export const LEDGER_DETAIL_MONTHS = 13;

export const COMPACT_LEDGER_MEMO = "Opening balances (summarized ledger)";
export const COMPACT_LEDGER_CAUSE = "ledger-compact";

export function daysPerCalendarMonth(weeksPerMonth: number, daysPerWeek: number): number {
  return weeksPerMonth * daysPerWeek;
}

export function firstDayOfMonth(monthIndex: number, daysPerMonth: number): number {
  return monthIndex * daysPerMonth + 1;
}

function openingLinesFromLedger(ledger: LedgerState): JournalLine[] {
  const bals = balances(ledger);
  const cents = journalCentBalances(ledger);
  const lines: JournalLine[] = [];
  for (const account of ACCOUNT_IDS) {
    const raw = bals[account];
    const centNet = cents[account] ?? 0;
    if (raw === asUnits(0) && centNet === 0) {
      continue;
    }
    for (const line of centPreservingLegs(account, raw, centNet)) {
      lines.push(line);
    }
  }
  assertBalanced(lines, COMPACT_LEDGER_MEMO);
  assertCentBalanced(lines, COMPACT_LEDGER_MEMO);
  return lines;
}

export function ledgerBalancesFingerprint(ledger: LedgerState): string {
  const bals = balances(ledger);
  const cents = journalCentBalances(ledger);
  const parts: string[] = [];
  for (const account of ACCOUNT_IDS) {
    parts.push(`${account}:${bals[account]}:${cents[account] ?? 0}`);
  }
  return parts.join("|");
}

/**
 * Drop journal detail older than the retention window; replace with one summarized
 * opening entry. Trial balance and account balances unchanged.
 */
export function compactLedgerAfterMonthClose(
  ledger: LedgerState,
  monthIndex: number,
  daysPerMonth: number,
): LedgerState {
  const oldestDetailMonth = monthIndex - (LEDGER_DETAIL_MONTHS - 1);
  if (oldestDetailMonth <= 0) {
    return ledger;
  }
  const cutoffDay = firstDayOfMonth(oldestDetailMonth, daysPerMonth);
  const beforeFingerprint = ledgerBalancesFingerprint(ledger);
  const prefix = ledger.journals.filter((journal: JournalEntry) => journal.day < cutoffDay);
  const kept = ledger.journals.filter((journal: JournalEntry) => journal.day >= cutoffDay);
  if (prefix.length === 0) {
    return ledger;
  }
  const prefixLedger: LedgerState = { journals: prefix, nextJournal: 1 };
  const compactLines = openingLinesFromLedger(prefixLedger);
  const compactEntry = {
    id: `j${ledger.nextJournal}`,
    day: cutoffDay,
    memo: COMPACT_LEDGER_MEMO,
    causeId: COMPACT_LEDGER_CAUSE,
    lines: compactLines,
  };
  const compacted: LedgerState = {
    journals: [compactEntry, ...kept],
    nextJournal: ledger.nextJournal + 1,
  };
  const afterFingerprint = ledgerBalancesFingerprint(compacted);
  if (beforeFingerprint !== afterFingerprint) {
    throw new Error("Ledger compaction changed account balances");
  }
  return compacted;
}