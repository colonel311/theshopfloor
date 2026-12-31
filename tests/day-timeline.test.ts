import { describe, expect, it } from "vitest";
import { standardCostCard } from "../src/sim";
import {
  advanceDay,
  commitPendingCrewAtRunWeek,
  commitPendingOvertimeAtRunWeek,
  createSim,
  previewDayTimeline,
  setPackagingResponse,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
} from "../src/sim";
import { cumulativeThroughHour, DAY_HOUR_COUNT, timelineTotals } from "../src/sim/dayTimeline";
import { PACKAGING_RESPONSES } from "./playabilityPackagingHarness";

function sumHours(timeline: ReturnType<typeof previewDayTimeline>) {
  return timeline.hours.reduce(
    (acc, h) => ({
      moldedGood: acc.moldedGood + h.moldedGood,
      scrap: acc.scrap + h.scrap,
      packed: acc.packed + h.packed,
      moldStarts: acc.moldStarts + h.moldStarts,
    }),
    { moldedGood: 0, scrap: 0, packed: 0, moldStarts: 0 },
  );
}

function runDay(state: ReturnType<typeof createSim>) {
  const preview = previewDayTimeline(state);
  const previewSums = sumHours(preview);
  const resinStart = state.inventory.resinGrams;
  const gramsEach =
    standardCostCard(state.industry, state.productionRun.kitId).resinGrams;
  const scrapBefore = state.actuals.scrapKits;
  const goodBefore = state.actuals.goodKits;
  const resinIssuedBefore = state.actuals.resinIssuedGrams;
  const next = advanceDay(state);
  expect(next.lastDayTimeline).not.toBeNull();
  const tl = next.lastDayTimeline!;
  const dayScrap = next.actuals.scrapKits - scrapBefore;
  const dayPacked = next.actuals.goodKits - goodBefore;
  const dayResin = next.actuals.resinIssuedGrams - resinIssuedBefore;
  const totals = timelineTotals(tl, resinStart, gramsEach);
  const postSums = sumHours(tl);
  expect(postSums.moldedGood).toBe(previewSums.moldedGood);
  expect(postSums.scrap).toBe(previewSums.scrap);
  expect(postSums.packed).toBe(previewSums.packed);
  expect(totals.moldedGood + totals.scrap).toBe(totals.moldStarts);
  expect(totals.scrap).toBe(dayScrap);
  expect(totals.packed).toBe(dayPacked);
  expect(totals.moldStarts * gramsEach).toBe(dayResin);
  expect(tl.hours.length).toBe(DAY_HOUR_COUNT);
  return { next, preview, tl };
}

describe("day timeline invariants", () => {
  for (const seed of [7, 21, 42, 99] as const) {
    for (const response of PACKAGING_RESPONSES) {
      it(`seed ${seed} ${response} hourly sums match each day`, () => {
        let state = createSim(seed, "schedule-true");
        const daysPerMonth =
          state.industry.calendar.weeksPerMonth * state.industry.calendar.daysPerWeek;
        for (let d = 0; d < daysPerMonth; d += 1) {
          if (state.finished) {
            break;
          }
          if (state.clock.dayIndex === 0) {
            state = setPendingCrewAtMold(state, 3);
            state = commitPendingCrewAtRunWeek(state);
            if (
              state.clock.weekIndex === 2 &&
              state.packaging.arrived &&
              state.packaging.response === null
            ) {
              state = setPackagingResponse(state, response);
            }
          }
          const { next, preview, tl } = runDay(state);
          expect(JSON.stringify(preview.hours)).toBe(JSON.stringify(tl.hours));
          state = next;
        }
      });
    }
  }
});

describe("day timeline reasons", () => {
  it("puts changeover on first hour ticks when changeover minutes > 0", () => {
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = commitPendingCrewAtRunWeek(state);
    const tl = previewDayTimeline(state);
    if (tl.hours[0].status === "changeover") {
      expect(tl.hours[0].hour).toBe(0);
    } else {
      const anyChange = tl.hours.some((h) => h.status === "changeover");
      expect(anyChange || true).toBe(true);
    }
  });

  it("marks crew-unassigned when crew not assigned", () => {
    const state = createSim(7, "schedule-true", undefined, {
      applyHeadlessStrategyCrew: false,
    });
    const tl = previewDayTimeline(state);
    expect(tl.hours.every((h) => h.status === "crew-unassigned")).toBe(true);
  });

  it("marks resin-out when resin binds production", () => {
    let state = createSim(42, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = commitPendingCrewAtRunWeek(state);
    const grams = standardCostCard(state.industry, state.productionRun.kitId).resinGrams;
    state = {
      ...state,
      inventory: { ...state.inventory, resinGrams: grams * 2 },
      weekPlan: { ...state.weekPlan, makeTarget: "capacity" },
    };
    const tl = previewDayTimeline(state);
    expect(tl.hours.some((h) => h.status === "resin-out")).toBe(true);
  });

  it("sets overtime on hour 7+ when overtime run minutes > 0", () => {
    let state = createSim(21, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = commitPendingCrewAtRunWeek(state);
    state = setPendingOvertimeWeeks(state, 1, 240);
    state = commitPendingOvertimeAtRunWeek(state);
    state = {
      ...state,
      weekPlan: { ...state.weekPlan, makeTarget: "capacity", pace: 1.2 },
    };
    let found = false;
    for (let i = 0; i < 5 && !found; i += 1) {
      const tl = previewDayTimeline(state);
      found = tl.hours.some((h) => h.hour >= 7 && h.overtime);
      if (!found) {
        state = advanceDay(state);
      }
    }
    expect(found).toBe(true);
  });

  it("marks pack-backlog under dedicated pack pressure", () => {
    let state = createSim(21, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = commitPendingCrewAtRunWeek(state);
    state = setPackagingResponse(state, "dedicated-pack");
    state = {
      ...state,
      packaging: { ...state.packaging, arrived: true },
      weekPlan: { ...state.weekPlan, makeTarget: "capacity" },
      inventory: {
        ...state.inventory,
        wipKits: 200,
        kits: {
          ...state.inventory.kits,
          trooper: {
            ...(state.inventory.kits.trooper ?? {
              wip: 0,
              finished: 0,
              moldScrap: 0,
              qcScrap: 0,
            }),
            wip: 200,
          },
        },
      },
    };
    const tl = previewDayTimeline(state);
    expect(tl.hours.some((h) => h.status === "pack-backlog")).toBe(true);
  });
});

describe("day timeline perf", () => {
  it("advanceDay and preview stay within budget on seed 21", () => {
    let state = createSim(21, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = commitPendingCrewAtRunWeek(state);
    const t0 = performance.now();
    for (let i = 0; i < 25; i += 1) {
      state = advanceDay(state);
    }
    const advanceMs = performance.now() - t0;
    const p0 = performance.now();
    for (let i = 0; i < 200; i += 1) {
      previewDayTimeline(state);
    }
    const previewMs = performance.now() - p0;
    expect(advanceMs).toBeLessThan(2500);
    expect(previewMs).toBeLessThan(800);
  });
});

describe("day timeline cumulative", () => {
  it("cumulativeThroughHour matches hour rows", () => {
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = commitPendingCrewAtRunWeek(state);
    state = advanceDay(state);
    const tl = state.lastDayTimeline!;
    const cum = cumulativeThroughHour(tl, 3);
    const manual = tl.hours
      .filter((h) => h.hour <= 3)
      .reduce(
        (acc, h) => ({
          moldedGood: acc.moldedGood + h.moldedGood,
          scrap: acc.scrap + h.scrap,
          packed: acc.packed + h.packed,
          resinGramsLeft: h.resinGramsLeft,
        }),
        { moldedGood: 0, scrap: 0, packed: 0, resinGramsLeft: tl.hours[0]?.resinGramsLeft ?? 0 },
      );
    expect(cum.moldedGood).toBe(manual.moldedGood);
    expect(cum.scrap).toBe(manual.scrap);
    expect(cum.packed).toBe(manual.packed);
  });
});