import { describe, expect, it } from "vitest";
import {
  computeDayEnd,
  createSim,
  deserializeGame,
  serializeGame,
  setMachinePace,
  shiftCrewToMold,
  simulateMonth,
} from "../src/sim";

describe("playback floor tweaks", () => {
  it("recomputes the day from tweaked day-start state", () => {
    const base = createSim(21, "schedule-true");
    const { after: beforeTweak } = computeDayEnd(base);
    const tweaked = shiftCrewToMold(setMachinePace(base, base.weekPlan.pace + 0.2), 1);
    const { after: afterTweak } = computeDayEnd(tweaked);
    expect(afterTweak.weekPlan.pace).toBeCloseTo(tweaked.weekPlan.pace);
    expect(afterTweak.clock.dayIndex).toBe(1);
    expect(afterTweak.weekMade).not.toBe(beforeTweak.weekMade);
  });

  it("mid-playback tweak survives into the next day and save round-trip", () => {
    let dayStart = createSim(21, "schedule-true");
    const targetPace = dayStart.weekPlan.pace + 0.2;
    dayStart = setMachinePace(dayStart, targetPace);
    const { after: dayEnd } = computeDayEnd(dayStart);
    expect(dayEnd.weekPlan.pace).toBeCloseTo(targetPace);
    expect(dayEnd.clock.dayIndex).toBe(1);

    const blob = serializeGame(21, "playback", 650, dayStart);
    const loaded = deserializeGame(blob);
    expect(loaded.state.weekPlan.pace).toBeCloseTo(targetPace);

    const { after: fromSavedDayEnd } = computeDayEnd(loaded.state);
    expect(fromSavedDayEnd.weekPlan.pace).toBeCloseTo(targetPace);
    expect(fromSavedDayEnd.clock.dayIndex).toBe(dayEnd.clock.dayIndex);
  });

  it("does not change seed 21 schedule-true golden month when headless", () => {
    const month = simulateMonth(21, "schedule-true");
    expect(month.actuals.shippedKits).toBe(1800);
    expect(month.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
    expect(month.cashCents).toBe(2_376_000);
  });
});