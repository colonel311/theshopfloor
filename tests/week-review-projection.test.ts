import { describe, expect, it } from "vitest";
import {
  SCORECARD_PROGRESSION_TUNING,
  SCORECARD_ROLLING_WINDOW_WEEKS,
  advanceDay,
  applyWeekPlan,
  commitPendingCrewAtRunWeek,
  commitPendingOvertimeAtRunWeek,
  continueToNextMonth,
  createSim,
  hireShiftLead,
  investSystemHabit,
  projectZoomProgress,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
  simulateMonth,
  zoomInToFloor,
  zoomSceneForPhase,
} from "../src/sim";
import {
  weekBeatsTierTargets,
  weekCloseMetrics,
  weekSavedByOverdrive,
} from "../src/sim/weekScorecardMetrics";
import type { SimState } from "../src/sim";
import { isPlayerInputAllowed } from "../src/sim/scene";

function afterMonthPause(state: SimState): SimState {
  return state.monthClose ? continueToNextMonth(state) : state;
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
    materialRefillGrams: next.weekPlan.materialRefillGrams,
    batchKits: next.weekPlan.batchKits,
    runOrder: next.weekPlan.runOrder,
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

function weekReviewScene(state: SimState) {
  return zoomSceneForPhase("week-review", state.zoomProgress);
}

function dispatchSucceeds(mutate: (state: SimState) => SimState, state: SimState): boolean {
  try {
    mutate(state);
    return true;
  } catch {
    return false;
  }
}

describe("week-review projection", () => {
  it("orders rolling window oldest to newest and caps at six entries", () => {
    let state = createSim(11, "schedule-true");
    const windowSize = SCORECARD_ROLLING_WINDOW_WEEKS;
    for (let w = 0; w < windowSize + 2; w += 1) {
      state = runCommittedWeek(state, "capacity");
    }
    const view = projectZoomProgress(state);
    expect(view.rollingWindow.entries.length).toBe(windowSize);
    const metrics = state.zoomProgress.recentWeekMetrics;
    expect(metrics.length).toBe(windowSize);
    for (let i = 0; i < windowSize; i += 1) {
      expect(view.rollingWindow.entries[i]!.weekNumber).toBe(metrics[i]!.weekIndex + 1);
      expect(view.rollingWindow.entries[i]!.label).toBe(
        `W${metrics[i]!.weekIndex + 1}`,
      );
    }
    expect(view.rollingWindow.entries[0]!.weekNumber).toBe(metrics[0]!.weekIndex + 1);
    expect(view.rollingWindow.entries.at(-1)!.weekNumber).toBe(metrics.at(-1)!.weekIndex + 1);
  });

  it("marks savedByOverdrive when production exceeds the overdrive cap", () => {
    const cap = SCORECARD_PROGRESSION_TUNING.overdriveCapPct / 100;
    const due = 500;
    const made = Math.ceil(due * (cap + 0.05));
    const sample = weekCloseMetrics({
      weekIndex: 4,
      scheduleKits: due,
      backlogIn: 0,
      dueKits: due,
      madeKits: made,
      shippedKits: made,
      scrapKits: 0,
      backlogOut: 0,
      bankedKits: 0,
    });
    const tier = 0;
    expect(weekSavedByOverdrive(sample, tier)).toBe(true);
    expect(weekBeatsTierTargets(sample, tier)).toBe(true);
  });

  it("clears rolling window after zoom-in while scorecardTier stays", () => {
    let state = createSim(3, "schedule-true");
    state = hireShiftLead(state);
    state = investSystemHabit(state, "standard-work");
    state = investSystemHabit(state, "visual-board");
    for (let w = 0; w < SCORECARD_ROLLING_WINDOW_WEEKS; w += 1) {
      state = runCommittedWeek(state, "capacity");
    }
    const tierBefore = state.zoomProgress.scorecardTier;
    expect(state.zoomProgress.recentWeekMetrics.length).toBeGreaterThan(0);
    state = {
      ...state,
      zoomProgress: { ...state.zoomProgress, boardEarned: true, playbackScene: "week" },
    };
    state = runCommittedWeek(state, "capacity");
    state = zoomInToFloor(state);
    const view = projectZoomProgress(state);
    expect(view.rollingWindow.entries).toEqual([]);
    expect(view.scorecardTier).toBe(tierBefore);
  });

  it("matches sim accept/reject for hire, habit buy, and zoom-in", () => {
    let state = createSim(5, "schedule-true");
    const scene = weekReviewScene(state);
    let view = projectZoomProgress(state);
    const hireAllowed =
      isPlayerInputAllowed(state, scene, "zoom.hireShiftLead") &&
      dispatchSucceeds(hireShiftLead, state);
    expect(view.actions.hireShiftLead.allowed).toBe(hireAllowed);
    for (const habit of view.availableHabits) {
      const simOk =
        isPlayerInputAllowed(state, scene, "zoom.investHabit") &&
        dispatchSucceeds((s) => investSystemHabit(s, habit.id), state);
      expect(habit.canBuy).toBe(simOk);
    }

    state = hireShiftLead(state);
    state = investSystemHabit(state, "standard-work");
    state = investSystemHabit(state, "visual-board");
    for (let w = 0; w < SCORECARD_ROLLING_WINDOW_WEEKS; w += 1) {
      state = runCommittedWeek(state, "capacity");
    }
    state = {
      ...state,
      zoomProgress: { ...state.zoomProgress, boardEarned: true, playbackScene: "week" },
    };
    state = runCommittedWeek(state, "capacity");
    const midWeekScene = zoomSceneForPhase("playback", state.zoomProgress);
    view = projectZoomProgress(state);
    const simZoomIn =
      isPlayerInputAllowed(state, midWeekScene, "zoom.zoomIn") &&
      dispatchSucceeds(zoomInToFloor, state);
    expect(view.actions.zoomIn.allowed).toBe(simZoomIn);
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