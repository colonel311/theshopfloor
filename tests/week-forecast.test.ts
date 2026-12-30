import { describe, expect, it } from "vitest";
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
import { forecastWeek } from "../src/sim/weekForecast";
import { applyGoodPackagingPolicy, PACKAGING_RESPONSES } from "./playabilityPackagingHarness";

const ACCURACY_SEEDS = [7, 21, 42, 99] as const;

function weekShippedAfterPlan(state: ReturnType<typeof createSim>): number {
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

function forecastError(forecast: number, actual: number, due: number): number {
  const rel = due > 0 ? Math.abs(forecast - actual) / due : Math.abs(forecast - actual);
  const abs = Math.abs(forecast - actual);
  const withinPct = rel <= 0.03;
  const withinKits = abs <= 10;
  return withinPct || withinKits ? 0 : abs;
}

describe("forecastWeek", () => {
  it("does not mutate input state", () => {
    let state = createSim(21, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    const before = structuredClone(state);
    forecastWeek(state);
    expect(state).toEqual(before);
  });

  it("returns crew-unassigned when no crew staged", () => {
    const state = createSim(7, "schedule-true");
    const forecast = forecastWeek(state);
    expect(forecast.bottleneck).toBe("crew-unassigned");
    expect(forecast.projectedShipped).toBe(0);
    expect(forecast.notes[0]).toMatch(/Assign mold and pack/i);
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

  for (const seed of ACCURACY_SEEDS) {
    for (const response of PACKAGING_RESPONSES) {
      it(`seed ${seed} ${response} forecast within tolerance each week`, () => {
        let state = createSim(seed, "schedule-true");
        const weeks = state.industry.calendar.weeksPerMonth;
        let maxError = 0;
        for (let w = 0; w < weeks; w += 1) {
          while (state.clock.weekIndex < w || state.clock.dayIndex !== 0) {
            state = advanceDay(state);
          }
          if (
            w === 2 &&
            state.packaging.arrived &&
            state.packaging.response === null
          ) {
            state = setPackagingResponse(state, response);
          }
          state = applyGoodPackagingPolicy(state, response);
          if (state.pendingCrew.atMold === null) {
            state = setPendingCrewAtMold(state, 3);
          }
          const forecast = forecastWeek(state);
          const actual = weekShippedAfterPlan(state);
          const err = forecastError(forecast.projectedShipped, actual, state.weekDue);
          maxError = Math.max(maxError, err);
        }
        expect(maxError).toBeLessThanOrEqual(10);
      });
    }
  }

  it("week 1 equal split shows mold bottleneck", () => {
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 2);
    const forecast = forecastWeek(state);
    expect(forecast.bottleneck).toBe("mold");
  });

  it("week 3 dedicated-pack with too few packers shows pack bottleneck", () => {
    let state = createSim(7, "schedule-true");
    for (let i = 0; i < 10; i += 1) {
      state = advanceDay(state);
    }
    expect(state.clock.weekIndex).toBe(2);
    state = setPackagingResponse(state, "dedicated-pack");
    state = setPendingCrewAtMold(state, 3);
    const forecast = forecastWeek(state);
    expect(forecast.bottleneck).toBe("pack");
  });

  it("starved resin shows resin bottleneck", () => {
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = {
      ...state,
      inventory: { ...state.inventory, resinGrams: 200 },
    };
    const forecast = forecastWeek(state);
    expect(forecast.bottleneck).toBe("resin");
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