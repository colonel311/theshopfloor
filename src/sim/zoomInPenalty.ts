import { asCents, type Cents } from "./money";
import type { SimState } from "./types";

/** Regular hours per floor day for shift-lead weekly pay (matches day timeline regular rows). */
const REGULAR_HOURS_PER_DAY = 8;

/** Patrick 2027-01-01 — severance = weekly pay × (2 + tenure months), cap 26 weeks. */
export const SEVERANCE_BASE_WEEKS = 2 as const;
export const SEVERANCE_MAX_WEEKS = 26 as const;

export function gameDaysPerMonth(state: SimState): number {
  return state.industry.calendar.weeksPerMonth * state.industry.calendar.daysPerWeek;
}

/** One shift lead FTE — industry regular week at standard labor rate. */
export function shiftLeadWeeklyPayCents(state: SimState): Cents {
  const hoursPerWeek = state.industry.calendar.daysPerWeek * REGULAR_HOURS_PER_DAY;
  return asCents(hoursPerWeek * state.industry.standards.laborRateCentsPerHour);
}

/** Full game months of service from hire sim-day through today (partial months do not count). */
export function shiftLeadTenureMonths(state: SimState): number {
  const hiredDay = state.zoomProgress.shiftLeadHiredDayNumber;
  if (hiredDay === null) {
    return 0;
  }
  const elapsedDays = Math.max(0, state.clock.dayNumber - hiredDay);
  const daysPerMonth = gameDaysPerMonth(state);
  if (daysPerMonth <= 0) {
    return 0;
  }
  return Math.floor(elapsedDays / daysPerMonth);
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