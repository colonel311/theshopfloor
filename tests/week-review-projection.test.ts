import { describe, expect, it } from "vitest";
import { SYSTEM_HABITS } from "../src/data/systemHabits";
import {
  SCORECARD_ROLLING_WINDOW_WEEKS,
  advanceDay,
  applyWeekPlan,
  commitPendingCrewAtRunWeek,
  commitPendingOvertimeAtRunWeek,
  continueToNextMonth,
  createSim,
  deserializeSimState,
  guardBuyHabit,
  guardHireShiftLead,
  guardZoomIn,
  hireShiftLead,
  investSystemHabit,
  projectZoomProgress,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
  serializeSimState,
  simulateMonth,
  zoomInToFloor,
  zoomSceneForPhase,
  ZoomActionBlockedError,
} from "../src/sim";
import {
  weekBeatsTierTargets,
  weekCloseMetrics,
  weekMetricSampleWithoutOverdriveCredit,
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

function sceneForPhase(state: SimState, phase: "week-review" | "playback" | "week-plan" | "month-complete") {
  return zoomSceneForPhase(phase, state.zoomProgress);
}

function gateAccepts(
  state: SimState,
  scene: ReturnType<typeof sceneForPhase>,
  input: "zoom.hireShiftLead" | "zoom.investHabit" | "zoom.zoomIn",
  mutate: (s: SimState) => SimState,
): boolean {
  if (!isPlayerInputAllowed(state, scene, input)) {
    return false;
  }
  try {
    mutate(state);
    return true;
  } catch {
    return false;
  }
}

function expectActionsMatchGate(
  state: SimState,
  reviewPhase: "week-review" | "playback" | "week-plan" | "month-complete",
): void {
  const reviewScene = sceneForPhase(state, reviewPhase);
  const zoomInScene =
    state.clock.dayIndex > 0 && !state.monthClose
      ? sceneForPhase(state, "playback")
      : reviewScene;
  const view = projectZoomProgress(state);

  expect(view.actions.hireShiftLead.allowed).toBe(
    guardHireShiftLead(state, reviewScene).allowed,
  );
  expect(view.actions.hireShiftLead.allowed).toBe(
    gateAccepts(state, reviewScene, "zoom.hireShiftLead", hireShiftLead),
  );

  expect(view.actions.buyHabit.allowed).toBe(
    guardBuyHabit(
      state,
      reviewScene,
      SYSTEM_HABIT_UNOWNED_ID(state),
    ).allowed,
  );

  expect(view.actions.zoomIn.allowed).toBe(guardZoomIn(state, zoomInScene).allowed);
  expect(view.actions.zoomIn.allowed).toBe(
    gateAccepts(state, zoomInScene, "zoom.zoomIn", zoomInToFloor),
  );

  for (const habit of view.availableHabits) {
    const guard = guardBuyHabit(state, reviewScene, habit.id);
    expect(habit.canBuy).toBe(guard.allowed);
    if (!habit.owned) {
      expect(habit.canBuy).toBe(
        gateAccepts(state, reviewScene, "zoom.investHabit", (s) =>
          investSystemHabit(s, habit.id),
        ),
      );
    }
  }
}

function SYSTEM_HABIT_UNOWNED_ID(state: SimState) {
  return (
    SYSTEM_HABITS.find((habit) => !state.zoomProgress.habits[habit.id])?.id ??
    SYSTEM_HABITS[0]!.id
  );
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
      expect(view.rollingWindow.entries[i]!.weekNumber).toBe(metrics[i]!.weekIndex! + 1);
    }
  });

  it("savedByOverdrive is true only when capped beats tier and uncapped does not", () => {
    const tier = 0;
    const onTarget = weekCloseMetrics({
      weekIndex: 1,
      scheduleKits: 500,
      backlogIn: 0,
      dueKits: 500,
      madeKits: 500,
      shippedKits: 500,
      scrapKits: 0,
      backlogOut: 0,
      bankedKits: 0,
    });
    expect(weekBeatsTierTargets(onTarget, tier)).toBe(true);
    expect(weekSavedByOverdrive(onTarget, tier)).toBe(false);
    expect(weekMetricSampleWithoutOverdriveCredit(onTarget).scheduleRatio).toBe(
      onTarget.scheduleRatio,
    );

    const missed = weekCloseMetrics({
      weekIndex: 2,
      scheduleKits: 500,
      backlogIn: 0,
      dueKits: 500,
      madeKits: 200,
      shippedKits: 200,
      scrapKits: 0,
      backlogOut: 0,
      bankedKits: 0,
    });
    expect(weekSavedByOverdrive(missed, tier)).toBe(false);

    const rescued = weekCloseMetrics({
      weekIndex: 3,
      scheduleKits: 500,
      backlogIn: 0,
      dueKits: 500,
      madeKits: 700,
      shippedKits: 430,
      scrapKits: 0,
      backlogOut: 0,
      bankedKits: 0,
    });
    expect(weekBeatsTierTargets(rescued, tier)).toBe(true);
    expect(weekBeatsTierTargets(weekMetricSampleWithoutOverdriveCredit(rescued), tier)).toBe(
      false,
    );
    expect(weekSavedByOverdrive(rescued, tier)).toBe(true);
  });

  it("sets justClosedIndex at month-end week 4 before continue", () => {
    const state = simulateMonth(11, "schedule-true");
    expect(state.monthClose).not.toBeNull();
    expect(state.clock.dayIndex).toBeGreaterThan(0);
    const view = projectZoomProgress(state);
    expect(view.rollingWindow.justClosedIndex).toBe(view.rollingWindow.entries.length - 1);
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

  it("matches shared guards across scenarios", () => {
    expectActionsMatchGate(createSim(5, "schedule-true"), "week-review");

    let state = createSim(5, "schedule-true");
    state = hireShiftLead(state);
    expect(() => hireShiftLead(state)).toThrow(ZoomActionBlockedError);
    expectActionsMatchGate(state, "week-review");

    state = createSim(5, "schedule-true");
    state = hireShiftLead(state);
    state = investSystemHabit(state, "standard-work");
    state = investSystemHabit(state, "visual-board");
    for (let w = 0; w < 3; w += 1) {
      state = runCommittedWeek(state, "capacity");
      expectActionsMatchGate(state, "week-review");
    }

    let monthEnd = createSim(11, "schedule-true");
    for (let w = 0; w < 4; w += 1) {
      monthEnd = runCommittedWeek(monthEnd, "capacity");
    }
    expectActionsMatchGate(monthEnd, "month-complete");

    state = hireShiftLead(createSim(5, "schedule-true"));
    state = investSystemHabit(state, "standard-work");
    state = investSystemHabit(state, "visual-board");
    state = {
      ...state,
      zoomProgress: { ...state.zoomProgress, boardEarned: true, playbackScene: "week" },
    };
    state = runCommittedWeek(state, "capacity");
    state = applyWeekPlan(state, state.weekPlan);
    state = advanceDay(state);
    expectActionsMatchGate(state, "playback");
  });

  it("loads legacy metrics without kit fields as null labels", () => {
    const serialized = serializeSimState(createSim(3, "schedule-true")) as Record<string, unknown>;
    const sim = serialized.zoomProgress as Record<string, unknown>;
    sim.recentWeekMetrics = [{ scheduleRatio: 0.95, scrapRate: 0.02 }];
    serialized.weekResults = [];
    const restored = deserializeSimState(serialized as Parameters<typeof deserializeSimState>[0]);
    const view = projectZoomProgress(restored);
    expect(view.rollingWindow.entries[0]!.label).toBeNull();
    expect(view.rollingWindow.entries[0]!.weekNumber).toBeNull();
    expect(view.lastClosedWeek?.shippedKits).toBeNull();
    expect(view.lastClosedWeek?.dueKits).toBeNull();
    expect(view.lastClosedWeek?.weekNumber).toBeNull();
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