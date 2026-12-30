import { describe, expect, it } from "vitest";
import {
  advanceDay,
  assertLedgerTies,
  createSim,
  setPackagingResponse,
  simulateMonth,
} from "../src/sim";
import {
  applyBadPackagingPolicy,
  applyGoodPackagingPolicy,
  countOvertimeCommits,
  PACKAGING_RESPONSES,
  simulatePackagingMonth,
  starvationFloorCents,
} from "./playabilityPackagingHarness";
import { setQualityReturnsResponse } from "../src/sim/qualityReturns";
import { setSecondKitResponse } from "../src/sim/secondKit";
import { WeekPlanLockedError } from "../src/sim/weekPlan";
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
        const month = simulatePackagingMonth({ seed, response, policy: "good" });
        const w3 = month.weekResults[2];
        expect(w3.shippedKits / w3.dueKits).toBeGreaterThanOrEqual(0.95);
        expect(month.monthClose?.pnl.operatingProfitCents ?? 0).toBeGreaterThan(0);
        assertLedgerTies(month);
      });

      it(`seed ${seed} ${response} bad policy keeps week 3 ≥70% and recoverable month`, () => {
        const good = simulatePackagingMonth({ seed, response, policy: "good" });
        const bad = simulatePackagingMonth({ seed, response, policy: "bad" });
        const w3 = bad.weekResults[2];
        expect(w3.shippedKits / w3.dueKits).toBeGreaterThanOrEqual(0.7);
        const badOp = bad.monthClose?.pnl.operatingProfitCents ?? 0;
        const goodOp = good.monthClose?.pnl.operatingProfitCents ?? 0;
        expect(badOp).toBeLessThan(goodOp);
        expect(badOp > 0 || bad.cashCents > starvationFloorCents()).toBe(true);
      });
    }
  }

  for (const response of PACKAGING_RESPONSES) {
    it(`${response} good week 4 after bad week 3 beats staying bad on week 4 ship`, () => {
      const recovered = simulatePackagingMonth({
        seed: 21,
        response,
        policy: "good",
        weekPolicy: (weekIndex, state) => {
          if (weekIndex === 2) {
            return applyBadPackagingPolicy(state, response);
          }
          return applyGoodPackagingPolicy(state, response);
        },
      });
      const stayedBadOnWeek4 = simulatePackagingMonth({
        seed: 21,
        response,
        policy: "good",
        weekPolicy: (weekIndex, state) => {
          if (weekIndex >= 2) {
            return applyBadPackagingPolicy(state, response, true);
          }
          return applyGoodPackagingPolicy(state, response);
        },
      });
      const recoveredScore =
        recovered.actuals.shippedKits +
        (recovered.monthClose?.pnl.operatingProfitCents ?? 0) / 100_000;
      const stayedScore =
        stayedBadOnWeek4.actuals.shippedKits +
        (stayedBadOnWeek4.monthClose?.pnl.operatingProfitCents ?? 0) / 100_000;
      expect(recoveredScore).toBeGreaterThan(stayedScore);
    });
  }

  it("good policies produce distinct month outcomes across responses on seed 21", () => {
    const rows = PACKAGING_RESPONSES.map((response) => {
      const month = simulatePackagingMonth({ seed: 21, response, policy: "good" });
      return {
        response,
        op: month.monthClose?.pnl.operatingProfitCents ?? 0,
        fee: month.actuals.packagingFeeCents,
        ot: countOvertimeCommits(month),
      };
    });
    const ops = new Set(rows.map((row) => row.op));
    expect(ops.size).toBeGreaterThanOrEqual(2);
    const outsource = rows.find((row) => row.response === "outsource-pack");
    expect(outsource?.fee ?? 0).toBeGreaterThan(0);
  });

  for (const response of PACKAGING_RESPONSES) {
    it(`30-seed sweep ${response} good policy ships full month schedule`, () => {
      const dueTotal = 400 + 450 + 500 + 450;
      for (let seed = 1; seed <= 30; seed += 1) {
        const month = simulatePackagingMonth({ seed, response, policy: "good" });
        expect(month.actuals.shippedKits).toBe(dueTotal);
        assertLedgerTies(month);
      }
    });
  }

  it("headless schedule-true golden month ties ledger at close", () => {
    const month = simulateMonth(21, "schedule-true");
    assertLedgerTies(month);
    expect(month.actuals.shippedKits).toBe(1800);
  });
});