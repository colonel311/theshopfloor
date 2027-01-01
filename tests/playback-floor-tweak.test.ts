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
import { crewAvailability } from "../src/sim/player";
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

function week2DayStart(seed = 21): SimState {
  let state = createSim(seed, "schedule-true");
  const days = state.industry.calendar.daysPerWeek;
  for (let i = 0; i < days; i += 1) {
    state = advanceDay(state);
  }
  expect(state.clock.weekIndex).toBe(1);
  expect(state.clock.dayIndex).toBe(0);
  return state;
}

function withCrewAndPending(state: SimState, atMold: number, pendingAtMold: number): SimState {
  const headcount = state.crew.headcount;
  const atPack = headcount - atMold;
  return {
    ...state,
    crew: {
      ...state.crew,
      assigned: true,
      atMold,
      atPack,
      availability: crewAvailability(atMold, atPack, headcount),
    },
    pendingCrew: { atMold: pendingAtMold },
  };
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
    const state = withCrewAndPending(week2DayStart(), 2, 2);
    const moved = shiftCrewToMold(state, 1);
    expect(moved.crew.atMold).toBe(3);
    expect(moved.pendingCrew.atMold).toBe(null);
    const dayEnd = commitPlaybackDay(moved);
    expect(dayEnd.crew.atMold).toBe(3);
    expect(dayEnd.clock.dayIndex).toBe(1);
  });

  it("no-op crew tap at mold max keeps pending; end of day applies pending", () => {
    let dayStart = withCrewAndPending(week2DayStart(), 3, 1);
    dayStart = shiftCrewToMold(dayStart, 1);
    expect(dayStart.crew.atMold).toBe(3);
    expect(dayStart.pendingCrew.atMold).toBe(1);
    const dayEnd = commitPlaybackDay(dayStart);
    expect(dayEnd.crew.atMold).toBe(1);
  });

  it("no-op crew tap at mold min keeps pending; end of day applies pending", () => {
    let dayStart = withCrewAndPending(week2DayStart(), 1, 3);
    dayStart = shiftCrewToMold(dayStart, -1);
    expect(dayStart.crew.atMold).toBe(1);
    expect(dayStart.pendingCrew.atMold).toBe(3);
    const dayEnd = commitPlaybackDay(dayStart);
    expect(dayEnd.crew.atMold).toBe(3);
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