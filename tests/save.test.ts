import { describe, expect, it } from "vitest";
import {
  advanceDay,
  createSim,
  deserializeGame,
  parsePersistedGame,
  persistGameThroughJson,
  serializeGame,
  serializeSimState,
  setMachinePace,
  validatePersistedGameV1,
} from "../src/sim";
import { simulateMonth } from "../src/sim/engine";
import type { SimState } from "../src/sim/types";

function serializedSimSnapshot(state: SimState): unknown {
  return JSON.parse(JSON.stringify(serializeSimState(state)));
}

function expectFullSimEqual(left: SimState, right: SimState): void {
  expect(serializedSimSnapshot(left)).toEqual(serializedSimSnapshot(right));
  expect(left.ledger.journals).toEqual(right.ledger.journals);
  expect(left.ledger.nextJournal).toBe(right.ledger.nextJournal);
  expect(left.actuals.resinScrappedGrams).toBe(right.actuals.resinScrappedGrams);
}

describe("v0.5d save and seeds", () => {
  it("round-trips full sim state through JSON.stringify and JSON.parse", () => {
    let state = createSim(21, "schedule-true");
    for (let i = 0; i < 12; i += 1) {
      state = advanceDay(state);
    }
    const restored = persistGameThroughJson(21, "week-plan", 650, state);
    expectFullSimEqual(restored, state);
  });

  it("save mid-month, load, and finish equals an uninterrupted month", () => {
    const seed = 21;
    let direct = createSim(seed, "schedule-true");
    let pause = createSim(seed, "schedule-true");
    const pauseAfter = 18;
    for (let i = 0; i < pauseAfter; i += 1) {
      direct = advanceDay(direct);
      pause = advanceDay(pause);
    }
    expectFullSimEqual(direct, pause);

    const raw = JSON.stringify(serializeGame(seed, "week-plan", 900, pause));
    let resumed = deserializeGame(parsePersistedGame(raw)).state;
    expectFullSimEqual(resumed, pause);

    const days = direct.industry.calendar.weeksPerMonth * direct.industry.calendar.daysPerWeek;
    for (let i = pauseAfter; i < days; i += 1) {
      direct = advanceDay(direct);
      resumed = advanceDay(resumed);
    }
    expect(direct.monthClose).not.toBeNull();
    expect(resumed.monthClose).not.toBeNull();
    expect(direct.finished).toBe(false);
    expect(resumed.finished).toBe(false);
    expectFullSimEqual(direct, resumed);
    expect(direct.monthClose?.pnl.variances.find((v) => v.id === "materialUsage")?.amountCents).toBe(
      resumed.monthClose?.pnl.variances.find((v) => v.id === "materialUsage")?.amountCents,
    );
  });

  it("rejects damaged v1 saves", () => {
    expect(() => validatePersistedGameV1(null)).toThrow();
    expect(() => validatePersistedGameV1({ version: 1 })).toThrow();
    expect(() =>
      validatePersistedGameV1({
        version: 1,
        savedAt: 1,
        seed: 1,
        phase: "week-plan",
        msPerDay: 650,
        sim: { industryId: "miniatures", seed: 1, rng: { seed: 1, state: 1 }, clock: {} },
      }),
    ).toThrow();
    expect(() => parsePersistedGame("{not json")).toThrow();
    expect(() =>
      validatePersistedGameV1({
        version: 1,
        savedAt: 1,
        seed: 1,
        phase: "week-plan",
        msPerDay: 650,
        sim: {
          industryId: "miniatures",
          seed: 1,
          strategy: "schedule-true",
          finished: false,
          rng: { seed: 1, state: 1 },
          clock: { monthIndex: 0, weekIndex: 0, dayIndex: 0, dayNumber: 1 },
          schedule: [500],
          weekResults: "bad",
          weekPlan: {
            makeTarget: 500,
            overtimeMinutes: 0,
            pace: 1,
            scrapBias: 0,
            materialRefillGrams: 0,
            batchKits: 1,
            runOrder: "trooper-first",
          },
          inventory: { resinGrams: 0, wipKits: 0, finishedKits: 0, kits: {} },
          crew: {
            headcount: 4,
            assigned: false,
            atMold: 0,
            atPack: 0,
            morale: 100,
            availability: 1,
          },
          ledger: { journals: [], nextJournal: 1 },
          actuals: { shippedKits: 0, goodKits: 0, scrapKits: 0 },
          log: [],
          actors: [],
        },
      }),
    ).toThrow(/weekResults/);
  });

  it("reproduces the golden month from the same seed", () => {
    const a = simulateMonth(21, "schedule-true");
    const b = simulateMonth(21, "schedule-true");
    expect(a.actuals.shippedKits).toBe(1800);
    expect(b.actuals.shippedKits).toBe(1800);
    expect(a.cashCents).toBe(2_376_000);
    expect(b.cashCents).toBe(2_376_000);
    expect(a.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
    expect(b.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
    expect(a.monthClose?.pnl.variances.find((v) => v.id === "materialUsage")?.amountCents).toBe(
      4720,
    );
    expectFullSimEqual(a, b);
  });

  it("recomputes day commit when playback base is tweaked before advanceDay", () => {
    const before = createSim(21, "schedule-true");
    const tweaked = setMachinePace(before, before.weekPlan.pace + 0.3);
    const after = advanceDay(tweaked);
    expect(after.weekPlan.pace).toBeCloseTo(tweaked.weekPlan.pace);
  });
});