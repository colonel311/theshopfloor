import { describe, expect, it } from "vitest";
import { SYSTEM_HABITS } from "../src/data/systemHabits";
import { scorecardTargetsForTier } from "../src/data/scorecardTargets";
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
  guardZoomOut,
  weeklyZoomUnlocked,
  hireShiftLead,
  investSystemHabit,
  isPlayerInputAllowed,
  projectZoomProgress,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
  serializeSimState,
  simulateMonth,
  zoomInToFloor,
  zoomOutToBoard,
  zoomSceneForPhase,
  ZoomActionBlockedError,
} from "../src/sim";
import {
  weekBeatsTierTargets,
  weekCloseMetrics,
  weekSavedByOverdrive,
} from "../src/sim/weekScorecardMetrics";
import type { SimState, ZoomProgressState } from "../src/sim";

const REQUIRED_WEEK_HABITS = {
  "standard-work": true,
  "visual-board": true,
} as const satisfies ZoomProgressState["habits"];
import { asCents } from "../src/sim/money";
import { miniaturesIndustry } from "../src/data/miniatures";

function afterMonthPause(state: SimState): SimState {
  return state.monthClose ? continueToNextMonth(state) : state;
}

function runCommittedWeek(
  state: SimState,
  makeTarget: SimState["weekPlan"]["makeTarget"],
  overtimeMinutes = 0,
  continueAfter = true,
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
  return continueAfter ? afterMonthPause(next) : next;
}

function sceneForPhase(
  state: SimState,
  phase: "week-review" | "playback" | "week-plan" | "month-complete",
) {
  return zoomSceneForPhase(phase, state.zoomProgress);
}

function gateAccepts(
  state: SimState,
  scene: ReturnType<typeof sceneForPhase>,
  input: "zoom.hireShiftLead" | "zoom.investHabit" | "zoom.zoomIn" | "zoom.zoomOut",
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

function unownedHabitId(state: SimState) {
  return (
    SYSTEM_HABITS.find((habit) => !state.zoomProgress.habits[habit.id])?.id ??
    SYSTEM_HABITS[0]!.id
  );
}

function expectAllActionsMatchProjection(
  state: SimState,
  reviewPhase: "week-review" | "playback" | "week-plan" | "month-complete",
): void {
  const reviewScene = sceneForPhase(state, reviewPhase);
  const zoomInScene =
    state.clock.dayIndex > 0 && !state.monthClose
      ? sceneForPhase(state, "playback")
      : reviewScene;
  const zoomOutScene =
    reviewPhase === "playback" || state.clock.dayIndex > 0
      ? sceneForPhase(state, "playback")
      : reviewScene;
  const view = projectZoomProgress(state);

  const hireGuard = guardHireShiftLead(state, reviewScene);
  expect(view.actions.hireShiftLead).toEqual({
    inputType: "hireShiftLead",
    allowed: hireGuard.allowed,
    blockedReason: hireGuard.blockedReason,
  });
  expect(view.actions.hireShiftLead.allowed).toBe(
    gateAccepts(state, reviewScene, "zoom.hireShiftLead", hireShiftLead),
  );

  const buyGuard = guardBuyHabit(state, reviewScene, unownedHabitId(state));
  expect(view.actions.buyHabit.allowed).toBe(buyGuard.allowed);
  expect(view.actions.buyHabit.blockedReason).toBe(buyGuard.blockedReason);
  expect(view.actions.buyHabit.allowed).toBe(
    gateAccepts(state, reviewScene, "zoom.investHabit", (s) =>
      investSystemHabit(s, unownedHabitId(s)),
    ),
  );

  const zoomInGuard = guardZoomIn(state, zoomInScene);
  expect(view.actions.zoomIn.allowed).toBe(zoomInGuard.allowed);
  expect(view.actions.zoomIn.blockedReason).toBe(zoomInGuard.blockedReason);
  expect(view.actions.zoomIn.allowed).toBe(
    gateAccepts(state, zoomInScene, "zoom.zoomIn", zoomInToFloor),
  );

  expect(guardZoomOut(state, zoomOutScene).allowed).toBe(
    gateAccepts(state, zoomOutScene, "zoom.zoomOut", zoomOutToBoard),
  );

  for (const habit of view.availableHabits) {
    const guard = guardBuyHabit(state, reviewScene, habit.id);
    expect(habit.canBuy).toBe(guard.allowed);
    expect(habit.blockedReason).toBe(guard.blockedReason);
    expect(gateAccepts(state, reviewScene, "zoom.investHabit", (s) =>
      investSystemHabit(s, habit.id),
    )).toBe(guard.allowed);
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
  });

  it("savedByOverdrive test A: extra make on target, shipped pace short", () => {
    const tier = 0;
    expect(scorecardTargetsForTier(tier).schedulePaceFactor).toBe(0.92);
    const sample = weekCloseMetrics({
      weekIndex: 1,
      scheduleKits: 500,
      backlogIn: 0,
      dueKits: 500,
      madeKits: 480,
      shippedKits: 400,
      scrapKits: 0,
      backlogOut: 0,
      bankedKits: 0,
    });
    expect(weekBeatsTierTargets(sample, tier)).toBe(true);
    expect(weekSavedByOverdrive(sample, tier)).toBe(true);
  });

  it("savedByOverdrive test B: shipped alone on target — not overdrive rescue", () => {
    const tier = 0;
    const sample = weekCloseMetrics({
      weekIndex: 2,
      scheduleKits: 500,
      backlogIn: 0,
      dueKits: 500,
      madeKits: 460,
      shippedKits: 460,
      scrapKits: 0,
      backlogOut: 0,
      bankedKits: 0,
    });
    expect(weekBeatsTierTargets(sample, tier)).toBe(true);
    expect(weekSavedByOverdrive(sample, tier)).toBe(false);
  });

  it("sets justClosedIndex at month-end week 4 before continue", () => {
    const state = simulateMonth(11, "schedule-true");
    expect(state.monthClose).not.toBeNull();
    const view = projectZoomProgress(state);
    expect(view.rollingWindow.justClosedIndex).toBe(view.rollingWindow.entries.length - 1);
  });

  it("blocks zoom out while month review is pending", () => {
    const closed = simulateMonth(11, "schedule-true");
    const state: SimState = {
      ...closed,
      zoomProgress: {
        ...closed.zoomProgress,
        boardEarned: true,
        shiftLeadHired: true,
        habits: REQUIRED_WEEK_HABITS,
        playbackScene: "day",
      },
    };
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(true);
    const scene = sceneForPhase(state, "month-complete");
    expect(guardZoomOut(state, scene).blockedReason).toBe("month_review_pending");
    expect(isPlayerInputAllowed(state, scene, "zoom.zoomOut")).toBe(false);
    expect(() => zoomOutToBoard(state)).toThrow(ZoomActionBlockedError);
  });

  it("zoomOutToBoard throws burnout and locked-board when stored scene is week", () => {
    const base = createSim(5, "schedule-true");
    const onWeek: SimState = {
      ...base,
      zoomProgress: {
        ...base.zoomProgress,
        playbackScene: "week",
        boardEarned: true,
        shiftLeadHired: true,
        habits: REQUIRED_WEEK_HABITS,
      },
    };
    const burnedOut: SimState = {
      ...onWeek,
      zoomProgress: { ...onWeek.zoomProgress, floorBurnout: true },
    };
    expect(() => zoomOutToBoard(burnedOut)).toThrow(ZoomActionBlockedError);
    expect(() => zoomOutToBoard(burnedOut)).toThrow("floor_burnout");

    const lockedWeek: SimState = {
      ...onWeek,
      zoomProgress: { ...onWeek.zoomProgress, boardEarned: false, playbackScene: "week" },
    };
    expect(weeklyZoomUnlocked(lockedWeek.zoomProgress)).toBe(false);
    expect(() => zoomOutToBoard(lockedWeek)).toThrow(ZoomActionBlockedError);
    expect(() => zoomOutToBoard(lockedWeek)).toThrow("weekly_zoom_locked");
  });

  it("zoomOutToBoard is a no-op when board is unlocked and stored scene is week", () => {
    let state = createSim(5, "schedule-true");
    state = hireShiftLead(state);
    state = investSystemHabit(state, "standard-work");
    state = investSystemHabit(state, "visual-board");
    state = {
      ...state,
      zoomProgress: { ...state.zoomProgress, boardEarned: true, playbackScene: "week" },
    };
    const once = zoomOutToBoard(state);
    const twice = zoomOutToBoard(once);
    expect(once).toBe(state);
    expect(twice).toBe(state);
    expect(state.zoomProgress.playbackScene).toBe("week");
  });

  it("matches projection to gate for burnout and low-cash scenarios", () => {
    let burnout = createSim(9, "schedule-true");
    burnout = hireShiftLead(burnout);
    burnout = investSystemHabit(burnout, "standard-work");
    burnout = investSystemHabit(burnout, "visual-board");
    burnout = {
      ...burnout,
      zoomProgress: {
        ...burnout.zoomProgress,
        boardEarned: true,
        floorBurnout: true,
        playbackScene: "day",
      },
    };
    expectAllActionsMatchProjection(burnout, "week-review");

    let broke = createSim(5, "schedule-true");
    broke = {
      ...broke,
      cashCents: asCents(miniaturesIndustry.starvation.starvedCashCents),
      starvation: { ...broke.starvation, systemsBlocked: true },
    };
    expectAllActionsMatchProjection(broke, "week-review");
  });

  it("matches shared guards across scenarios including month-end without continue", () => {
    expectAllActionsMatchProjection(createSim(5, "schedule-true"), "week-review");

    let state = createSim(5, "schedule-true");
    state = hireShiftLead(state);
    expectAllActionsMatchProjection(state, "week-review");

    state = createSim(5, "schedule-true");
    state = hireShiftLead(state);
    state = investSystemHabit(state, "standard-work");
    state = investSystemHabit(state, "visual-board");
    for (let w = 0; w < 3; w += 1) {
      state = runCommittedWeek(state, "capacity");
      expectAllActionsMatchProjection(state, "week-review");
    }

    let monthEnd = createSim(11, "schedule-true");
    for (let w = 0; w < 3; w += 1) {
      monthEnd = runCommittedWeek(monthEnd, "capacity");
    }
    monthEnd = runCommittedWeek(monthEnd, "capacity", 0, false);
    expect(monthEnd.monthClose).not.toBeNull();
    expectAllActionsMatchProjection(monthEnd, "month-complete");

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
    expectAllActionsMatchProjection(state, "playback");
  });

  it("loads legacy metrics without kit fields as null labels", () => {
    const serialized = serializeSimState(createSim(3, "schedule-true")) as Record<string, unknown>;
    const sim = serialized.zoomProgress as Record<string, unknown>;
    sim.recentWeekMetrics = [{ scheduleRatio: 0.95, scrapRate: 0.02 }];
    serialized.weekResults = [{ weekIndex: 3, dueKits: 500, shippedKits: 400 }];
    const restored = deserializeSimState(serialized as Parameters<typeof deserializeSimState>[0]);
    const view = projectZoomProgress(restored);
    expect(view.rollingWindow.entries[0]!.label).toBeNull();
    expect(view.rollingWindow.entries[0]!.weekNumber).toBeNull();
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