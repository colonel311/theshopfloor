import type { PackagingResponseId } from "../src/data/events";
import { miniaturesIndustry } from "../src/data/miniatures";
import {
  advanceDay,
  applyWeekPlan,
  createSim,
  defaultWeekPlan,
  setPackagingResponse,
  type SimState,
} from "../src/sim";
import {
  commitPendingCrewAtRunWeek,
  commitPendingOvertimeAtRunWeek,
  crewAssignmentComplete,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
} from "../src/sim/player";

export const PACKAGING_RESPONSES: readonly PackagingResponseId[] = [
  "dedicated-pack",
  "outsource-pack",
  "inline-pack",
];

export type PackagingPolicyKind = "good" | "bad";

function planWeekStart(state: SimState): SimState {
  const plan = defaultWeekPlan(state);
  return applyWeekPlan(state, { makeTarget: plan.makeTarget });
}

export function applyGoodPackagingPolicy(
  state: SimState,
  response: PackagingResponseId,
): SimState {
  if (response === "dedicated-pack") {
    if (state.clock.weekIndex === 1) {
      return setPendingOvertimeWeeks(state, 1, 120);
    }
    if (state.clock.weekIndex === 2) {
      return setPendingOvertimeWeeks(state, 2, 120);
    }
    if (state.clock.weekIndex === 3) {
      state = setPendingCrewAtMold(state, 3);
      return setPendingOvertimeWeeks(state, 1, 120);
    }
  }
  if (response === "inline-pack") {
    if (state.clock.weekIndex === 2 || state.clock.weekIndex === 3) {
      state = setPendingCrewAtMold(state, 3);
    }
    if (state.clock.weekIndex === 2) {
      return setPendingOvertimeWeeks(state, 1, 90);
    }
    if (state.clock.weekIndex === 3) {
      return setPendingOvertimeWeeks(state, 1, 150);
    }
  }
  if (response === "outsource-pack" && state.clock.weekIndex === 1) {
    return setPendingOvertimeWeeks(state, 1, 60);
  }
  return state;
}

export function applyBadPackagingPolicy(
  state: SimState,
  response: PackagingResponseId,
  throughWeek4 = false,
): SimState {
  if (state.clock.weekIndex < 2) {
    return state;
  }
  if (!throughWeek4 && state.clock.weekIndex !== 2) {
    return state;
  }
  if (response === "dedicated-pack") {
    return setPendingCrewAtMold(state, 2);
  }
  if (response === "inline-pack") {
    return setPendingCrewAtMold(state, 2);
  }
  const shortfallTarget = Math.max(1, Math.floor(state.weekDue * 0.72));
  return applyWeekPlan(state, { makeTarget: shortfallTarget });
}

export function countOvertimeCommits(state: SimState): number {
  return state.log.filter((entry) => entry.kind === "morale-overtime-commit").length;
}

export interface PackagingMonthOptions {
  readonly seed: number;
  readonly response: PackagingResponseId;
  readonly policy: PackagingPolicyKind;
  readonly weekPolicy?: (weekIndex: number, state: SimState) => SimState;
}

export function simulatePackagingMonth(options: PackagingMonthOptions): SimState {
  const { seed, response, policy, weekPolicy } = options;
  let state = createSim(seed, "schedule-true");
  const days = state.industry.calendar.weeksPerMonth * state.industry.calendar.daysPerWeek;
  for (let day = 0; day < days; day += 1) {
    if (
      state.clock.weekIndex === 2 &&
      state.clock.dayIndex === 0 &&
      state.packaging.arrived &&
      state.packaging.response === null
    ) {
      state = setPackagingResponse(state, response);
    }
    if (state.clock.dayIndex === 0) {
      state = planWeekStart(state);
      if (weekPolicy) {
        state = weekPolicy(state.clock.weekIndex, state);
      } else if (policy === "good") {
        state = applyGoodPackagingPolicy(state, response);
      } else {
        state = applyBadPackagingPolicy(state, response);
      }
      if (!crewAssignmentComplete(state)) {
        state = setPendingCrewAtMold(state, 3);
      }
      state = commitPendingCrewAtRunWeek(state);
      if (state.pendingOvertime.weeks > 0) {
        state = commitPendingOvertimeAtRunWeek(state);
      }
    }
    state = advanceDay(state);
  }
  return state;
}

export function starvationFloorCents(): number {
  return miniaturesIndustry.starvation.leanCashCents;
}