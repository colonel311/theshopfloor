import { describe, expect, it } from "vitest";
import {
  SCORECARD_ROLLING_WINDOW_WEEKS,
  advanceDay,
  applyWeekPlan,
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
  parsePersistedGame,
  persistGameThroughJson,
  serializeGame,
  serializeSimState,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
  simulateMonth,
  weeklyZoomUnlocked,
  zoomOutToBoard,
  zoomSceneForPhase,
} from "../src/sim";
import type { SimState } from "../src/sim";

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
  let next = applyWeekPlan(state, {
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
  return next;
}

function steadyMakeTarget(state: SimState): number {
  return Math.max(1, Math.ceil(state.weekDue * 0.93));
}

describe("v0.6 zoom progression (rolling average unlock)", () => {
  it("blocks without rolling window even with lead and habits", () => {
    const state = hireAndHabits(createSim(3, "schedule-true"));
    expect(rollingAverageUnlockSatisfied(state.zoomProgress)).toBe(false);
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(false);
    expect(zoomSceneForPhase("week-plan", state.zoomProgress)).toBe("day");
  });

  it("unlocks after N steady just-above-target weeks via engine", () => {
    let state = hireAndHabits(createSim(10, "schedule-true"));
    for (let w = 0; w < SCORECARD_ROLLING_WINDOW_WEEKS; w += 1) {
      state = runCommittedWeek(state, steadyMakeTarget(state), 0);
    }
    const avgs = rollingMetricAverages(state.zoomProgress.recentWeekMetrics)!;
    expect(avgs.scheduleRatio).toBeGreaterThanOrEqual(0.92);
    expect(avgs.scrapRate).toBeLessThanOrEqual(0.08);
    expect(state.zoomProgress.scorecardTier).toBe(0);
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(true);
  });

  it("does not ratchet tier on week close at steady 93% performance", () => {
    let state = hireAndHabits(createSim(14, "schedule-true"));
    for (let w = 0; w < SCORECARD_ROLLING_WINDOW_WEEKS; w += 1) {
      state = runCommittedWeek(state, steadyMakeTarget(state), 0);
    }
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(true);
    expect(state.zoomProgress.scorecardTier).toBe(0);
  });

  it("promotes tier only on zoom out to the week board", () => {
    let state = hireAndHabits(createSim(15, "schedule-true"));
    for (let w = 0; w < SCORECARD_ROLLING_WINDOW_WEEKS; w += 1) {
      state = runCommittedWeek(state, steadyMakeTarget(state), 0);
    }
    expect(state.zoomProgress.scorecardTier).toBe(0);
    state = {
      ...state,
      zoomProgress: { ...state.zoomProgress, playbackScene: "day" },
    };
    state = advanceDay(state);
    state = zoomOutToBoard(state);
    expect(state.zoomProgress.scorecardTier).toBe(1);
    expect(state.zoomProgress.playbackScene).toBe("week");
  });

  it("blocks unlock when a weak week sits in a full rolling window", () => {
    let state = hireAndHabits(createSim(11, "schedule-true"));
    for (let w = 0; w < SCORECARD_ROLLING_WINDOW_WEEKS - 1; w += 1) {
      state = runCommittedWeek(state, steadyMakeTarget(state), 0);
    }
    state = runCommittedWeek(state, 5, 0);
    expect(state.zoomProgress.recentWeekMetrics.length).toBe(SCORECARD_ROLLING_WINDOW_WEEKS);
    expect(rollingAverageUnlockSatisfied(state.zoomProgress)).toBe(false);
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(false);
  });

  it("overdrive week after weak week lifts schedule ratio more than steady-only (engine)", () => {
    const weakStart = runCommittedWeek(hireAndHabits(createSim(17, "schedule-true")), 5, 0);
    const steadyOnly = runCommittedWeek(weakStart, steadyMakeTarget(weakStart), 0);
    const weakAgain = runCommittedWeek(hireAndHabits(createSim(17, "schedule-true")), 5, 0);
    const withOverdrive = runCommittedWeek(weakAgain, steadyMakeTarget(weakAgain), 600);
    const steadyRatio = steadyOnly.zoomProgress.recentWeekMetrics.at(-1)!.scheduleRatio;
    const overRatio = withOverdrive.zoomProgress.recentWeekMetrics.at(-1)!.scheduleRatio;
    expect(overRatio).toBeGreaterThan(steadyRatio);
  });

  it("same rolling history unlocks at tier 0 but not if promoted to tier 1", () => {
    let state = hireAndHabits(createSim(16, "schedule-true"));
    for (let w = 0; w < SCORECARD_ROLLING_WINDOW_WEEKS; w += 1) {
      state = runCommittedWeek(state, steadyMakeTarget(state), 0);
    }
    const history = state.zoomProgress.recentWeekMetrics;
    expect(rollingAverageUnlockSatisfied({ ...defaultZoomProgress(), recentWeekMetrics: history })).toBe(
      true,
    );
    expect(
      rollingAverageUnlockSatisfied({
        ...defaultZoomProgress(),
        recentWeekMetrics: history,
        scorecardTier: 1,
      }),
    ).toBe(false);
  });

  it("loads pre-zoom-progress saves with empty metrics and tier 0", () => {
    const state = createSim(11, "schedule-true");
    const blob = serializeGame(11, "week-plan", 650, state);
    const raw: Record<string, unknown> = JSON.parse(JSON.stringify(blob));
    const sim = raw.sim as Record<string, unknown>;
    delete sim.zoomProgress;
    const loaded = deserializeGame(parsePersistedGame(JSON.stringify(raw))).state;
    expect(loaded.zoomProgress).toEqual(defaultZoomProgress());
  });

  it("loads zoom progress saves without scorecardTier as tier 0", () => {
    const base = serializeSimState(createSim(12, "schedule-true"));
    const restored = deserializeSimState({
      ...base,
      zoomProgress: {
        shiftLeadHired: false,
        shiftLeadHiredMonthIndex: null,
        shiftLeadHiredDayNumber: null,
        habits: {},
        playbackScene: "day",
        floorBurnout: false,
        recentWeekMetrics: [],
      },
    } as unknown as Parameters<typeof deserializeSimState>[0]);
    expect(restored.zoomProgress.scorecardTier).toBe(0);
    expect(restored.zoomProgress.recentWeekMetrics).toEqual([]);
  });

  it("round-trips rolling metrics through save after engine weeks", () => {
    let state = hireAndHabits(createSim(8, "schedule-true"));
    for (let w = 0; w < 2; w += 1) {
      state = runCommittedWeek(state, steadyMakeTarget(state), 0);
    }
    const restored = persistGameThroughJson(8, "week-plan", 650, state);
    expect(restored.zoomProgress.recentWeekMetrics).toEqual(state.zoomProgress.recentWeekMetrics);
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