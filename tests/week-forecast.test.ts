import { describe, expect, it } from "vitest";
import { miniaturesIndustry } from "../src/data/miniatures";
import {
  advanceDay,
  assertBridgeTies,
  assertLedgerTies,
  createSim,
  setPackagingResponse,
} from "../src/sim";
import {
  commitPendingCrewAtRunWeek,
  commitPendingOvertimeAtRunWeek,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
} from "../src/sim/player";
import { forecastWeek, simulateExpectedPlanningWeek } from "../src/sim/weekForecast";
import { applyGoodPackagingPolicy, PACKAGING_RESPONSES } from "./playabilityPackagingHarness";

const ACCURACY_SEEDS = [7, 21, 42, 99] as const;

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

function weekShippedRolledAfterPlan(state: ReturnType<typeof createSim>): number {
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
  return sim.weekResults[weekIndex]?.shippedKits ?? 0;
}

function withCash(cashCents: number) {
  const industry = structuredClone(miniaturesIndustry);
  return {
    ...industry,
    starting: { ...industry.starting, cashCents },
  };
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

  it("reports max forecast error across seeds (kits and pct)", () => {
    let maxKits = 0;
    let maxPct = 0;
    for (const seed of ACCURACY_SEEDS) {
      for (const response of PACKAGING_RESPONSES) {
        let state = createSim(seed, "schedule-true");
        for (let w = 0; w < state.industry.calendar.weeksPerMonth; w += 1) {
          while (state.clock.weekIndex < w || state.clock.dayIndex !== 0) {
            state = advanceDay(state);
          }
          if (w === 2 && state.packaging.arrived && state.packaging.response === null) {
            state = setPackagingResponse(state, response);
          }
          state = applyGoodPackagingPolicy(state, response);
          if (state.pendingCrew.atMold === null) {
            state = setPendingCrewAtMold(state, 3);
          }
          const forecast = forecastWeek(state).projectedShipped;
          const actual = weekShippedRolledAfterPlan(state);
          const due = state.weekDue;
          const kits = forecastErrorKits(forecast, actual);
          const pct = forecastErrorPct(forecast, actual, due);
          maxKits = Math.max(maxKits, kits);
          maxPct = Math.max(maxPct, pct);
          expect(forecastWithinTolerance(forecast, actual, due)).toBe(true);
        }
      }
    }
    expect(maxKits).toBeGreaterThanOrEqual(0);
    expect(maxPct).toBeGreaterThanOrEqual(0);
  });

  it("week 1 equal split shows mold bottleneck", () => {
    const forecast = forecastWeek(setPendingCrewAtMold(createSim(7, "schedule-true"), 2));
    expect(forecast.bottleneck).toBe("mold");
  });

  it("week 4 dedicated-pack 3m/1p shows pack bottleneck", () => {
    let state = createSim(7, "schedule-true");
    for (let i = 0; i < 15; i += 1) {
      state = advanceDay(state);
    }
    state = setPackagingResponse(state, "dedicated-pack");
    state = setPendingCrewAtMold(state, 3);
    state = {
      ...state,
      weekPlan: {
        ...state.weekPlan,
        makeTarget: "capacity",
        pace: 1.4,
        runOrder: "trooper-first",
      },
      playerOverridesMakeTarget: true,
      productionRun: { kitId: "captain", nextKitId: "trooper", batchRemaining: 80 },
    };
    state = setPendingOvertimeWeeks(state, 2, 240);
    expect(forecastWeek(state).bottleneck).toBe("pack");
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

  it("cash bottleneck when starved cash blocks overtime on a mold-limited plan", () => {
    const starved = withCash(miniaturesIndustry.starvation.starvedCashCents);
    let state = createSim(7, "schedule-true", starved);
    state = setPendingCrewAtMold(state, 3);
    state = {
      ...state,
      overtimeCommittedWeeksRemaining: 1,
      overtimeCommittedMinutesPerWeek: 180,
      weekPlan: {
        ...state.weekPlan,
        makeTarget: "capacity",
        pace: 1.3,
        overtimeMinutes: 180,
      },
      playerOverridesMakeTarget: true,
    };
    const forecast = forecastWeek(state);
    expect(forecast.bottleneck).toBe("cash");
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