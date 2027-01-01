import { describe, expect, it } from "vitest";
import {
  advanceDay,
  computeDayEnd,
  createSim,
  deserializeGame,
  persistGameThroughJson,
  serializeGame,
  serializeSimState,
  setMachinePace,
  setMaintenanceDefer,
  setPendingCrewAtMold,
  setScrapBias,
  shiftCrewToMold,
  simulateMonth,
} from "../src/sim";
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

/** Mirrors UI playback: tweak day-start state, then commit via computeDayEnd. */
function commitPlaybackDay(dayStart: SimState): SimState {
  return computeDayEnd(dayStart).after;
}

describe("playback floor tweaks", () => {
  it("week 1 day 1: floor crew move beats staged pendingCrew at Run week", () => {
    let dayStart = createSim(21, "schedule-true");
    dayStart = setPendingCrewAtMold(dayStart, 3);
    expect(dayStart.pendingCrew.atMold).toBe(3);
    dayStart = shiftCrewToMold(dayStart, -1);
    expect(dayStart.pendingCrew.atMold).toBe(null);
    expect(dayStart.crew.atMold).toBe(1);

    const dayEnd = commitPlaybackDay(dayStart);
    expect(dayEnd.clock.weekIndex).toBe(0);
    expect(dayEnd.clock.dayIndex).toBe(1);
    expect(dayEnd.crew.atMold).toBe(1);

    const stale = commitPlaybackDay(setPendingCrewAtMold(createSim(21, "schedule-true"), 3));
    expect(stale.crew.atMold).toBe(3);
    expect(dayEnd.crew.atMold).not.toBe(stale.crew.atMold);
  });

  it("week 2 first day: floor crew move survives day commit", () => {
    let state = createSim(21, "schedule-true");
    const days = state.industry.calendar.daysPerWeek;
    for (let i = 0; i < days; i += 1) {
      state = advanceDay(state);
    }
    expect(state.clock.weekIndex).toBe(1);
    expect(state.clock.dayIndex).toBe(0);

    const moved = shiftCrewToMold(state, 1);
    expect(moved.pendingCrew.atMold).toBe(null);
    const dayEnd = commitPlaybackDay(moved);
    expect(dayEnd.crew.atMold).toBe(moved.crew.atMold);
    expect(dayEnd.clock.dayIndex).toBe(1);
  });

  it("maintenance defer and scrap bias survive playback recompute and day end", () => {
    let dayStart = createSim(21, "schedule-true");
    dayStart = setMaintenanceDefer(dayStart, true);
    dayStart = setScrapBias(dayStart, dayStart.weekPlan.scrapBias + 0.06);
    const dayEnd = commitPlaybackDay(dayStart);
    expect(dayEnd.playerMaintenanceDefer).toBe(true);
    expect(dayEnd.weekPlan.scrapBias).toBeCloseTo(dayStart.weekPlan.scrapBias);
  });

  it("save during playback keeps tweaked day-start snapshot", () => {
    let dayStart = createSim(21, "schedule-true");
    dayStart = setPendingCrewAtMold(dayStart, 3);
    dayStart = shiftCrewToMold(dayStart, -1);
    dayStart = setMachinePace(dayStart, dayStart.weekPlan.pace + 0.15);

    const raw = JSON.stringify(serializeGame(21, "playback", 650, dayStart));
    const loaded = deserializeGame(JSON.parse(raw));
    expect(loaded.phase).toBe("playback");
    expect(loaded.state.crew.atMold).toBe(dayStart.crew.atMold);
    expect(loaded.state.weekPlan.pace).toBeCloseTo(dayStart.weekPlan.pace);

    const fromSave = commitPlaybackDay(loaded.state);
    const direct = commitPlaybackDay(dayStart);
    expectFullSimEqual(fromSave, direct);
  });

  it("no floor tweak: computeDayEnd matches advanceDay byte-for-byte", () => {
    const dayStart = createSim(21, "schedule-true");
    const viaPlayback = computeDayEnd(dayStart).after;
    const viaAdvance = advanceDay(dayStart);
    expectFullSimEqual(viaPlayback, viaAdvance);
  });

  it("does not change seed 21 schedule-true golden month when headless", () => {
    const month = simulateMonth(21, "schedule-true");
    expect(month.actuals.shippedKits).toBe(1800);
    expect(month.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
    expect(month.cashCents).toBe(2_376_000);
    expect(month.monthClose?.pnl.variances.find((v) => v.id === "materialUsage")?.amountCents).toBe(
      4720,
    );
  });

  it("round-trip playback save through persist helper matches tweaked commit", () => {
    let dayStart = createSim(21, "schedule-true");
    dayStart = setMachinePace(dayStart, dayStart.weekPlan.pace + 0.2);
    const restored = persistGameThroughJson(21, "playback", 650, dayStart);
    expect(restored.weekPlan.pace).toBeCloseTo(dayStart.weekPlan.pace);
    expectFullSimEqual(commitPlaybackDay(restored), commitPlaybackDay(dayStart));
  });
});