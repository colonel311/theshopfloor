import { describe, expect, it } from "vitest";
import {
  FloorTweakLockedError,
  advanceDay,
  allowedPlayerInputs,
  applyWeekPlan,
  assertFloorTweaksAllowed,
  buildSceneModel,
  createSim,
  floorTweaksAllowed,
  isMidWeek,
  isPlayerInputAllowed,
  isWeekPlanLocked,
  projectWeekBoard,
  setMachinePace,
  simulateMonth,
  weekPlanInputsAllowed,
  zoomSceneForPhase,
} from "../src/sim";
import { WeekPlanLockedError } from "../src/sim/weekPlan";

describe("v0.5a zoom scenes and input gating", () => {
  it("maps UI phase to day or week scene when weekly zoom is unlocked (headless legacy)", () => {
    expect(zoomSceneForPhase("week-plan")).toBe("week");
    expect(zoomSceneForPhase("playback")).toBe("day");
    expect(zoomSceneForPhase("week-review")).toBe("week");
    expect(zoomSceneForPhase("month-complete")).toBe("week");
  });

  it("keeps new games on the floor until shift lead and habits unlock the board", () => {
    const state = createSim(6, "schedule-true");
    expect(zoomSceneForPhase("week-plan", state.zoomProgress)).toBe("day");
    const model = buildSceneModel(state, "week-plan");
    expect(model.scene).toBe("day");
  });

  it("locks week plan after day zero", () => {
    let state = createSim(3, "schedule-true");
    expect(isWeekPlanLocked(state)).toBe(false);
    expect(weekPlanInputsAllowed(state, "week")).toBe(true);
    state = advanceDay(state);
    expect(isMidWeek(state)).toBe(true);
    expect(isWeekPlanLocked(state)).toBe(true);
    expect(weekPlanInputsAllowed(state, "week")).toBe(false);
    expect(() => applyWeekPlan(state, { makeTarget: 10 })).toThrow(WeekPlanLockedError);
  });

  it("blocks mid-week floor tweaks on the day scene only", () => {
    let state = createSim(4, "schedule-true");
    expect(floorTweaksAllowed(state, "day")).toBe(true);
    expect(floorTweaksAllowed(state, "week")).toBe(false);
    expect(isPlayerInputAllowed(state, "day", "floor.pace")).toBe(true);
    expect(isPlayerInputAllowed(state, "week", "floor.pace")).toBe(false);

    state = advanceDay(state);
    expect(floorTweaksAllowed(state, "day")).toBe(false);
    expect(() => setMachinePace(state, 1.1)).toThrow(FloorTweakLockedError);
    expect(() => assertFloorTweaksAllowed(state)).toThrow(FloorTweakLockedError);
  });

  it("lists allowed inputs per scene at week start before board unlock", () => {
    const state = createSim(2, "schedule-true");
    const dayInputs = allowedPlayerInputs(state, "day");
    expect(dayInputs).toContain("floor.pace");
    expect(dayInputs).toContain("weekPlan.makeTarget");
    expect(dayInputs).toContain("zoom.hireShiftLead");
  });

  it("builds scene model without financial fields on week board view", () => {
    const state = createSim(5, "schedule-true");
    const model = buildSceneModel(state, "week-plan");
    expect(model.scene).toBe("day");
    expect(model.weekPlanLocked).toBe(false);
    const board = projectWeekBoard(state, "week");
    expect(board.dueKits).toBeGreaterThan(0);
    expect(JSON.stringify(board)).not.toMatch(/cash|profit|revenue/i);
  });

  it("keeps golden headless month unchanged", () => {
    const month = simulateMonth(21, "schedule-true");
    expect(month.actuals.shippedKits).toBe(1800);
    expect(month.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
    expect(month.cashCents).toBe(2_376_000);
  });
});