import { describe, expect, it } from "vitest";
import {
  advanceDay,
  assertLedgerTies,
  createSim,
  setSecondKitResponse,
  simulateMonth,
} from "../src/sim";
import type { SecondKitResponseId } from "../src/sim/secondKit";

function runMonthWithSecondKit(seed: number, response: SecondKitResponseId) {
  return simulateMonth(seed, "schedule-true", undefined, {
    autoEventDefaults: true,
    packagingResponseOverride: "outsource-pack",
    secondKitResponseOverride: response,
  });
}

function daysToWeekStart(weekIndex: number): number {
  return weekIndex * 5;
}

describe("v0.4b distributor second kit", () => {
  it("arrives at week 4 start and not before week 3 completes", () => {
    let state = createSim(12, "schedule-true");
    for (let i = 0; i < daysToWeekStart(3); i += 1) {
      expect(state.secondKit.arrived).toBe(false);
      state = advanceDay(state);
    }
    expect(state.clock.weekIndex).toBe(3);
    expect(state.secondKit.arrived).toBe(true);
    expect(state.log.some((e) => e.kind === "event-arrival" && e.detail.includes("captain"))).toBe(
      true,
    );
  });

  it("logs response switches when changed mid-month", () => {
    let state = createSim(8, "schedule-true");
    for (let i = 0; i < daysToWeekStart(3) + 1; i += 1) {
      state = advanceDay(state);
    }
    expect(state.secondKit.arrived).toBe(true);
    state = setSecondKitResponse(state, "long-runs");
    for (let i = 0; i < 5; i += 1) {
      state = advanceDay(state);
    }
    state = setSecondKitResponse(state, "short-batches");
    expect(
      state.log.some(
        (e) => e.kind === "event-response-switch" && e.detail.includes("long-runs"),
      ),
    ).toBe(true);
  });

  for (const response of ["decline-premium", "long-runs", "short-batches"] as const) {
    it(`runs ${response} end-to-end with ledger ties`, () => {
      const state = runMonthWithSecondKit(21, response);
      expect(state.monthClose).not.toBeNull();
      assertLedgerTies(state);
      expect(state.secondKit.response).toBe(response);
    });
  }

  it("records changeover time when alternating short batches", () => {
    const short = runMonthWithSecondKit(21, "short-batches");
    const decline = runMonthWithSecondKit(21, "decline-premium");
    expect(short.actuals.laborMinutesChangeover).toBeGreaterThan(
      decline.actuals.laborMinutesChangeover,
    );
    expect(short.log.some((e) => e.kind === "changeover")).toBe(true);
  });

  it("trades batch size for changeover and captain inventory", () => {
    const longRuns = runMonthWithSecondKit(5, "long-runs");
    const shortBatches = runMonthWithSecondKit(5, "short-batches");
    expect(shortBatches.actuals.laborMinutesChangeover).toBeGreaterThanOrEqual(
      longRuns.actuals.laborMinutesChangeover,
    );
    expect(shortBatches.actuals.laborMinutesChangeover).toBeGreaterThan(0);
    expect(longRuns.weekPlan.batchKits).toBeGreaterThan(shortBatches.weekPlan.batchKits);
    const longChanges = longRuns.log.filter((e) => e.kind === "changeover").length;
    const shortChanges = shortBatches.log.filter((e) => e.kind === "changeover").length;
    expect(shortChanges).toBeGreaterThanOrEqual(longChanges);
    expect(shortChanges).toBeGreaterThan(0);
  });

  it("keeps golden headless month unchanged without event overrides", () => {
    const month = simulateMonth(21, "schedule-true");
    expect(month.actuals.shippedKits).toBe(1800);
    assertLedgerTies(month);
  });
});