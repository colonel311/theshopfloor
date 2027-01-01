import { describe, expect, it } from "vitest";
import {
  SCORECARD_ROLLING_WINDOW_WEEKS,
  advanceDay,
  applyWeekPlan,
  assertLedgerTies,
  boardSceneAllowed,
  buildSceneModel,
  commitPendingCrewAtRunWeek,
  commitPendingOvertimeAtRunWeek,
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
  rollingAverageUnlockSatisfied,
  rollingMetricAverages,
  serializeGame,
  serializeSimState,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
  simulateMonth,
  weeklyZoomUnlocked,
  weekScorecardFromWeekClose,
  zoomInToFloor,
  zoomSceneForPhase,
} from "../src/sim";
import type { SimState } from "../src/sim";

const STRONG = { scheduleRatio: 0.98, scrapRate: 0.02 };
const TERRIBLE = { scheduleRatio: 0.2, scrapRate: 0.02 };
const STEADY = { scheduleRatio: 0.93, scrapRate: 0.03 };
const OVERDRIVE = { scheduleRatio: 1.0, scrapRate: 0.01 };

function withMetrics(
  state: SimState,
  samples: readonly { scheduleRatio: number; scrapRate: number }[],
): SimState {
  return {
    ...state,
    zoomProgress: { ...state.zoomProgress, recentWeekMetrics: [...samples] },
  };
}

function withFullRolling(state: SimState): SimState {
  return withMetrics(
    state,
    Array.from({ length: SCORECARD_ROLLING_WINDOW_WEEKS }, () => STRONG),
  );
}

function hireAndHabits(state: SimState): SimState {
  let next = hireShiftLead(state);
  next = investSystemHabit(next, "standard-work");
  next = investSystemHabit(next, "visual-board");
  return next;
}

function unlockedBoard(state: SimState): SimState {
  const next = withFullRolling(hireAndHabits(state));
  return {
    ...next,
    zoomProgress: {
      ...next.zoomProgress,
      playbackScene: boardSceneAllowed(next.zoomProgress) ? "week" : "day",
    },
  };
}

function runCommittedWeek(
  state: SimState,
  plan: Parameters<typeof applyWeekPlan>[1],
  overtimeMinutes = 0,
): SimState {
  let next = applyWeekPlan(state, plan);
  next = setPendingOvertimeWeeks(next, 1, overtimeMinutes);
  next = commitPendingOvertimeAtRunWeek(next);
  next = commitPendingCrewAtRunWeek(setPendingCrewAtMold(next, 3));
  const days = next.industry.calendar.daysPerWeek;
  for (let d = 0; d < days; d += 1) {
    next = advanceDay(next);
  }
  return next;
}

const basePlan = (state: SimState) => ({
  makeTarget: state.weekPlan.makeTarget,
  overtimeMinutes: 0,
  pace: 1,
  scrapBias: 0,
  materialRefillGrams: state.weekPlan.materialRefillGrams,
  batchKits: state.weekPlan.batchKits,
  runOrder: state.weekPlan.runOrder,
});

describe("v0.6 zoom progression (rolling average unlock)", () => {
  it("blocks week board without rolling window even with lead and habits", () => {
    const state = hireAndHabits(createSim(3, "schedule-true"));
    expect(rollingAverageUnlockSatisfied(state.zoomProgress)).toBe(false);
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(false);
    expect(zoomSceneForPhase("week-plan", state.zoomProgress)).toBe("day");
  });

  it("blocks when rolling is full but shift lead missing", () => {
    let state = withFullRolling(createSim(4, "schedule-true"));
    state = investSystemHabit(state, "standard-work");
    state = investSystemHabit(state, "visual-board");
    expect(rollingAverageUnlockSatisfied(state.zoomProgress)).toBe(true);
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(false);
  });

  it("unlocks when rolling average, lead, and two habits all satisfied", () => {
    const state = unlockedBoard(createSim(6, "schedule-true"));
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(true);
    expect(zoomSceneForPhase("week-plan", state.zoomProgress)).toBe("week");
  });

  it("never unlocks with fewer than N closed weeks via engine", () => {
    let state = hireAndHabits(createSim(7, "schedule-true"));
    const planStrong = (s: SimState) => ({
      ...basePlan(s),
      makeTarget: "capacity" as const,
    });
    for (let w = 0; w < SCORECARD_ROLLING_WINDOW_WEEKS - 1; w += 1) {
      state = runCommittedWeek(state, planStrong(state), 600);
      expect(state.zoomProgress.recentWeekMetrics.length).toBe(w + 1);
      expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(false);
    }
  });

  it("unlocks after N steady strong weeks via engine", () => {
    let state = hireAndHabits(createSim(10, "schedule-true"));
    const steadyPlan = (s: SimState) => ({
      ...basePlan(s),
      makeTarget: "capacity" as const,
    });
    for (let w = 0; w < SCORECARD_ROLLING_WINDOW_WEEKS; w += 1) {
      state = runCommittedWeek(state, steadyPlan(state), 0);
    }
    expect(state.zoomProgress.recentWeekMetrics.length).toBe(SCORECARD_ROLLING_WINDOW_WEEKS);
    const avgs = rollingMetricAverages(state.zoomProgress.recentWeekMetrics)!;
    expect(avgs.scheduleRatio).toBeGreaterThanOrEqual(0.92);
    expect(avgs.scrapRate).toBeLessThanOrEqual(0.08);
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(true);
  });

  it("drops a terrible week from the rolling window after N closes", () => {
    let state = hireAndHabits(createSim(11, "schedule-true"));
    const strongPlan = (s: SimState) => ({
      ...basePlan(s),
      makeTarget: "capacity" as const,
    });
    const weakPlan = (s: SimState) => ({
      ...basePlan(s),
      makeTarget: 5,
    });
    state = runCommittedWeek(state, weakPlan(state), 0);
    state = runCommittedWeek(state, strongPlan(state), 600);
    state = runCommittedWeek(state, strongPlan(state), 600);
    state = runCommittedWeek(state, strongPlan(state), 600);
    expect(rollingAverageUnlockSatisfied(state.zoomProgress)).toBe(false);
    expect(state.zoomProgress.recentWeekMetrics[0]!.scheduleRatio).toBeLessThan(0.2);
    const cleared = withFullRolling({
      ...state,
      zoomProgress: { ...state.zoomProgress, recentWeekMetrics: state.zoomProgress.recentWeekMetrics },
    });
    expect(rollingAverageUnlockSatisfied(cleared.zoomProgress)).toBe(true);
  });

  it("overdrive week lifts rolling average faster than steady week after a bad close", () => {
    const afterBad = withMetrics(createSim(12, "schedule-true"), [
      STRONG,
      STRONG,
      TERRIBLE,
    ]);
    const steadyNext = withMetrics(afterBad, [
      STRONG,
      STRONG,
      TERRIBLE,
      STEADY,
    ]);
    const overdriveNext = withMetrics(afterBad, [
      STRONG,
      STRONG,
      TERRIBLE,
      OVERDRIVE,
    ]);
    const steadyAvg = rollingMetricAverages(steadyNext.zoomProgress.recentWeekMetrics)!;
    const overAvg = rollingMetricAverages(overdriveNext.zoomProgress.recentWeekMetrics)!;
    expect(overAvg.scheduleRatio).toBeGreaterThan(steadyAvg.scheduleRatio);
    expect(overAvg.scrapRate).toBeLessThan(steadyAvg.scrapRate);
  });

  it("tier 1 targets are stricter than tier 0 for the same week close", () => {
    const result = {
      weekIndex: 0,
      scheduleKits: 100,
      backlogIn: 0,
      dueKits: 100,
      shippedKits: 93,
      madeKits: 100,
      scrapKits: 8,
      backlogOut: 7,
      bankedKits: 0,
    };
    const at0 = weekScorecardFromWeekClose(result, 0);
    const at1 = weekScorecardFromWeekClose(result, 1);
    expect(at0.filter((l) => l.status === "green").length).toBeGreaterThan(
      at1.filter((l) => l.status === "green").length,
    );
  });

  it("allowlists zoom-in mid-week via isPlayerInputAllowed", () => {
    let state = unlockedBoard(createSim(9, "schedule-true"));
    state = advanceDay(state);
    const scene = zoomSceneForPhase("playback", state.zoomProgress);
    expect(state.zoomProgress.playbackScene).toBe("week");
    expect(isPlayerInputAllowed(state, scene, "zoom.zoomIn")).toBe(true);
    expect(allowedPlayerInputs(state, scene)).toContain("zoom.zoomIn");
  });

  it("posts zoom-in on the ledger without dollars in floor scene model", () => {
    let state = unlockedBoard(createSim(5, "schedule-true"));
    state = advanceDay(state);
    state = zoomInToFloor(state);
    assertLedgerTies(state);
    const board = buildSceneModel(state, "playback");
    expect(JSON.stringify(board)).not.toMatch(/\$/);
    expect(projectZoomProgress(state).weeklyZoomUnlocked).toBe(false);
  });

  it("round-trips rolling metrics through save", () => {
    const state = withFullRolling(hireShiftLead(createSim(8, "schedule-true")));
    const restored = persistGameThroughJson(8, "week-plan", 650, state);
    expect(restored.zoomProgress.recentWeekMetrics).toEqual(state.zoomProgress.recentWeekMetrics);
    expect(restored.zoomProgress.scorecardTier).toBe(0);
  });

  it("loads pre-v0.6 saves with empty rolling history and tier 0", () => {
    const state = createSim(11, "schedule-true");
    const blob = serializeGame(11, "week-plan", 650, state);
    const raw: Record<string, unknown> = JSON.parse(JSON.stringify(blob));
    const sim = raw.sim as Record<string, unknown>;
    delete sim.zoomProgress;
    const loaded = deserializeGame(parsePersistedGame(JSON.stringify(raw))).state;
    expect(loaded.zoomProgress).toEqual(defaultZoomProgress());
    expect(weeklyZoomUnlocked(loaded.zoomProgress)).toBe(false);
  });

  it("loads saves missing recentWeekMetrics as empty", () => {
    const base = serializeSimState(createSim(12, "schedule-true"));
    const restored = deserializeSimState({
      ...base,
      zoomProgress: {
        shiftLeadHired: true,
        shiftLeadHiredMonthIndex: 0,
        shiftLeadHiredDayNumber: 1,
        habits: { "standard-work": true, "visual-board": true },
        playbackScene: "day",
        floorBurnout: false,
        scorecardTier: 0,
      },
    } as Parameters<typeof deserializeSimState>[0]);
    expect(restored.zoomProgress.recentWeekMetrics).toEqual([]);
    expect(weeklyZoomUnlocked(restored.zoomProgress)).toBe(false);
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