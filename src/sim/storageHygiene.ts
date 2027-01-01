import { trimDecisionLogAfterMonthClose } from "./decisionLog";
import { compactLedgerAfterMonthClose, daysPerCalendarMonth } from "./ledgerCompaction";
import type { Invoice, SimState } from "./types";

function pruneSettled<T extends Invoice>(invoices: readonly T[]): readonly T[] {
  return invoices.filter((invoice) => invoice.remainingCents > 0);
}

export function applyStorageHygieneAfterMonthClose(state: SimState): SimState {
  const daysPerMonth = daysPerCalendarMonth(
    state.industry.calendar.weeksPerMonth,
    state.industry.calendar.daysPerWeek,
  );
  let next = state;
  next = {
    ...next,
    ledger: compactLedgerAfterMonthClose(next.ledger, next.clock.monthIndex, daysPerMonth),
    receivables: pruneSettled(next.receivables),
    payables: pruneSettled(next.payables),
  };
  next = trimDecisionLogAfterMonthClose(next);
  return next;
}