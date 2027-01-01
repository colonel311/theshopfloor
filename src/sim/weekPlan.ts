import { isMonthReviewPending } from "./calendar";
import { dailyPackCapacity } from "./events";
import type { SimState, WeekPlan } from "./types";

function dailyMoldCapacityKits(state: SimState): number {
  const regularMachine = Math.floor(
    state.industry.calendar.regularMinutesPerDay * state.crew.availability,
  );
  const cycle = Math.max(1, Math.round(state.industry.cycleMinutes / state.weekPlan.pace));
  return Math.floor(regularMachine / cycle);
}

export const WEEK_MAKE_SHORTFALL_THRESHOLD = 0.6;

export class WeekPlanLockedError extends Error {
  constructor() {
    super("Week plan is locked until next week");
    this.name = "WeekPlanLockedError";
  }
}

function dailyThroughputCapKits(state: SimState): number {
  const mold = dailyMoldCapacityKits(state);
  const pack = dailyPackCapacity(state);
  if (pack >= Number.MAX_SAFE_INTEGER / 2) {
    return mold;
  }
  return Math.min(mold, pack);
}

export function estimateWeeklyMakeKits(state: SimState, makeTarget: WeekPlan["makeTarget"]): number {
  const days = state.industry.calendar.daysPerWeek;
  if (makeTarget === "capacity") {
    return dailyThroughputCapKits(state) * days;
  }
  return Math.max(0, makeTarget);
}

export interface MakeTargetShortfall {
  readonly expectedKits: number;
  readonly weekNeed: number;
  readonly shortfallKits: number;
}

export function makeTargetShortfallWarning(
  state: SimState,
  makeTarget: WeekPlan["makeTarget"],
): MakeTargetShortfall | null {
  const weekNeed = state.weekDue;
  if (weekNeed <= 0) {
    return null;
  }
  const expectedKits = estimateWeeklyMakeKits(state, makeTarget);
  const threshold = Math.floor(weekNeed * WEEK_MAKE_SHORTFALL_THRESHOLD);
  if (expectedKits >= threshold) {
    return null;
  }
  return {
    expectedKits,
    weekNeed,
    shortfallKits: Math.max(0, weekNeed - expectedKits),
  };
}

/** Week plan commits only before the first day of the week runs (planning-time agency). */
export function isWeekPlanLocked(state: SimState): boolean {
  return state.clock.dayIndex > 0;
}

export function assertWeekPlanEditable(state: SimState): void {
  if (isMonthReviewPending(state)) {
    return;
  }
  if (isWeekPlanLocked(state)) {
    throw new WeekPlanLockedError();
  }
}