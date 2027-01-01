import { describe, expect, it } from "vitest";
import {
  SCORECARD_PROGRESSION_TUNING,
  SCORECARD_ROLLING_WINDOW_WEEKS,
  advanceDay,
  applyWeekPlan,
  buildSceneModel,
  createSim,
  defaultZoomProgress,
  deserializeGame,
  deserializeSimState,
  hireShiftLead,
  investSystemHabit,
  rollingAverageUnlockSatisfied,
  rollingMetricAverages,
  commitPendingCrewAtRunWeek,
  commitPendingOvertimeAtRunWeek,
  continueToNextMonth,
  parsePersistedGame,
  persistGameThroughJson,
  resetPlaybackZoomForWeek,
  serializeGame,
  serializeSimState,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
  simulateMonth,
  weeklyZoomUnlocked,
  zoomInToFloor,
  zoomSceneForPhase,
  scorecardTargetsForTier,
} from "../src/sim";
import type { SimState } from "../src/sim";

function afterMonthPause(state: SimState): SimState {
  return state.monthClose ? continueToNextMonth(state) : state;
}

function hireAndHabits(state: SimState): SimState {
  let next = hireShiftLead(state);
  next = investSystemHabit(next, "standard-work");
  return investSystemHabit(next, "visual-board");
}

function runCommittedWeek(
  state: SimState,
  makeTarget: SimState["weekPlan"]["makeTarget"],
  overtimeMinutes = 0,
): SimState {
  let next = afterMonthPause(state);
  next = applyWeekPlan(next, {
    makeTarget,
    overtimeMinutes: 0,
    pace: 1,
    scrapBias: 0,
    materialRefillGrams: state.weekPlan.materialRefillGrams,
    batchKits: state.weekPlan.batchKits,
    runOrder: state.weekPlan.runOrder,
  });
  next = setPendingOvertimeWeeks(next, 1, overtimeMinutes);
  next = commitPendingOvertimeAtRunWeek(next);
  next = commitPendingCrewAtRunWeek(setPendingCrewAtMold(next, 3));
  const days = next.industry.calendar.daysPerWeek;
  for (let d = 0; d < days; d += 1) {
    next = advanceDay(next);
  }
  return afterMonthPause(next);
}

function steadyMakeTarget(state: SimState): number {
  return Math.max(1, Math.ceil(state.weekDue * 0.98));
}

function makeTargetFrac(state: SimState, frac: number): number {
  return Math.max(1, Math.ceil(state.weekDue * frac));
}

function earnBoardViaEngine(seed: number): SimState {
  let state = hireAndHabits(createSim(seed, "schedule-true"));
  for (let w = 0; w < SCORECARD_ROLLING_WINDOW_WEEKS; w += 1) {
    state = runCommittedWeek(state, steadyMakeTarget(state), 0);
  }
  return state;
}

describe("v0.6 zoom progression (rolling earn board)", () => {
  it("blocks board access without earned promotion even with lead and habits", () => {
    const state = hireAndHabits(createSim(3, "schedule-true"));
    expect(state.zoomProgress.boardEarned).toBe(false);
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(false);
    expect(zoomSceneForPhase("week-plan", state.zoomProgress)).toBe("day");
  });

  it("earns board after multi-month steady play fills the six-week window", () => {
    const state = earnBoardViaEngine(10);
    expect(state.clock.monthIndex).toBeGreaterThanOrEqual(1);
    expect(state.zoomProgress.recentWeekMetrics.length).toBe(
      SCORECARD_PROGRESSION_TUNING.rollingWindowWeeks,
    );
    const avgs = rollingMetricAverages(state.zoomProgress.recentWeekMetrics)!;
    const tier0 = scorecardTargetsForTier(0);
    expect(avgs.scheduleRatio).toBeGreaterThanOrEqual(tier0.schedulePaceFactor - 0.02);
    expect(state.zoomProgress.boardEarned).toBe(true);
    expect(state.zoomProgress.scorecardTier).toBe(1);
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(true);
  });

  it("promotes once at week close and keeps board next week despite stricter tier bar", () => {
    let state = earnBoardViaEngine(14);
    expect(state.zoomProgress.scorecardTier).toBe(1);
    state = resetPlaybackZoomForWeek(state);
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(true);
    expect(zoomSceneForPhase("week-plan", state.zoomProgress)).toBe("week");
    expect(buildSceneModel(state, "week-plan").scene).toBe("week");
  });

  it("does not earn when only two great weeks and four below-target weeks fill the window", () => {
    let state = hireAndHabits(createSim(11, "schedule-true"));
    const strong = (s: SimState) => makeTargetFrac(s, 0.98);
    const weak = (s: SimState) => makeTargetFrac(s, 0.72);
    state = runCommittedWeek(state, strong(state));
    state = runCommittedWeek(state, strong(state));
    for (let w = 0; w < SCORECARD_ROLLING_WINDOW_WEEKS - 2; w += 1) {
      state = runCommittedWeek(state, weak(state));
    }
    expect(rollingAverageUnlockSatisfied(state.zoomProgress)).toBe(false);
    expect(state.zoomProgress.boardEarned).toBe(false);
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(false);
  });

  it("recovers earn after an awful week with overdrive-heavy follow-up weeks", () => {
    let state = hireAndHabits(createSim(10, "schedule-true"));
    state = runCommittedWeek(state, makeTargetFrac(state, 0.35), 0);
    state = runCommittedWeek(state, steadyMakeTarget(state), 550);
    const maxWeeks = SCORECARD_ROLLING_WINDOW_WEEKS + 2;
    for (let w = 0; w < maxWeeks; w += 1) {
      state = runCommittedWeek(state, steadyMakeTarget(state), 0);
      if (state.zoomProgress.boardEarned) {
        break;
      }
    }
    expect(state.zoomProgress.boardEarned).toBe(true);
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(true);
  });

  it("overdrive week after weak week lifts made-vs-plan schedule ratio more than steady-only", () => {
    const weakStart = runCommittedWeek(hireAndHabits(createSim(17, "schedule-true")), 5, 0);
    const steadyOnly = runCommittedWeek(weakStart, steadyMakeTarget(weakStart), 0);
    const weakAgain = runCommittedWeek(hireAndHabits(createSim(17, "schedule-true")), 5, 0);
    const withOverdrive = runCommittedWeek(weakAgain, steadyMakeTarget(weakAgain), 600);
    const steadyRatio = steadyOnly.zoomProgress.recentWeekMetrics.at(-1)!.scheduleRatio;
    const overRatio = withOverdrive.zoomProgress.recentWeekMetrics.at(-1)!.scheduleRatio;
    expect(overRatio).toBeGreaterThan(steadyRatio);
  });

  it("zoom-in clears earned until rolling promotion at current tier", () => {
    let state = earnBoardViaEngine(15);
    state = {
      ...state,
      zoomProgress: { ...state.zoomProgress, playbackScene: "week" },
    };
    state = zoomInToFloor(state);
    expect(state.zoomProgress.boardEarned).toBe(false);
    expect(state.zoomProgress.scorecardTier).toBe(1);
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(false);
    const tier1 = scorecardTargetsForTier(1);
    const makeForTier1 = (s: SimState) =>
      Math.max(1, Math.ceil(s.weekDue * (tier1.schedulePaceFactor + 0.04)));
    const maxWeeks = SCORECARD_ROLLING_WINDOW_WEEKS + 4;
    for (let w = 0; w < maxWeeks; w += 1) {
      if (!state.zoomProgress.shiftLeadHired) {
        state = hireShiftLead(state);
      }
      state = runCommittedWeek(state, makeForTier1(state), 350);
      if (state.zoomProgress.boardEarned) {
        break;
      }
    }
    expect(state.zoomProgress.boardEarned).toBe(true);
    expect(state.zoomProgress.scorecardTier).toBe(2);
  });

  it("loads legacy zoom progress without earn fields using tier-0 derive", () => {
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
      },
    } as unknown as Parameters<typeof deserializeSimState>[0]);
    expect(restored.zoomProgress.scorecardTier).toBe(0);
    expect(restored.zoomProgress.recentWeekMetrics).toEqual([]);
    expect(restored.zoomProgress.boardEarned).toBe(false);
  });

  it("loads pre-zoom-progress saves as defaults", () => {
    const state = createSim(11, "schedule-true");
    const blob = serializeGame(11, "week-plan", 650, state);
    const raw: Record<string, unknown> = JSON.parse(JSON.stringify(blob));
    const sim = raw.sim as Record<string, unknown>;
    delete sim.zoomProgress;
    const loaded = deserializeGame(parsePersistedGame(JSON.stringify(raw))).state;
    expect(loaded.zoomProgress).toEqual(defaultZoomProgress());
  });

  it("round-trips boardEarned through save", () => {
    const state = earnBoardViaEngine(8);
    const restored = persistGameThroughJson(8, "week-plan", 650, state);
    expect(restored.zoomProgress.boardEarned).toBe(true);
    expect(restored.zoomProgress.scorecardTier).toBe(state.zoomProgress.scorecardTier);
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