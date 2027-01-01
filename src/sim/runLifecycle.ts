import { isFiscalYearEndMonth } from "./calendar";
import type { RunEnd, RunEndReason, SimState } from "./types";

export type { RunEnd, RunEndReason };

/**
 * v0.9d hook — called after month-end close. Insolvency ends the run with a dignified summary.
 * This slice always returns null.
 */
export function evaluateRunEndAtMonthClose(_state: SimState): RunEndReason | null {
  return null;
}

/**
 * v0.9c hook — fiscal year-end when player has Year/Company zoom and a good year close.
 * Offers sell / continue / prestige (multi-industry v2.0). This slice always returns null.
 */
export function evaluateRunEndAtFiscalYearClose(state: SimState): RunEndReason | null {
  if (!isFiscalYearEndMonth(state.clock.monthIndex)) {
    return null;
  }
  void state;
  return null;
}

/** True while the player can still advance months (no roadmap ending yet). */
export function isRunActive(state: SimState): boolean {
  return state.runEnd === null;
}

export function resolveRunEndAfterClose(state: SimState): RunEnd {
  if (state.runEnd !== null) {
    return state.runEnd;
  }
  const insolvent = evaluateRunEndAtMonthClose(state);
  if (insolvent) {
    return insolvent;
  }
  const exit = evaluateRunEndAtFiscalYearClose(state);
  if (exit) {
    return exit;
  }
  return null;
}