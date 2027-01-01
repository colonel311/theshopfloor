import type { PackagingResponseId } from "../src/data/events";
import type { SimRandomness } from "../src/sim/types";
import {
  advanceDay,
  applyWeekPlan,
  assertBridgeTies,
  assertLedgerTies,
  assertWeekCloseCashIdentity,
  createSim,
  defaultWeekPlan,
  setPackagingResponse,
  type SimState,
} from "../src/sim";
import { journalCentDrift } from "../src/sim/ledger";
import { setQualityReturnsResponse } from "../src/sim/qualityReturns";
import { setSecondKitResponse } from "../src/sim/secondKit";
import {
  applyBadPackagingPolicy,
  applyGoodPackagingPolicy,
  type PackagingMonthOptions,
  type PackagingPolicyKind,
} from "./playabilityPackagingHarness";
import {
  commitPendingCrewAtRunWeek,
  commitPendingOvertimeAtRunWeek,
  crewAssignmentComplete,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
} from "../src/sim/player";

export interface LedgerIdentityMonthOptions extends PackagingMonthOptions {
  readonly randomness?: SimRandomness;
}

function planWeekStart(state: SimState): SimState {
  const plan = defaultWeekPlan(state);
  return applyWeekPlan(state, { makeTarget: plan.makeTarget });
}

function applyWeekPolicy(
  state: SimState,
  response: PackagingResponseId,
  policy: PackagingPolicyKind,
  weekPolicy: PackagingMonthOptions["weekPolicy"],
): SimState {
  if (weekPolicy) {
    return weekPolicy(state.clock.weekIndex, state);
  }
  if (policy === "good") {
    return applyGoodPackagingPolicy(state, response);
  }
  return applyBadPackagingPolicy(state, response, true);
}

function commitWeekPlan(state: SimState): SimState {
  let next = state;
  if (!crewAssignmentComplete(next)) {
    next = setPendingCrewAtMold(next, 3);
  }
  next = commitPendingCrewAtRunWeek(next);
  if (next.pendingOvertime.weeks > 0) {
    next = commitPendingOvertimeAtRunWeek(next);
  }
  return next;
}

function weekJustClosed(prev: SimState, state: SimState): boolean {
  const dppw = prev.industry.calendar.daysPerWeek;
  return prev.clock.dayIndex === dppw - 1 && state.clock.dayIndex === 0;
}

export function simulatePackagingMonthWithLedgerIdentity(
  options: LedgerIdentityMonthOptions,
): SimState {
  const { seed, response, policy, weekPolicy, randomness = "rolled" } = options;
  let state: SimState = { ...createSim(seed, "schedule-true"), randomness };
  const days =
    state.industry.calendar.weeksPerMonth * state.industry.calendar.daysPerWeek;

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
      state = applyWeekPolicy(state, response, policy, weekPolicy);
      state = commitWeekPlan(state);
    }
    const beforeDay = state;
    state = advanceDay(state);
    assertLedgerTies(state);
    assertJournalsCentBalanced(state);
    if (state.monthClose) {
      assertBridgeTies(state);
    } else if (weekJustClosed(beforeDay, state)) {
      assertWeekCloseCashIdentity(state);
    }
  }
  expectFinished(state);
  return state;
}

function assertJournalsCentBalanced(state: SimState): void {
  for (const journal of state.ledger.journals) {
    if (journalCentDrift(journal) !== 0) {
      throw new Error(`Journal ${journal.memo} is not cent-balanced`);
    }
  }
}

function expectFinished(state: SimState): void {
  if (!state.finished || !state.monthClose) {
    throw new Error("Month did not close");
  }
}

/** Seeded fuzz helper: same recurrence as sim RNG, independent stream. */
export function fuzz01(seed: number, step: number): number {
  let value = (seed + step * 0x9e3779b9) | 0;
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return ((value ^ (value >>> 16)) >>> 0) / 0xffffffff;
}

export function simulateFuzzMonth(seed: number, options?: { readonly assertBridge?: boolean }): SimState {
  const assertBridgeAtClose = options?.assertBridge ?? true;
  let state: SimState = {
    ...createSim(seed, "schedule-true", undefined, {
      applyHeadlessStrategyCrew: true,
      autoEventDefaults: true,
    }),
    randomness: "rolled",
  };
  const days =
    state.industry.calendar.weeksPerMonth * state.industry.calendar.daysPerWeek;
  let step = 0;

  for (let day = 0; day < days; day += 1) {
    if (state.clock.dayIndex === 0) {
      state = planWeekStart(state);
      const headcount = state.crew.headcount;
      const atMold = 1 + Math.floor(fuzz01(seed, step++) * (headcount - 1));
      state = setPendingCrewAtMold(state, atMold);
      const otWeeks = Math.floor(fuzz01(seed, step++) * 4);
      if (otWeeks > 0) {
        const minutes = 30 + Math.floor(fuzz01(seed, step++) * 180);
        state = setPendingOvertimeWeeks(state, otWeeks, minutes);
      }
      const due = state.weekDue;
      const targetFloor = Math.max(1, Math.floor(due * 0.55));
      const targetCeil = Math.max(targetFloor, due + 50);
      const makeTarget = Math.min(
        targetCeil,
        targetFloor +
          Math.floor(fuzz01(seed, step++) * (targetCeil - targetFloor + 1)),
      );
      const refillGrams = Math.floor(fuzz01(seed, step++) * 4000);
      state = applyWeekPlan(state, { makeTarget, materialRefillGrams: refillGrams });
      if (state.packaging.arrived && state.packaging.response === null) {
        const pick = Math.floor(fuzz01(seed, step++) * 3);
        const responses: PackagingResponseId[] = [
          "dedicated-pack",
          "outsource-pack",
          "inline-pack",
        ];
        state = setPackagingResponse(state, responses[pick]!);
      }
      if (state.secondKit.arrived && state.secondKit.response === null) {
        state =
          fuzz01(seed, step++) < 0.5
            ? setSecondKitResponse(state, "decline-premium")
            : setSecondKitResponse(state, "long-runs");
      }
      if (state.qualityReturns.arrived && state.qualityReturns.response === null) {
        state =
          fuzz01(seed, step++) < 0.5
            ? setQualityReturnsResponse(state, "rework-loop")
            : setQualityReturnsResponse(state, "scrap-fast");
      }
      state = commitWeekPlan(state);
    }
    const beforeDay = state;
    state = advanceDay(state);
    assertLedgerTies(state);
    assertJournalsCentBalanced(state);
    if (state.monthClose) {
      if (assertBridgeAtClose) {
        assertBridgeTies(state);
      }
    } else if (weekJustClosed(beforeDay, state)) {
      assertWeekCloseCashIdentity(state);
    }
  }
  expectFinished(state);
  return state;
}