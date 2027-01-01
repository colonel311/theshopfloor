import type { SimState } from "./types";

export const MONTH_PNL_HISTORY_LIMIT = 13;

export function fiscalYearIndex(monthIndex: number): number {
  return Math.floor(monthIndex / 12);
}

export function fiscalYearNumber(monthIndex: number): number {
  return fiscalYearIndex(monthIndex) + 1;
}

export function displayMonthNumber(monthIndex: number): number {
  return monthIndex + 1;
}

/** True after period close until the player continues to the next month. */
export function isMonthReviewPending(state: SimState): boolean {
  return state.monthClose !== null;
}

export function isFiscalYearEndMonth(monthIndex: number): boolean {
  return (monthIndex + 1) % 12 === 0;
}