import { describe, expect, it } from "vitest";
import type { PackagingResponseId } from "../src/data/events";
import {
  advanceDay,
  applyWeekPlan,
  assertLedgerTies,
  createSim,
  defaultWeekPlan,
  setPackagingResponse,
  simulateMonth,
} from "../src/sim";
import {
  commitPendingCrewAtRunWeek,
  commitPendingOvertimeAtRunWeek,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
} from "../src/sim/player";
import { setQualityReturnsResponse } from "../src/sim/qualityReturns";
import { setSecondKitResponse } from "../src/sim/secondKit";
import { WeekPlanLockedError } from "../src/sim/weekPlan";

const PACKAGING_RESPONSES: readonly PackagingResponseId[] = [
  "dedicated-pack",
  "outsource-pack",
  "inline-pack",
];

function planWeekStart(state: ReturnType<typeof createSim>): ReturnType<typeof createSim> {
  const plan = defaultWeekPlan(state);
  return applyWeekPlan(state, { makeTarget: plan.makeTarget });
}

function reasonablePackagingPolicy(
  state: ReturnType<typeof createSim>,
  response: PackagingResponseId,
): ReturnType<typeof createSim> {
  if (response === "dedicated-pack") {
    if (state.clock.weekIndex === 1) {
      return setPendingOvertimeWeeks(state, 1, 120);
    }
    if (state.clock.weekIndex === 2) {
      return setPendingOvertimeWeeks(state, 2, 120);
    }
  }
  return state;
}

function badDedicatedPolicy(state: ReturnType<typeof createSim>): ReturnType<typeof createSim> {
  if (state.clock.weekIndex === 2) {
    return setPendingCrewAtMold(state, 2);
  }
  return state;
}

function simulateUiMonth(seed: number, response: PackagingResponseId, policy: "good" | "bad") {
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
      state =
        policy === "good"
          ? reasonablePackagingPolicy(state, response)
          : badDedicatedPolicy(state);
      state = commitPendingCrewAtRunWeek(state);
      if (state.pendingOvertime.weeks > 0) {
        state = commitPendingOvertimeAtRunWeek(state);
      }
    }
    state = advanceDay(state);
  }
  return state;
}

describe("playability packaging winnability", () => {
  it("event responses switch freely before Run week then lock", () => {
    let state = createSim(7, "schedule-true");
    for (let i = 0; i < 10; i += 1) {
      state = advanceDay(state);
    }
    expect(state.clock.weekIndex).toBe(2);
    expect(state.clock.dayIndex).toBe(0);
    const snap = setPackagingResponse(state, "outsource-pack");
    state = setPackagingResponse(snap, "inline-pack");
    state = setPackagingResponse(state, "outsource-pack");
    expect(state.packaging.response).toBe(snap.packaging.response);
    expect(state.pendingCrew).toEqual(snap.pendingCrew);

    state = advanceDay(state);
    expect(() => setPackagingResponse(state, "inline-pack")).toThrow(WeekPlanLockedError);
  });

  it("second and quality responses round-trip A→B→A before run week", () => {
    let state = createSim(7, "schedule-true");
    for (let i = 0; i < 15; i += 1) {
      state = advanceDay(state);
    }
    expect(state.clock.weekIndex).toBe(3);
    expect(state.clock.dayIndex).toBe(0);
    const a = setSecondKitResponse(state, "decline-premium");
    const b = setSecondKitResponse(a, "long-runs");
    const back = setSecondKitResponse(b, "decline-premium");
    expect(back.secondKit.response).toBe(a.secondKit.response);
    expect(back.weekPlan.batchKits).toBe(a.weekPlan.batchKits);

    const qa = setQualityReturnsResponse(back, "rework-loop");
    const qb = setQualityReturnsResponse(qa, "scrap-fast");
    const qback = setQualityReturnsResponse(qb, "rework-loop");
    expect(qback.qualityReturns.response).toBe(qa.qualityReturns.response);
  });

  for (const response of PACKAGING_RESPONSES) {
    for (const seed of [7, 21] as const) {
      it(`seed ${seed} ${response} good policy meets week 3 at ≥95% with month OP > 0`, () => {
        const month = simulateUiMonth(seed, response, "good");
        const w3 = month.weekResults[2];
        expect(w3.shippedKits / w3.dueKits).toBeGreaterThanOrEqual(0.95);
        expect(month.monthClose?.pnl.operatingProfitCents ?? 0).toBeGreaterThan(0);
        assertLedgerTies(month);
      });
    }
  }

  it("dedicated bad crew policy is weaker than good but not below 70% on week 3", () => {
    const good = simulateUiMonth(21, "dedicated-pack", "good");
    const bad = simulateUiMonth(21, "dedicated-pack", "bad");
    const goodRate = good.weekResults[2].shippedKits / good.weekResults[2].dueKits;
    const badRate = bad.weekResults[2].shippedKits / bad.weekResults[2].dueKits;
    expect(badRate).toBeGreaterThanOrEqual(0.7);
    expect(goodRate).toBeGreaterThan(badRate);
  });

  it("30-seed sweep ships full month schedule with reasonable dedicated policy", () => {
    const rates: number[] = [];
    for (let seed = 1; seed <= 30; seed += 1) {
      const month = simulateUiMonth(seed, "dedicated-pack", "good");
      rates.push(month.actuals.shippedKits);
      assertLedgerTies(month);
    }
    expect(rates.every((kits) => kits === 1730)).toBe(true);
  });

  it("headless schedule-true golden month ties ledger daily at close", () => {
    const month = simulateMonth(21, "schedule-true");
    assertLedgerTies(month);
    expect(month.actuals.shippedKits).toBe(1730);
  });
});