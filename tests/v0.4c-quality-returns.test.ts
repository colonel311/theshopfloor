import { describe, expect, it } from "vitest";
import {
  advanceDay,
  assertLedgerTies,
  createSim,
  setQualityReturnsResponse,
  setScrapBias,
  simulateMonth,
} from "../src/sim";
import type { QualityReturnsResponseId } from "../src/sim/qualityReturns";
import { reworkShareFromPlan } from "../src/sim/qualityReturns";

function runMonthWithQuality(
  seed: number,
  response: QualityReturnsResponseId,
  extra?: Parameters<typeof simulateMonth>[3],
) {
  return simulateMonth(seed, "schedule-true", undefined, {
    autoEventDefaults: true,
    packagingResponseOverride: "outsource-pack",
    secondKitResponseOverride: "decline-premium",
    qualityReturnsResponseOverride: response,
    ...extra,
  });
}

function daysToWeekStart(weekIndex: number): number {
  return weekIndex * 5;
}

describe("v0.4c quality returns", () => {
  it("arrives at week 4 start with the second kit", () => {
    let state = createSim(14, "schedule-true");
    for (let i = 0; i < daysToWeekStart(3); i += 1) {
      expect(state.qualityReturns.arrived).toBe(false);
      state = advanceDay(state);
    }
    expect(state.clock.weekIndex).toBe(3);
    expect(state.qualityReturns.arrived).toBe(true);
    expect(
      state.log.some((e) => e.kind === "event-arrival" && e.detail.includes("limbs")),
    ).toBe(true);
  });

  it("logs response switches when changed mid-month", () => {
    let state = createSim(8, "schedule-true");
    for (let i = 0; i < daysToWeekStart(3) + 1; i += 1) {
      state = advanceDay(state);
    }
    state = setQualityReturnsResponse(state, "rework-loop");
    for (let i = 0; i < 3; i += 1) {
      state = advanceDay(state);
    }
    state = setQualityReturnsResponse(state, "scrap-fast");
    expect(
      state.log.some(
        (e) => e.kind === "event-response-switch" && e.detail.includes("rework-loop"),
      ),
    ).toBe(true);
  });

  for (const response of ["rework-loop", "scrap-fast", "slow-inspect"] as const) {
    it(`runs ${response} end-to-end with ledger ties`, () => {
      const state = runMonthWithQuality(21, response);
      expect(state.monthClose).not.toBeNull();
      assertLedgerTies(state);
      expect(state.qualityReturns.response).toBe(response);
    });
  }

  it("routes returns to rework or scrap with visible queues", () => {
    const rework = runMonthWithQuality(21, "rework-loop");
    const scrap = runMonthWithQuality(21, "scrap-fast");
    expect(rework.actuals.reworkKits + rework.actuals.qcScrapKits).toBeGreaterThan(0);
    expect(rework.actuals.reworkKits).toBeGreaterThan(scrap.actuals.reworkKits);
    expect(scrap.actuals.qcScrapKits).toBeGreaterThan(rework.actuals.qcScrapKits);
    expect(
      rework.log.some((e) => e.kind === "quality-route-rework" || e.kind === "quality-route-scrap"),
    ).toBe(true);
  });

  it("shifts rework share when the floor biases rework vs scrap", () => {
    let state = runMonthWithQuality(4, "rework-loop");
    const high = reworkShareFromPlan(state);
    state = setScrapBias(state, 0.2);
    const low = reworkShareFromPlan(state);
    expect(low).toBeLessThan(high);
  });

  it("keeps golden headless month unchanged without event overrides", () => {
    const month = simulateMonth(21, "schedule-true");
    expect(month.actuals.shippedKits).toBe(1800);
    assertLedgerTies(month);
  });
});