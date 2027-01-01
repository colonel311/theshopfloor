import { describe, expect, it } from "vitest";
import {
  advanceDay,
  assertLedgerTies,
  buildSceneModel,
  computeDayEnd,
  createSim,
  defaultZoomProgress,
  deserializeGame,
  deserializeSimState,
  hireShiftLead,
  investSystemHabit,
  isPlayerInputAllowed,
  allowedPlayerInputs,
  parsePersistedGame,
  persistGameThroughJson,
  projectZoomProgress,
  serializeGame,
  serializeSimState,
  simulateMonth,
  weeklyZoomUnlocked,
  zoomInToFloor,
  zoomSceneForPhase,
} from "../src/sim";

describe("v0.6 zoom progression", () => {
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

  function unlockedBoard(state: ReturnType<typeof createSim>) {
    let next = hireShiftLead(state);
    next = investSystemHabit(next, "standard-work");
    next = investSystemHabit(next, "visual-board");
    return next;
  }

  it("allowlists zoom-in mid-week via isPlayerInputAllowed, not invest actions", () => {
    let state = unlockedBoard(createSim(9, "schedule-true"));
    state = advanceDay(state);
    expect(state.clock.dayIndex).toBeGreaterThan(0);
    const scene = zoomSceneForPhase("playback", state.zoomProgress);
    expect(state.zoomProgress.playbackScene).toBe("week");
    expect(isPlayerInputAllowed(state, scene, "zoom.zoomIn")).toBe(true);
    expect(allowedPlayerInputs(state, scene)).toContain("zoom.zoomIn");
    expect(isPlayerInputAllowed(state, scene, "zoom.hireShiftLead")).toBe(false);
  });

  it("posts zoom-in on the ledger and morale without dollars in floor view", () => {
    let state = unlockedBoard(createSim(5, "schedule-true"));
    const cashBefore = state.cashCents;
    const moraleBefore = state.crew.morale;
    expect(state.zoomProgress.playbackScene).toBe("week");
    state = advanceDay(state);
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(true);
    const scene = zoomSceneForPhase("playback", state.zoomProgress);
    expect(isPlayerInputAllowed(state, scene, "zoom.zoomIn")).toBe(true);
    state = zoomInToFloor(state);
    expect(state.cashCents).toBeLessThan(cashBefore);
    expect(state.crew.morale).toBeLessThan(moraleBefore);
    expect(state.zoomProgress.playbackScene).toBe("day");
    assertLedgerTies(state);
    const board = buildSceneModel(state, "playback");
    expect(JSON.stringify(board)).not.toMatch(/\$/);
    expect(state.zoomProgress.shiftLeadHired).toBe(false);
    expect(projectZoomProgress(state).weeklyZoomUnlocked).toBe(false);
  });

  it("round-trips zoom progress through save", () => {
    let state = createSim(8, "schedule-true");
    state = hireShiftLead(state);
    state = investSystemHabit(state, "standard-work");
    state = investSystemHabit(state, "preventive-maintenance");
    const restored = persistGameThroughJson(8, "week-plan", 650, state);
    expect(restored.zoomProgress).toEqual(state.zoomProgress);
  });

  it("zoom-in during playback survives commit to day end", () => {
    let state = unlockedBoard(createSim(21, "schedule-true"));
    state = advanceDay(state);
    const scene = zoomSceneForPhase("playback", state.zoomProgress);
    expect(isPlayerInputAllowed(state, scene, "zoom.zoomIn")).toBe(true);
    const cashBeforeZoom = state.cashCents;
    const dayStart = zoomInToFloor(state);
    expect(dayStart.zoomProgress.playbackScene).toBe("day");
    const { after } = computeDayEnd(dayStart);
    expect(after.zoomProgress.playbackScene).toBe("day");
    expect(after.cashCents).toBeLessThan(cashBeforeZoom);
  });

  it("loads pre-v0.6 saves without zoomProgress as locked floor defaults", () => {
    const state = createSim(11, "schedule-true");
    const blob = serializeGame(11, "week-plan", 650, state);
    const raw: Record<string, unknown> = JSON.parse(JSON.stringify(blob));
    const sim = raw.sim as Record<string, unknown>;
    delete sim.zoomProgress;
    const loaded = deserializeGame(parsePersistedGame(JSON.stringify(raw))).state;
    expect(loaded.zoomProgress).toEqual(defaultZoomProgress());
    expect(weeklyZoomUnlocked(loaded.zoomProgress)).toBe(false);
    expect(zoomSceneForPhase("week-plan", loaded.zoomProgress)).toBe("day");
  });

  it("ignores unknown habit ids on load for unlock count", () => {
    const base = serializeSimState(createSim(12, "schedule-true"));
    const restored = deserializeSimState({
      ...base,
      zoomProgress: {
        shiftLeadHired: true,
        shiftLeadHiredMonthIndex: null,
        shiftLeadHiredDayNumber: null,
        habits: { "not-a-real-habit": true, "standard-work": true },
        playbackScene: "week",
        floorBurnout: false,
      },
    } as Parameters<typeof deserializeSimState>[0]);
    expect(weeklyZoomUnlocked(restored.zoomProgress)).toBe(false);
    expect(restored.zoomProgress.habits).toEqual({ "standard-work": true });
  });

  it("keeps golden headless month unchanged when progression is untouched", () => {
    const month = simulateMonth(21, "schedule-true");
    expect(month.actuals.shippedKits).toBe(1800);
    expect(month.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
    expect(month.cashCents).toBe(2_376_000);
    expect(month.monthClose?.pnl.variances.find((v) => v.id === "materialUsage")?.amountCents).toBe(
      4_720,
    );
  });
});