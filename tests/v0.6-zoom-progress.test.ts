import { describe, expect, it } from "vitest";
import {
  SCORECARD_PROGRESSION_TUNING,
  SCORECARD_ROLLING_WINDOW_WEEKS,
  advanceDay,
  allowedPlayerInputs,
  applyWeekPlan,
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
  rollingAverageUnlockSatisfied,
  rollingMetricAverages,
  commitPendingCrewAtRunWeek,
  commitPendingOvertimeAtRunWeek,
  continueToNextMonth,
  parsePersistedGame,
  persistGameThroughJson,
  projectZoomProgress,
  resetPlaybackZoomForWeek,
  serializeGame,
  serializeSimState,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
  simulateMonth,
  boardSceneAllowed,
  weeklyZoomUnlocked,
  zoomInToFloor,
  zoomOutToBoard,
  zoomSceneForPhase,
  scorecardTargetsForTier,
} from "../src/sim";
import {
  isMostlyGreen,
  weekScorecardFromWeekClose,
} from "../src/sim/weekScorecard";
import type { WeekMetricSample } from "../src/sim/weekScorecardMetrics";
import type { SimState } from "../src/sim";

function weekMetricEquals(a: WeekMetricSample, b: WeekMetricSample): boolean {
  return (
    a.scheduleRatio === b.scheduleRatio &&
    a.scrapRate === b.scrapRate &&
    a.weekIndex === b.weekIndex &&
    a.dueKits === b.dueKits &&
    a.madeKits === b.madeKits &&
    a.shippedKits === b.shippedKits
  );
}

function afterMonthPause(state: SimState): SimState {
  return state.monthClose ? continueToNextMonth(state) : state;
}

function hireAndHabits(state: SimState): SimState {
  let next = hireShiftLead(state);
  next = investSystemHabit(next, "standard-work");
  return investSystemHabit(next, "visual-board");
}

/** Lead, habits, earned flag, and week playback — week-board UI unlocked. */
function weekBoardUnlocked(state: SimState): SimState {
  const next = hireAndHabits(state);
  return {
    ...next,
    zoomProgress: {
      ...next.zoomProgress,
      boardEarned: true,
      playbackScene: "week",
    },
  };
}

function runCommittedWeek(
  state: SimState,
  makeTarget: SimState["weekPlan"]["makeTarget"],
  overtimeMinutes = 0,
  scrapBias = 0,
  materialRefillGrams?: SimState["weekPlan"]["materialRefillGrams"],
): SimState {
  let next = afterMonthPause(state);
  next = applyWeekPlan(next, {
    makeTarget,
    overtimeMinutes: 0,
    pace: 1,
    scrapBias,
    materialRefillGrams: materialRefillGrams ?? state.weekPlan.materialRefillGrams,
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
  const tier0 = scorecardTargetsForTier(0);
  return Math.max(1, Math.ceil(state.weekDue * (tier0.schedulePaceFactor + 0.03)));
}

/** Tier-0 schedule bar play after zoom-in: above tier 0, below tier 1 rolling bar. */
function tier0OnlyMakeTarget(state: SimState): number {
  const tier0 = scorecardTargetsForTier(0);
  const tier1 = scorecardTargetsForTier(1);
  const frac =
    tier0.schedulePaceFactor + (tier1.schedulePaceFactor - tier0.schedulePaceFactor) * 0.35;
  return makeTargetFrac(state, frac);
}

function makeTargetFrac(state: SimState, frac: number): number {
  return Math.max(1, Math.ceil(state.weekDue * frac));
}

function overdriveCapMakeTarget(state: SimState): number {
  const cap = SCORECARD_PROGRESSION_TUNING.overdriveCapPct / 100;
  return Math.max(1, Math.ceil(state.weekDue * cap));
}

function earnBoardViaEngine(seed: number): SimState {
  let state = hireAndHabits(createSim(seed, "schedule-true"));
  for (let w = 0; w < SCORECARD_ROLLING_WINDOW_WEEKS; w += 1) {
    state = runCommittedWeek(state, steadyMakeTarget(state), 0);
  }
  return state;
}

function commitGreenRecoveryWeek(state: SimState): SimState {
  let next = applyWeekPlan(state, {
    makeTarget: "capacity",
    overtimeMinutes: 600,
    pace: 1,
    scrapBias: 0,
    materialRefillGrams: state.weekPlan.materialRefillGrams,
    batchKits: state.weekPlan.batchKits,
    runOrder: state.weekPlan.runOrder,
  });
  next = setPendingOvertimeWeeks(next, 1, 600);
  next = commitPendingOvertimeAtRunWeek(next);
  next = commitPendingCrewAtRunWeek(setPendingCrewAtMold(next, 3));
  const days = next.industry.calendar.daysPerWeek;
  for (let d = 0; d < days; d += 1) {
    next = advanceDay(next);
  }
  return afterMonthPause(next);
}

function grandfatheredBurnoutBoard(seed: number): SimState {
  const base = serializeSimState(createSim(seed, "schedule-true"));
  return deserializeSimState({
    ...base,
    zoomProgress: {
      shiftLeadHired: true,
      shiftLeadHiredMonthIndex: 0,
      shiftLeadHiredDayNumber: 1,
      habits: { "standard-work": true, "visual-board": true },
      playbackScene: "day",
      floorBurnout: true,
    },
  } as unknown as Parameters<typeof deserializeSimState>[0]);
}

const OVERDRIVE_PREFIX_STEADY_WEEKS = SCORECARD_ROLLING_WINDOW_WEEKS - 2;
const OVERDRIVE_OT_MINUTES = 800;
/** Weak week target (below tier 0); seed 11 tuned for week-10 earn with awful still in-window. */
const OVERDRIVE_AWFUL_SCHEDULE_FRAC = 0.5;

/** Steady prefix → awful → overdrive or steady week → finish through `weekBudget` week closes. */
function runOverdriveEarnScript(
  seed: number,
  overdriveAfterAwful: boolean,
  weekBudget: number,
): { state: SimState; awfulWeekSample: WeekMetricSample } {
  let state = hireAndHabits(createSim(seed, "schedule-true"));
  let weeksRun = 0;
  for (; weeksRun < OVERDRIVE_PREFIX_STEADY_WEEKS; weeksRun += 1) {
    state = runCommittedWeek(state, steadyMakeTarget(state));
  }
  state = runCommittedWeek(state, makeTargetFrac(state, OVERDRIVE_AWFUL_SCHEDULE_FRAC));
  weeksRun += 1;
  const awfulWeekSample = state.zoomProgress.recentWeekMetrics.at(-1)!;
  state = runCommittedWeek(
    state,
    steadyMakeTarget(state),
    overdriveAfterAwful ? OVERDRIVE_OT_MINUTES : 0,
  );
  weeksRun += 1;
  while (weeksRun < weekBudget) {
    const makeTarget = overdriveAfterAwful
      ? overdriveCapMakeTarget(state)
      : steadyMakeTarget(state);
    state = runCommittedWeek(state, makeTarget);
    weeksRun += 1;
  }
  return { state, awfulWeekSample };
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
    expect(avgs.scheduleRatio).toBeGreaterThanOrEqual(tier0.schedulePaceFactor);
    expect(avgs.scheduleRatio).toBeLessThanOrEqual(tier0.schedulePaceFactor + 0.06);
    expect(avgs.scrapRate).toBeLessThanOrEqual(tier0.maxScrapRate);
    expect(state.zoomProgress.boardEarned).toBe(true);
    expect(state.zoomProgress.scorecardTier).toBe(1);
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(true);
  });

  it("promotes once at week close and keeps board and tier through later closes", () => {
    let state = earnBoardViaEngine(14);
    expect(state.zoomProgress.scorecardTier).toBe(1);
    state = resetPlaybackZoomForWeek(state);
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(true);
    expect(zoomSceneForPhase("week-plan", state.zoomProgress)).toBe("week");
    expect(buildSceneModel(state, "week-plan").scene).toBe("week");
    state = runCommittedWeek(state, steadyMakeTarget(state));
    state = runCommittedWeek(state, steadyMakeTarget(state));
    expect(state.zoomProgress.boardEarned).toBe(true);
    expect(state.zoomProgress.scorecardTier).toBe(1);
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(true);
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

  it("earns with awful week in rolling window when overdrive week follows it, not without overdrive", () => {
    const seed = 11;
    expect(SCORECARD_PROGRESSION_TUNING.capRollingScheduleRatioAtShippedDue).toBe(
      false,
    );
    const earnWeekBudget = 10;
    const pathA = runOverdriveEarnScript(seed, true, earnWeekBudget);
    const pathB = runOverdriveEarnScript(seed, false, earnWeekBudget);

    expect(pathA.state.zoomProgress.boardEarned).toBe(true);
    expect(pathB.state.zoomProgress.boardEarned).toBe(false);

    const tier0 = scorecardTargetsForTier(0);
    expect(pathA.awfulWeekSample.scheduleRatio).toBeLessThan(tier0.schedulePaceFactor);
    expect(
      pathA.state.zoomProgress.recentWeekMetrics.some((m) =>
        weekMetricEquals(m, pathA.awfulWeekSample),
      ),
    ).toBe(true);
    expect(weeklyZoomUnlocked(pathA.state.zoomProgress)).toBe(true);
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

  it("zoom-in clears earned; tier-0 play does not re-earn at tier 1, tier-1 bar does", () => {
    let state = earnBoardViaEngine(10);
    state = zoomOutToBoard(state);
    state = applyWeekPlan(state, state.weekPlan);
    state = commitPendingCrewAtRunWeek(setPendingCrewAtMold(state, 3));
    state = advanceDay(state);
    state = zoomInToFloor(state);
    expect(state.zoomProgress.boardEarned).toBe(false);
    expect(state.zoomProgress.scorecardTier).toBe(1);
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(false);
    expect(state.zoomProgress.recentWeekMetrics).toEqual([]);
    const daysLeft = state.industry.calendar.daysPerWeek - state.clock.dayIndex;
    for (let d = 0; d < daysLeft; d += 1) {
      state = advanceDay(state);
    }
    for (let w = 0; w < SCORECARD_ROLLING_WINDOW_WEEKS; w += 1) {
      if (!state.zoomProgress.shiftLeadHired) {
        state = hireShiftLead(state);
      }
      state = runCommittedWeek(state, tier0OnlyMakeTarget(state), 0);
    }
    expect(state.zoomProgress.boardEarned).toBe(false);
    expect(rollingAverageUnlockSatisfied(state.zoomProgress)).toBe(false);
    expect(state.zoomProgress.scorecardTier).toBe(1);
    const maxWeeks = SCORECARD_ROLLING_WINDOW_WEEKS + 8;
    const materialTopUp = 50_000;
    for (let w = 0; w < maxWeeks; w += 1) {
      if (!state.zoomProgress.shiftLeadHired) {
        state = hireShiftLead(state);
      }
      state = runCommittedWeek(
        state,
        overdriveCapMakeTarget(state),
        OVERDRIVE_OT_MINUTES,
        -0.3,
        materialTopUp,
      );
      if (state.zoomProgress.boardEarned) {
        break;
      }
    }
    expect(state.zoomProgress.boardEarned).toBe(true);
    expect(state.zoomProgress.scorecardTier).toBe(2);
  });

  it("grandfathers legacy saves with lead and habits to board access at tier 0", () => {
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
    expect(restored.zoomProgress.boardEarned).toBe(true);
    expect(weeklyZoomUnlocked(restored.zoomProgress)).toBe(true);
  });

  it("grandfathered save with floorBurnout stays on floor", () => {
    const restored = grandfatheredBurnoutBoard(12);
    expect(restored.zoomProgress.boardEarned).toBe(true);
    expect(weeklyZoomUnlocked(restored.zoomProgress)).toBe(true);
    expect(boardSceneAllowed(restored.zoomProgress)).toBe(false);
    expect(zoomSceneForPhase("week-plan", restored.zoomProgress)).toBe("day");
  });

  it("returns week board when burnout clears while boardEarned stays true", () => {
    let state = grandfatheredBurnoutBoard(21);
    expect(state.zoomProgress.boardEarned).toBe(true);
    expect(state.zoomProgress.floorBurnout).toBe(true);
    expect(boardSceneAllowed(state.zoomProgress)).toBe(false);
    let closedGreen = false;
    for (let attempt = 0; attempt < 5 && state.zoomProgress.floorBurnout; attempt += 1) {
      state = commitGreenRecoveryWeek(state);
      const week = state.weekResults.at(-1);
      expect(week).toBeDefined();
      if (isMostlyGreen(weekScorecardFromWeekClose(week!))) {
        closedGreen = true;
      }
    }
    expect(closedGreen).toBe(true);
    expect(state.zoomProgress.floorBurnout).toBe(false);
    expect(state.zoomProgress.boardEarned).toBe(true);
    expect(boardSceneAllowed(state.zoomProgress)).toBe(true);
  });

  it("legacy save without shift lead stays locked without boardEarned field", () => {
    const base = serializeSimState(createSim(12, "schedule-true"));
    const restored = deserializeSimState({
      ...base,
      zoomProgress: {
        shiftLeadHired: false,
        habits: { "standard-work": true, "visual-board": true },
        playbackScene: "day",
        floorBurnout: false,
      },
    } as unknown as Parameters<typeof deserializeSimState>[0]);
    expect(restored.zoomProgress.boardEarned).toBe(false);
    expect(weeklyZoomUnlocked(restored.zoomProgress)).toBe(false);
  });

  it("allowlists zoom-in mid-week via isPlayerInputAllowed, not invest actions", () => {
    let state = weekBoardUnlocked(createSim(9, "schedule-true"));
    state = advanceDay(state);
    expect(state.clock.dayIndex).toBeGreaterThan(0);
    const scene = zoomSceneForPhase("playback", state.zoomProgress);
    expect(state.zoomProgress.playbackScene).toBe("week");
    expect(isPlayerInputAllowed(state, scene, "zoom.zoomIn")).toBe(true);
    expect(allowedPlayerInputs(state, scene)).toContain("zoom.zoomIn");
    expect(isPlayerInputAllowed(state, scene, "zoom.hireShiftLead")).toBe(false);
  });

  it("posts zoom-in on the ledger and morale without dollars in floor view", () => {
    let state = weekBoardUnlocked(createSim(5, "schedule-true"));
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
    expect(state.zoomProgress.boardEarned).toBe(false);
    expect(projectZoomProgress(state).weeklyZoomUnlocked).toBe(false);
  });

  it("zoom-in during playback survives commit to day end", () => {
    let state = weekBoardUnlocked(createSim(21, "schedule-true"));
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
        boardEarned: true,
        scorecardTier: 0,
        recentWeekMetrics: [],
      },
    } as unknown as Parameters<typeof deserializeSimState>[0]);
    expect(weeklyZoomUnlocked(restored.zoomProgress)).toBe(false);
    expect(restored.zoomProgress.habits).toEqual({ "standard-work": true });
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

  it("round-trips zoom progress through save", () => {
    const state = earnBoardViaEngine(8);
    const restored = persistGameThroughJson(8, "week-plan", 650, state);
    expect(restored.zoomProgress.boardEarned).toBe(true);
    expect(restored.zoomProgress.scorecardTier).toBe(state.zoomProgress.scorecardTier);
    expect(restored.zoomProgress.recentWeekMetrics).toEqual(
      state.zoomProgress.recentWeekMetrics,
    );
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