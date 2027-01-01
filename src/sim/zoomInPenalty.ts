import { asCents, type Cents } from "./money";
import type { SimState } from "./types";

/** Regular hours per floor day for shift-lead weekly pay (matches day timeline regular rows). */
const REGULAR_HOURS_PER_DAY = 8;

/** Patrick 2027-01-01 — severance = weekly pay × (2 + tenure months), cap 26 weeks. */
export const SEVERANCE_BASE_WEEKS = 2 as const;
export const SEVERANCE_MAX_WEEKS = 26 as const;

/** One shift lead FTE — industry regular week at standard labor rate. */
export function shiftLeadWeeklyPayCents(state: SimState): Cents {
  const hoursPerWeek = state.industry.calendar.daysPerWeek * REGULAR_HOURS_PER_DAY;
  return asCents(hoursPerWeek * state.industry.standards.laborRateCentsPerHour);
}

/** Full game months since hire; one game month = one year of service. */
export function shiftLeadTenureMonths(state: SimState): number {
  const hiredMonth = state.zoomProgress.shiftLeadHiredMonthIndex;
  if (hiredMonth === null) {
    return 0;
  }
  return Math.max(0, state.clock.monthIndex - hiredMonth);
}

export function severanceWeeksForTenure(tenureMonths: number): number {
  const months = Math.max(0, tenureMonths);
  return Math.min(SEVERANCE_MAX_WEEKS, SEVERANCE_BASE_WEEKS + months);
}

/** Zoom-in severance cash — integer cents, no equity plug. */
export function zoomInSeveranceCents(state: SimState): Cents {
  const weeks = severanceWeeksForTenure(shiftLeadTenureMonths(state));
  return asCents(weeks * shiftLeadWeeklyPayCents(state));
}

/** @deprecated Use `zoomInSeveranceCents` — kept for call sites during v0.6. */
export function zoomInCashPenaltyCents(state: SimState): Cents {
  return zoomInSeveranceCents(state);
}

/** @deprecated Severance replaced flat fee. */
export const ZOOM_IN_CASH_PENALTY_CENTS = 0 as const;