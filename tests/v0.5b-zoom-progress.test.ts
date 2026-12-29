import { describe, expect, it } from "vitest";
import {
  advanceDay,
  buildSceneModel,
  createSim,
  hireShiftLead,
  investSystemHabit,
  simulateMonth,
  weeklyZoomUnlocked,
  zoomInToFloor,
  zoomSceneForPhase,
  zoomOutToBoard,
} from "../src/sim";

describe("v0.5b zoom progression", () => {
  it("starts on the floor until shift lead and habits unlock the board", () => {
    const state = createSim(3, "schedule-true");
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(false);
    expect(zoomSceneForPhase("week-plan", state.zoomProgress)).toBe("day");
    let unlocked = hireShiftLead(state);
    unlocked = investSystemHabit(unlocked, "standard-work");
    expect(weeklyZoomUnlocked(unlocked.zoomProgress)).toBe(false);
    unlocked = investSystemHabit(unlocked, "visual-board");
    expect(weeklyZoomUnlocked(unlocked.zoomProgress)).toBe(true);
    expect(zoomSceneForPhase("week-plan", unlocked.zoomProgress)).toBe("week");
  });

  it("charges zoom-in on the ledger and morale without dollars in floor view", () => {
    let state = createSim(5, "schedule-true");
    state = hireShiftLead(state);
    state = investSystemHabit(state, "standard-work");
    state = investSystemHabit(state, "cross-training");
    const cashBefore = state.cashCents;
    const moraleBefore = state.crew.morale;
    state = zoomOutToBoard(state);
    expect(state.zoomProgress.playbackScene).toBe("week");
    state = advanceDay(state);
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(true);
    state = zoomInToFloor(state);
    expect(state.cashCents).toBeLessThan(cashBefore);
    expect(state.crew.morale).toBeLessThan(moraleBefore);
    state = zoomOutToBoard(state);
    expect(state.zoomProgress.playbackScene).toBe("week");
    const board = buildSceneModel(state, "playback");
    expect(JSON.stringify(board)).not.toMatch(/\$/);
  });

  it("keeps golden headless month unchanged when progression is untouched", () => {
    const month = simulateMonth(21, "schedule-true");
    expect(month.actuals.shippedKits).toBe(1800);
    expect(month.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
    expect(month.cashCents).toBe(2_376_000);
  });
});