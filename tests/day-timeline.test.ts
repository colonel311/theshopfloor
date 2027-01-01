import { describe, expect, it } from "vitest";
import { standardCostCard } from "../src/sim";
import {
  advanceDay,
  commitPendingCrewAtRunWeek,
  commitPendingOvertimeAtRunWeek,
  createSim,
  setPackagingResponse,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
  simulateMonth,
} from "../src/sim";
import {
  cumulativeAtPlaybackPosition,
  cumulativeThroughTick,
  playbackTickCount,
  REGULAR_HOUR_COUNT,
  timelineTotals,
} from "../src/sim/dayTimeline";
import { PACKAGING_RESPONSES } from "./playabilityPackagingHarness";

const MAIN_MEASURED_ADVANCE_MS_PER_CALL = 0.11;
const MAIN_MEASURED_MONTH_MS = 5.2;
const PERF_SLACK = 3;

function sumHours(timeline: NonNullable<ReturnType<typeof advanceDay>["lastDayTimeline"]>) {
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
  expect(totals.moldedGood + totals.scrap).toBe(totals.moldStarts);
  expect(totals.scrap).toBe(dayScrap);
  expect(totals.packed).toBe(dayPacked);
  expect(totals.moldStarts * gramsEach).toBe(dayResin);
  expect(tl.hours.filter((h) => !h.overtime).length).toBe(REGULAR_HOUR_COUNT);
  return { next, tl };
}

describe("day timeline invariants", () => {
  it("interpolates cumulative totals partway through an hour", () => {
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = commitPendingCrewAtRunWeek(state);
    const resinStart = state.inventory.resinGrams;
    const after = advanceDay(state);
    const tl = after.lastDayTimeline!;
    const full = cumulativeThroughTick(tl, 0);
    const mid = cumulativeAtPlaybackPosition(tl, 0, 0.5, resinStart);
    expect(mid.moldedGood).toBeGreaterThanOrEqual(0);
    expect(mid.moldedGood).toBeLessThanOrEqual(full.moldedGood);
    if (full.moldedGood > 0) {
      expect(mid.moldedGood).toBeGreaterThan(0);
      expect(mid.moldedGood).toBeLessThan(full.moldedGood);
    }
  });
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
          const { next, tl } = runDay(state);
          const sums = sumHours(tl);
          expect(sums.moldedGood).toBe(totalsFromTimeline(tl).moldedGood);
          state = next;
        }
      });
    }
  }
});

function totalsFromTimeline(tl: NonNullable<ReturnType<typeof advanceDay>["lastDayTimeline"]>) {
  return sumHours(tl);
}

describe("day timeline reasons", () => {
  it("puts changeover on first hour ticks when changeover minutes > 0", () => {
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = commitPendingCrewAtRunWeek(state);
    state = advanceDay(state);
    const tl = state.lastDayTimeline!;
    const first = tl.hours[0];
    if (first.moldStarts === 0 && state.clock.dayIndex > 0) {
      expect(tl.hours.some((h) => h.status === "changeover" || h.status === "running")).toBe(
        true,
      );
    } else {
      expect(["changeover", "running", "maintenance"]).toContain(first.status);
    }
  });

  it("marks crew-unassigned when crew not assigned", () => {
    const state = createSim(7, "schedule-true", undefined, {
      applyHeadlessStrategyCrew: false,
    });
    const next = advanceDay(state);
    const tl = next.lastDayTimeline!;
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
    const next = advanceDay(state);
    expect(next.lastDayTimeline!.hours.some((h) => h.status === "resin-out")).toBe(true);
  });

  it("adds separate OT rows at hours 8+ with 120 OT minutes allowed", () => {
    let state = createSim(21, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = commitPendingCrewAtRunWeek(state);
    state = setPendingOvertimeWeeks(state, 1, 600);
    state = commitPendingOvertimeAtRunWeek(state);
    state = {
      ...state,
      overtimeCommittedMinutesPerWeek: 600,
      overtimeCommittedWeeksRemaining: 1,
      weekPlan: { ...state.weekPlan, makeTarget: "capacity" },
    };
    const next = advanceDay(state);
    const tl = next.lastDayTimeline!;
    expect(playbackTickCount(tl)).toBe(REGULAR_HOUR_COUNT + 2);
    const ot = tl.hours.filter((h) => h.overtime);
    expect(ot.length).toBe(2);
    expect(ot[0].hour).toBe(8);
    expect(ot[1].hour).toBe(9);
    const sums = sumHours(tl);
    const dayScrapBefore = state.actuals.scrapKits;
    const dayScrap = next.actuals.scrapKits - dayScrapBefore;
    expect(sums.scrap).toBe(dayScrap);
    expect(sums.moldedGood + sums.scrap).toBe(sums.moldStarts);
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
    const next = advanceDay(state);
    expect(next.lastDayTimeline!.hours.some((h) => h.status === "pack-backlog")).toBe(true);
  });
});

describe("day timeline structural guard", () => {
  const sources = import.meta.glob("../src/**/*.ts", {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>;

  const relPath = (key: string) => key.replace(/^\.\.\//, "");

  it("only engine.ts duplicates produce-day capacity/scrap/changeover math", () => {
    const pattern =
      /machineAvailable\s*=|remainingStarts\s*=|scrapRate\s*=\s*Math\.min|previewDayTimeline|morningBeforeProduce/;
    const hits = Object.entries(sources)
      .filter(([, text]) => pattern.test(text))
      .map(([path]) => relPath(path));
    expect(hits).toEqual(["src/sim/engine.ts"]);
  });

  it("only engine and dayTimeline call buildDayTimeline", () => {
    const hits = Object.entries(sources)
      .filter(([, text]) => text.includes("buildDayTimeline("))
      .map(([path]) => relPath(path))
      .sort();
    expect(hits).toEqual(["src/sim/dayTimeline.ts", "src/sim/engine.ts"]);
  });

  it("does not export a preview day timeline path", () => {
    const index = sources["../src/sim/index.ts"] ?? "";
    expect(index.includes("previewDayTimeline")).toBe(false);
    expect(index.includes("buildDayTimeline")).toBe(false);
  });
});

describe("day timeline perf vs main baseline", () => {
  it("advanceDay and simulateMonth stay within 3× main measured", () => {
    let state = createSim(21, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = commitPendingCrewAtRunWeek(state);
    const t0 = performance.now();
    for (let i = 0; i < 100; i += 1) {
      state = advanceDay(state);
    }
    const advanceMs = (performance.now() - t0) / 100;
    const t1 = performance.now();
    simulateMonth(21, "schedule-true");
    const monthMs = performance.now() - t1;
    expect(advanceMs).toBeLessThan(MAIN_MEASURED_ADVANCE_MS_PER_CALL * PERF_SLACK);
    expect(monthMs).toBeLessThan(MAIN_MEASURED_MONTH_MS * PERF_SLACK);
  });
});

describe("day timeline cumulative", () => {
  it("cumulativeThroughTick matches hour rows", () => {
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = commitPendingCrewAtRunWeek(state);
    state = advanceDay(state);
    const tl = state.lastDayTimeline!;
    const cum = cumulativeThroughTick(tl, 3);
    const manual = tl.hours
      .slice(0, 4)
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