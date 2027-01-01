import { describe, expect, it } from "vitest";
import { miniaturesIndustry } from "../src/data/miniatures";
import {
  advanceDay,
  assertBridgeTies,
  assertLedgerTies,
  createSim,
  setPackagingResponse,
} from "../src/sim";
import type { WeekResult } from "../src/sim/types";
import {
  commitPendingCrewAtRunWeek,
  commitPendingOvertimeAtRunWeek,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
} from "../src/sim/player";
import { forecastWeek, simulateExpectedPlanningWeek } from "../src/sim/weekForecast";
import {
  applyGoodPackagingPolicy,
  PACKAGING_RESPONSES,
} from "./playabilityPackagingHarness";

const ACCURACY_SEEDS = [7, 21, 42, 99] as const;

/** Measured expected-vs-rolled ceilings (good-policy matrix + W1 2/2 under-capacity). madeKits 7 / scrapKits 10: v0.6 morale throughput on rolled path. */
export const MEASURED_FORECAST_ERROR = {
  shippedKits: 3,
  shippedPctOfDue: 0.0075,
  madeKits: 7,
  madePctOfDue: 0.013333333333333334,
  scrapKits: 10,
  scrapPctOfDue: 0.018,
} as const;

export function forecastErrorKits(forecast: number, actual: number): number {
  return Math.abs(forecast - actual);
}

export function forecastErrorPct(forecast: number, actual: number, due: number): number {
  if (due <= 0) {
    return forecastErrorKits(forecast, actual);
  }
  return Math.abs(forecast - actual) / due;
}

export function forecastWithinTolerance(forecast: number, actual: number, due: number): boolean {
  const kits = forecastErrorKits(forecast, actual);
  const threshold = Math.max(10, due * 0.03);
  return kits <= threshold;
}

function weekRolledAfterPlan(state: ReturnType<typeof createSim>): WeekResult | undefined {
  let sim = structuredClone(state);
  if (sim.pendingCrew.atMold !== null) {
    sim = commitPendingCrewAtRunWeek(sim);
  }
  if (sim.pendingOvertime.weeks > 0) {
    sim = commitPendingOvertimeAtRunWeek(sim);
  }
  const weekIndex = sim.clock.weekIndex;
  const days = sim.industry.calendar.daysPerWeek;
  for (let i = 0; i < days; i += 1) {
    sim = advanceDay(sim);
  }
  return sim.weekResults[weekIndex];
}

function withCash(cashCents: number) {
  const industry = structuredClone(miniaturesIndustry);
  return {
    ...industry,
    starting: { ...industry.starting, cashCents },
  };
}

function advanceToWeekPlan(state: ReturnType<typeof createSim>, weekIndex: number): typeof state {
  let next = state;
  while (next.clock.weekIndex < weekIndex || next.clock.dayIndex !== 0) {
    next = advanceDay(next);
  }
  return next;
}

describe("forecastWeek", () => {
  it("does not mutate input state or consume RNG", () => {
    let state = createSim(21, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    const before = structuredClone(state);
    forecastWeek(state);
    expect(state).toEqual(before);

    let rolled = createSim(7, "schedule-true");
    rolled = setPendingCrewAtMold(rolled, 3);
    const rngBefore = rolled.rng;
    const without = advanceDay(structuredClone(rolled));
    forecastWeek(structuredClone(rolled));
    const withForecast = advanceDay(structuredClone(rolled));
    expect(rolled.rng).toEqual(rngBefore);
    expect(withForecast.rng).toEqual(without.rng);
  });

  it("returns crew-unassigned when no crew staged", () => {
    const state = createSim(7, "schedule-true");
    const forecast = forecastWeek(state);
    expect(forecast.bottleneck).toBe("crew-unassigned");
    expect(forecast.projectedShipped).toBe(0);
    expect(forecast.notes[0]).toMatch(/Assign mold and pack/i);
  });

  it("forecasts normally when pending crew staged but crew not assigned", () => {
    const state = setPendingCrewAtMold(createSim(7, "schedule-true"), 3);
    expect(state.crew.assigned).toBe(false);
    const forecast = forecastWeek(state);
    expect(forecast.projectedShipped).toBeGreaterThan(0);
    expect(forecast.bottleneck).not.toBe("crew-unassigned");
  });

  it("matches expected-mode advanceDay on committed clone", () => {
    let state = createSim(21, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = setPendingOvertimeWeeks(state, 1, 90);
    const forecast = forecastWeek(state);
    const sim = simulateExpectedPlanningWeek(state);
    const weekIndex = state.clock.weekIndex;
    expect(forecast.projectedShipped).toBe(sim.weekResults[weekIndex]?.shippedKits ?? 0);
    expect(forecast.projectedMade).toBe(sim.weekResults[weekIndex]?.madeKits ?? 0);
  });

  it("forecasts the current week at week 4 day 0 before month close", () => {
    let state = createSim(21, "schedule-true", undefined, { applyHeadlessStrategyCrew: true });
    state = advanceToWeekPlan(state, 3);
    expect(state.clock.weekIndex).toBe(3);
    expect(state.clock.dayIndex).toBe(0);
    expect(state.finished).toBe(false);

    const weekIndex = state.clock.weekIndex;
    const forecast = forecastWeek(state);
    const sim = simulateExpectedPlanningWeek(state);
    expect(forecast.dueKits).toBe(state.weekDue);
    expect(forecast.projectedShipped).toBe(sim.weekResults[weekIndex]?.shippedKits ?? 0);
    expect(forecast.projectedMade).toBe(sim.weekResults[weekIndex]?.madeKits ?? 0);
  });

  it("directional: overtime does not lower projected shipped", () => {
    let base = createSim(7, "schedule-true");
    base = setPendingCrewAtMold(base, 3);
    const withoutOt = forecastWeek(base).projectedShipped;
    const withOt = forecastWeek(setPendingOvertimeWeeks(base, 1, 120)).projectedShipped;
    expect(withOt).toBeGreaterThanOrEqual(withoutOt);
  });

  it("directional: week 1 crew 2/2 lowers projected made vs 3/1", () => {
    const split22 = forecastWeek(setPendingCrewAtMold(createSim(7, "schedule-true"), 2));
    const split31 = forecastWeek(setPendingCrewAtMold(createSim(7, "schedule-true"), 3));
    expect(split22.projectedMade).toBeLessThan(split31.projectedMade);
  });

  it("seed 21 golden month ties ledger daily and at close", () => {
    let state = createSim(21, "schedule-true", undefined, { applyHeadlessStrategyCrew: true });
    const days = state.industry.calendar.weeksPerMonth * state.industry.calendar.daysPerWeek;
    for (let i = 0; i < days; i += 1) {
      state = advanceDay(state);
      assertLedgerTies(state);
    }
    assertBridgeTies(state);
    expect(state.actuals.shippedKits).toBe(1800);
    expect(state.cashCents).toBe(2_376_000);
    expect(state.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
  });

  it("forecast accuracy vs rolled for shipped, made, and scrap", () => {
    const max = {
      shippedKits: 0,
      shippedPct: 0,
      madeKits: 0,
      madePct: 0,
      scrapKits: 0,
      scrapPct: 0,
    };

    const record = (state: ReturnType<typeof createSim>): void => {
      const forecast = forecastWeek(state);
      const rolled = weekRolledAfterPlan(state);
      if (!rolled) {
        return;
      }
      const due = state.weekDue;
      const shippedKits = forecastErrorKits(forecast.projectedShipped, rolled.shippedKits);
      const madeKits = forecastErrorKits(forecast.projectedMade, rolled.madeKits);
      const scrapKits = forecastErrorKits(forecast.projectedScrapKits, rolled.scrapKits);
      const shippedPct = forecastErrorPct(forecast.projectedShipped, rolled.shippedKits, due);
      const madePct = forecastErrorPct(forecast.projectedMade, rolled.madeKits, due);
      const scrapPct = forecastErrorPct(forecast.projectedScrapKits, rolled.scrapKits, due);

      max.shippedKits = Math.max(max.shippedKits, shippedKits);
      max.shippedPct = Math.max(max.shippedPct, shippedPct);
      max.madeKits = Math.max(max.madeKits, madeKits);
      max.madePct = Math.max(max.madePct, madePct);
      max.scrapKits = Math.max(max.scrapKits, scrapKits);
      max.scrapPct = Math.max(max.scrapPct, scrapPct);

      expect(forecastWithinTolerance(forecast.projectedShipped, rolled.shippedKits, due)).toBe(true);
      expect(forecastWithinTolerance(forecast.projectedMade, rolled.madeKits, due)).toBe(true);
      expect(forecastWithinTolerance(forecast.projectedScrapKits, rolled.scrapKits, due)).toBe(true);
    };

    for (const seed of ACCURACY_SEEDS) {
      for (const response of PACKAGING_RESPONSES) {
        let state = createSim(seed, "schedule-true");
        for (let w = 0; w < state.industry.calendar.weeksPerMonth; w += 1) {
          state = advanceToWeekPlan(state, w);
          if (w === 2 && state.packaging.arrived && state.packaging.response === null) {
            state = setPackagingResponse(state, response);
          }
          state = applyGoodPackagingPolicy(state, response);
          if (state.pendingCrew.atMold === null) {
            state = setPendingCrewAtMold(state, 3);
          }
          record(state);
        }

        const week1Under = setPendingCrewAtMold(createSim(seed, "schedule-true"), 2);
        const underForecast = forecastWeek(week1Under);
        expect(underForecast.projectedShipped).toBeLessThan(underForecast.dueKits);
        record(week1Under);
      }
    }

    expect(max.shippedKits).toBe(MEASURED_FORECAST_ERROR.shippedKits);
    expect(max.madeKits).toBe(MEASURED_FORECAST_ERROR.madeKits);
    expect(max.scrapKits).toBe(MEASURED_FORECAST_ERROR.scrapKits);
    expect(max.shippedPct).toBeLessThanOrEqual(0.03);
    expect(max.madePct).toBeLessThanOrEqual(0.03);
    expect(max.scrapPct).toBeLessThanOrEqual(0.03);
  });

  it("week 1 equal split shows mold bottleneck", () => {
    const forecast = forecastWeek(setPendingCrewAtMold(createSim(7, "schedule-true"), 2));
    expect(forecast.bottleneck).toBe("mold");
  });

  it("W3 dedicated-pack 3m/1p via player APIs (natural balance probe)", () => {
    let state = advanceToWeekPlan(createSim(7, "schedule-true"), 2);
    state = setPackagingResponse(state, "dedicated-pack");
    state = setPendingCrewAtMold(state, 3);
    state = applyGoodPackagingPolicy(state, "dedicated-pack");
    const forecast = forecastWeek(state);
    expect(forecast.bottleneck).toBe("mold");
    expect(forecast.perDay.some((d) => d.limitedBy === "pack")).toBe(false);
  });

  it("starved resin shows resin bottleneck", () => {
    let state = setPendingCrewAtMold(createSim(7, "schedule-true"), 3);
    state = {
      ...state,
      inventory: { ...state.inventory, resinGrams: 0 },
    };
    const forecast = forecastWeek(state);
    expect(forecast.perDay.some((d) => d.limitedBy === "resin")).toBe(true);
    expect(forecast.projectedShipped).toBeLessThan(forecast.dueKits);
  });

  it("starved cash denies pending overtime in forecast notes", () => {
    const starved = withCash(miniaturesIndustry.starvation.starvedCashCents);
    let state = createSim(7, "schedule-true", starved);
    state = setPendingCrewAtMold(state, 3);
    state = setPendingOvertimeWeeks(state, 1, 180);
    const forecast = forecastWeek(state);
    expect(forecast.notes.join(" ")).toMatch(/Cash guardrail/i);
  });

  it("reports forecastWeek runtime under 20ms", () => {
    let state = createSim(21, "schedule-true");
    for (let i = 0; i < 10; i += 1) {
      state = advanceDay(state);
    }
    state = setPackagingResponse(state, "inline-pack");
    state = setPendingCrewAtMold(state, 3);
    state = setPendingOvertimeWeeks(state, 1, 120);
    const start = performance.now();
    for (let i = 0; i < 50; i += 1) {
      forecastWeek(state);
    }
    const perCall = (performance.now() - start) / 50;
    expect(perCall).toBeLessThan(20);
  });
});