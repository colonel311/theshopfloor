import { describe, expect, it } from "vitest";
import {
  advanceDay,
  assertLedgerTies,
  createSim,
  setPackagingResponse,
  simulateMonth,
} from "../src/sim";
import type { PackagingResponseId } from "../src/sim/events";

function runMonthWithPackaging(seed: number, response: PackagingResponseId) {
  return simulateMonth(seed, "schedule-true", undefined, {
    autoEventDefaults: true,
    packagingResponseOverride: response,
  });
}

function daysToWeekStart(weekIndex: number): number {
  return weekIndex * 5;
}

describe("v0.4a retailer packaging event", () => {
  it("does not arrive in weeks 1–2 and arrives at week 3 by seed", () => {
    let state = createSim(99, "schedule-true");
    for (let i = 0; i < 10; i += 1) {
      expect(state.packaging.arrived).toBe(false);
      state = advanceDay(state);
    }
    expect(state.clock.weekIndex).toBe(2);
    expect(state.packaging.arrived).toBe(true);
    expect(state.log.some((e) => e.kind === "event-arrival")).toBe(true);
  });

  it("logs response switches during week 3 planning before run week", () => {
    let state = createSim(7, "schedule-true");
    for (let i = 0; i < daysToWeekStart(2); i += 1) {
      state = advanceDay(state);
    }
    state = setPackagingResponse(state, "inline-pack");
    state = setPackagingResponse(state, "dedicated-pack");
    expect(
      state.log.some((e) => e.kind === "event-response-switch" && e.detail.includes("inline-pack")),
    ).toBe(true);
  });

  for (const response of [
    "dedicated-pack",
    "outsource-pack",
    "inline-pack",
  ] as const) {
    it(`runs ${response} end-to-end with ledger ties`, () => {
      const state = runMonthWithPackaging(21, response);
      expect(state.monthClose).not.toBeNull();
      assertLedgerTies(state);
      expect(state.packaging.response).toBe(response);
    });
  }

  it("produces distinct physical and ledger outcomes across the three responses", () => {
    const dedicated = runMonthWithPackaging(21, "dedicated-pack");
    const outsource = runMonthWithPackaging(21, "outsource-pack");
    const inline = runMonthWithPackaging(21, "inline-pack");

    expect(outsource.actuals.packagingFeeCents).toBeGreaterThan(0);
    expect(dedicated.actuals.packagingFeeCents).toBe(0);
    expect(inline.actuals.packagingFeeCents).toBe(0);
    expect(inline.actuals.scrapKits).toBeGreaterThan(outsource.actuals.scrapKits);
    expect(outsource.monthClose!.pnl.operatingProfitCents).not.toBe(
      inline.monthClose!.pnl.operatingProfitCents,
    );
    expect(outsource.monthClose!.pnl.operatingProfitCents).not.toBe(
      dedicated.monthClose!.pnl.operatingProfitCents,
    );
    const ops = new Set([
      dedicated.monthClose!.pnl.operatingProfitCents,
      outsource.monthClose!.pnl.operatingProfitCents,
      inline.monthClose!.pnl.operatingProfitCents,
    ]);
    expect(ops.size).toBe(3);
  });
});