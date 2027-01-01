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

  it("playback-style floor tweaks on stateBeforeDay do not appear in advanceDay commit", () => {
    const before = createSim(21, "schedule-true");
    const after = advanceDay(before);
    const tweaked = setMachinePace(before, before.weekPlan.pace + 0.3);
    expect(tweaked.weekPlan.pace).toBeGreaterThan(before.weekPlan.pace);
    expect(after.weekPlan.pace).toBe(before.weekPlan.pace);
  });
});