import { describe, expect, it } from "vitest";
import { miniaturesIndustry } from "../src/data/miniatures";
import {
  advanceDay,
  applyWeekPlan,
  assertLedgerTies,
  commitOvertimeWeeks,
  createSim,
  dailyPackCapacity,
  deriveStarvation,
  makeTargetShortfallWarning,
  packLaborShare,
  projectFloor,
  simulateMonth,
  WeekPlanLockedError,
} from "../src/sim";

describe("v0.4d silent starvation", () => {
  it("derives physical constraints from cash including systems hold", () => {
    const healthy = deriveStarvation(miniaturesIndustry, 2_000_000);
    const lean = deriveStarvation(miniaturesIndustry, 800_000);
    const starved = deriveStarvation(miniaturesIndustry, 100_000);
    expect(healthy.systemsBlocked).toBe(false);
    expect(lean.systemsBlocked).toBe(true);
    expect(starved.overtimeAllowed).toBe(false);
    expect(starved.maintenanceDeferred).toBe(true);
    expect(starved.deliveryFillRate).toBeLessThan(1);
  });

  it("refreshes starvation from cash through the week without exposing dollars on the floor view", () => {
    const month = simulateMonth(21, "schedule-true", {
      ...miniaturesIndustry,
      starting: { ...miniaturesIndustry.starting, cashCents: 350_000 },
    });
    const floor = projectFloor(month);
    expect(floor).not.toHaveProperty("cashCents");
    expect(JSON.stringify(floor)).not.toMatch(/cash|profit|revenue|dollar/i);
    expect(month.starvation.level).not.toBe("healthy");
    assertLedgerTies(month);
  });

  it("traces starvation symptoms to finance cash-guardrail and purchasing", () => {
    const month = simulateMonth(3, "schedule-true", {
      ...miniaturesIndustry,
      starting: { ...miniaturesIndustry.starting, cashCents: 350_000 },
    });
    const finance = month.log.find((e) => e.actor === "finance" && e.kind === "cash-guardrail");
    expect(finance?.detail).toMatch(/guardrail/i);
    const purchasing = month.log.find((e) => e.actor === "purchasing");
    expect(purchasing?.causeId).toBe(finance?.id);
  });

  it("diverges greedy vs schedule-true physically while schedule-true stays solvent", () => {
    const honest = simulateMonth(21, "schedule-true");
    expect(honest.cashCents).toBeGreaterThan(miniaturesIndustry.starvation.leanCashCents);
    expect(honest.actuals.shippedKits).toBe(1800);
    assertLedgerTies(honest);

    const leanStart = {
      ...miniaturesIndustry,
      starting: { ...miniaturesIndustry.starting, cashCents: 450_000 },
    };
    const honestLean = simulateMonth(21, "schedule-true", leanStart);
    const greedyLean = simulateMonth(21, "greedy-build-ahead", leanStart);
    expect(greedyLean.cashCents).toBeLessThan(honestLean.cashCents);
    expect(greedyLean.inventory.finishedKits).toBeGreaterThan(honestLean.inventory.finishedKits);
    expect(greedyLean.starvation.level).not.toBe("healthy");
    expect(
      greedyLean.log.some(
        (e) => e.kind === "short-delivery" || e.kind === "short-delivery-scheduled",
      ),
    ).toBe(true);
    assertLedgerTies(greedyLean);
  });

  it("locks the week plan after the week starts and warns on low make targets", () => {
    let state = createSim(11, "schedule-true");
    const lowTarget = Math.floor(state.weekDue * 0.3);
    const warn = makeTargetShortfallWarning(state, lowTarget);
    expect(warn).not.toBeNull();
    expect(warn!.shortfallKits).toBeGreaterThan(0);
    state = applyWeekPlan(state, { makeTarget: lowTarget });
    state = advanceDay(state);
    expect(state.clock.dayIndex).toBeGreaterThan(0);
    expect(() => applyWeekPlan(state, { makeTarget: state.weekDue })).toThrow(WeekPlanLockedError);
  });

  it("denies overtime block commits when cash guardrail blocks overtime", () => {
    let state = createSim(5, "schedule-true", {
      ...miniaturesIndustry,
      starting: { ...miniaturesIndustry.starting, cashCents: 300_000 },
    });
    expect(state.starvation.overtimeAllowed).toBe(false);
    const before = state.log.length;
    state = commitOvertimeWeeks(state, 1);
    expect(state.log.length).toBeGreaterThan(before);
    expect(state.log.some((e) => e.kind === "overtime-commit-denied")).toBe(true);
    expect(state.overtimeCommittedWeeksRemaining).toBe(0);
  });
});

describe("v0.4d inline pack capacity", () => {
  it("uses the full crew labor pool for inline pack on the shared line", () => {
    let state = createSim(21, "schedule-true", undefined, {
      applyHeadlessStrategyCrew: true,
      autoEventDefaults: true,
      packagingResponseOverride: "inline-pack",
    });
    for (let i = 0; i < 11; i += 1) {
      state = advanceDay(state);
    }
    expect(packLaborShare(state)).toBe(1);
    const cap = dailyPackCapacity(state);
    expect(cap).toBeGreaterThanOrEqual(45);
    const weekNeed = state.weekDue;
    expect((cap * 5) / weekNeed).toBeGreaterThan(0.4);
  });

  it("keeps inline pack painful without a full-month collapse on seed 21", () => {
    const inline = simulateMonth(21, "schedule-true", undefined, {
      autoEventDefaults: true,
      packagingResponseOverride: "inline-pack",
    });
    expect(inline.actuals.shippedKits).toBeGreaterThan(1200);
    expect(inline.actuals.shippedKits).toBeLessThan(1800);
    assertLedgerTies(inline);
  });
});