import { isMonthReviewPending } from "./calendar";
import {
  maxScorecardTier,
  SCORECARD_PROGRESSION_TUNING,
  SCORECARD_ROLLING_WINDOW_WEEKS,
  scorecardTargetsForTier,
} from "../data/scorecardTargets";
import {
  HABITS_REQUIRED_FOR_WEEKLY_ZOOM,
  SHIFT_LEAD_HIRE,
  type SystemHabitId,
  habitDef,
} from "../data/systemHabits";
import { postAbnormalIdleLaborMinutes } from "./abnormalIdleLabor";
import { log } from "./actors";
import { credit, debit, post } from "./ledger";
import { asCents, centsToUnits } from "./money";
import { ZOOM_PROGRESSION_COSTS } from "./moraleEffects";
import { zoomInSeveranceCents } from "./zoomInPenalty";
import { clampMoraleScore } from "./overtimeMorale";
import {
  appendWeekMetricHistory,
  countWeeksAboveTarget,
  rollingAverageUnlockSatisfied,
  rollingMetricAverages,
  weekCloseMetrics,
} from "./weekScorecardMetrics";
import { isMostlyRed, weekPerformanceScorecard } from "./weekScorecard";
import {
  projectLastClosedWeek,
  projectRollingWindow,
  projectZoomReviewActions,
} from "./weekReviewProjection";
import type { SimState, WeekResult, ZoomProgressState } from "./types";
import { ZoomActionBlockedError } from "./zoomActionGuards";

export function defaultZoomProgress(): ZoomProgressState {
  return {
    shiftLeadHired: false,
    shiftLeadHiredMonthIndex: null,
    shiftLeadHiredDayNumber: null,
    habits: {},
    playbackScene: "day",
    floorBurnout: false,
    recentWeekMetrics: [],
    scorecardTier: 0,
    boardEarned: false,
  };
}

export function habitCount(progress: ZoomProgressState): number {
  return Object.keys(progress.habits).length;
}

export function weeklyZoomUnlocked(progress: ZoomProgressState): boolean {
  return (
    progress.boardEarned &&
    progress.shiftLeadHired &&
    habitCount(progress) >= HABITS_REQUIRED_FOR_WEEKLY_ZOOM
  );
}

/** Single guard — every path to the week board must respect this. */
export function boardSceneAllowed(progress: ZoomProgressState): boolean {
  return weeklyZoomUnlocked(progress) && !progress.floorBurnout;
}

export function effectivePlaybackScene(
  progress: ZoomProgressState,
): ZoomProgressState["playbackScene"] {
  if (progress.floorBurnout || !weeklyZoomUnlocked(progress)) {
    return "day";
  }
  return progress.playbackScene;
}

function playbackSceneAfterUnlock(progress: ZoomProgressState): ZoomProgressState["playbackScene"] {
  if (!boardSceneAllowed(progress)) {
    return "day";
  }
  if (weeklyZoomUnlocked(progress) && progress.playbackScene === "day") {
    return "week";
  }
  return effectivePlaybackScene(progress);
}

export function projectZoomProgress(state: SimState) {
  const progress = state.zoomProgress;
  const rolling = rollingMetricAverages(progress.recentWeekMetrics);
  const targets = scorecardTargetsForTier(progress.scorecardTier);
  return {
    shiftLeadHired: progress.shiftLeadHired,
    habitCount: habitCount(progress),
    habitsRequired: HABITS_REQUIRED_FOR_WEEKLY_ZOOM,
    weeklyZoomUnlocked: weeklyZoomUnlocked(progress),
    boardEarned: progress.boardEarned,
    playbackScene: effectivePlaybackScene(progress),
    nextZoomInSeveranceCents: weeklyZoomUnlocked(progress)
      ? zoomInSeveranceCents(state)
      : 0,
    systemsBlocked: state.starvation.systemsBlocked,
    habitIds: Object.keys(progress.habits) as SystemHabitId[],
    floorBurnout: progress.floorBurnout,
    rollingWeeksCounted: progress.recentWeekMetrics.length,
    rollingWeeksRequired: SCORECARD_ROLLING_WINDOW_WEEKS,
    rollingAverages: rolling,
    scorecardTier: progress.scorecardTier,
    scorecardTargets: targets,
    rollingAverageUnlockSatisfied: rollingAverageUnlockSatisfied(progress),
    rollingWeeksAboveTarget: countWeeksAboveTarget(progress.recentWeekMetrics, progress.scorecardTier),
    rollingWeeksAboveTargetRequired: SCORECARD_PROGRESSION_TUNING.minWeeksAboveTarget,
    weekPerformanceScorecard: weekPerformanceScorecard(state),
    rollingWindow: projectRollingWindow(state),
    lastClosedWeek: projectLastClosedWeek(state),
    ...(() => {
      const review = projectZoomReviewActions(state);
      return {
        actions: {
          hireShiftLead: review.hireShiftLead,
          buyHabit: review.buyHabit,
          zoomIn: review.zoomIn,
        },
        availableHabits: review.availableHabits,
      };
    })(),
  };
}

/**
 * Week close: append metrics; sole promotion path — earn board + bump tier when rolling beats current tier.
 */
export function applyWeekCloseZoomProgress(
  progress: ZoomProgressState,
  recorded: WeekResult,
): ZoomProgressState {
  const sample = weekCloseMetrics(recorded);
  let next: ZoomProgressState = {
    ...progress,
    recentWeekMetrics: appendWeekMetricHistory(progress.recentWeekMetrics, sample),
  };
  if (!next.boardEarned && rollingAverageUnlockSatisfied(next)) {
    next = {
      ...next,
      boardEarned: true,
      scorecardTier: Math.min(maxScorecardTier(), next.scorecardTier + 1),
    };
  }
  return next;
}

function assertCanInvest(state: SimState): void {
  if (isMonthReviewPending(state)) {
    throw new ZoomActionBlockedError("month_review_pending");
  }
  if (state.clock.dayIndex > 0) {
    throw new ZoomActionBlockedError("week_plan_locked");
  }
  if (state.starvation.systemsBlocked) {
    throw new ZoomActionBlockedError("systems_blocked");
  }
}

function postCashSpend(state: SimState, cents: number, memo: string, causeId: string): SimState {
  if (cents <= 0) {
    return state;
  }
  const units = centsToUnits(asCents(cents));
  return {
    ...state,
    cashCents: asCents(state.cashCents - cents),
    ledger: post(state.ledger, state.clock.dayNumber, memo, causeId, [
      debit("otherOperatingExpense", units),
      credit("cash", units),
    ]),
  };
}

function postSeveranceSpend(state: SimState, cents: number, causeId: string): SimState {
  if (cents <= 0) {
    return state;
  }
  const units = centsToUnits(asCents(cents));
  return {
    ...state,
    cashCents: asCents(state.cashCents - cents),
    ledger: post(state.ledger, state.clock.dayNumber, "Shift lead severance", causeId, [
      debit("severanceExpense", units),
      credit("cash", units),
    ]),
  };
}

export function investSystemHabit(state: SimState, habitId: SystemHabitId): SimState {
  if (state.zoomProgress.habits[habitId]) {
    throw new ZoomActionBlockedError("habit_already_owned");
  }
  assertCanInvest(state);
  const def = habitDef(habitId);
  let next = postCashSpend(
    state,
    def.cashCents,
    `System habit: ${def.label}`,
    `habit-${habitId}`,
  );
  const morale = clampMoraleScore(next.crew.morale - def.moraleCost);
  const idleMinutes = def.crewHours * 60;
  const habits = { ...next.zoomProgress.habits, [habitId]: true as const };
  next = {
    ...next,
    zoomProgress: {
      ...next.zoomProgress,
      habits,
      playbackScene: playbackSceneAfterUnlock({ ...next.zoomProgress, habits }),
    },
    crew: { ...next.crew, morale },
  };
  next = postAbnormalIdleLaborMinutes(
    next,
    idleMinutes,
    `System habit idle: ${def.label}`,
    `habit-idle-${habitId}`,
  );
  return log(
    next,
    "maintenance",
    "system-habit",
    next.actors.find((item) => item.id === "maintenance")?.lastDecisionId ?? null,
    `${def.label}: ${def.crewHours} crew-hours`,
  );
}

export function hireShiftLead(state: SimState): SimState {
  if (state.zoomProgress.shiftLeadHired) {
    throw new ZoomActionBlockedError("already_hired");
  }
  assertCanInvest(state);
  const def = SHIFT_LEAD_HIRE;
  let next = postCashSpend(state, def.cashCents, def.label, "shift-lead-hire");
  const morale = clampMoraleScore(next.crew.morale - def.moraleCost);
  const idleMinutes = def.crewHours * 60;
  next = {
    ...next,
    zoomProgress: (() => {
      const progress: ZoomProgressState = {
        ...next.zoomProgress,
        shiftLeadHired: true,
        shiftLeadHiredMonthIndex: next.clock.monthIndex,
        shiftLeadHiredDayNumber: next.clock.dayNumber,
      };
      return {
        ...progress,
        playbackScene: playbackSceneAfterUnlock(progress),
      };
    })(),
    crew: { ...next.crew, morale },
  };
  next = postAbnormalIdleLaborMinutes(next, idleMinutes, "Shift lead hire idle", "shift-lead-idle");
  return log(next, "hr", "shift-lead-hire", lastHrCause(next), def.label);
}

/** Zoom from week board down to the floor during a running week; priced in sim + ledger. */
export function zoomInToFloor(state: SimState): SimState {
  if (!weeklyZoomUnlocked(state.zoomProgress)) {
    throw new Error("Weekly zoom is not unlocked");
  }
  if (state.zoomProgress.playbackScene === "day") {
    return state;
  }
  const severanceCents = zoomInSeveranceCents(state);
  const moraleHit = ZOOM_PROGRESSION_COSTS.zoomInMoraleHit;
  const idleMinutes = ZOOM_PROGRESSION_COSTS.zoomInIdleMinutes;
  let next = postSeveranceSpend(state, severanceCents, "zoom-in-severance");
  const morale = clampMoraleScore(next.crew.morale - moraleHit);
  const scorecard = weekPerformanceScorecard(state);
  const burnout = isMostlyRed(scorecard);
  next = {
    ...next,
    zoomProgress: {
      ...next.zoomProgress,
      shiftLeadHired: false,
      shiftLeadHiredMonthIndex: null,
      shiftLeadHiredDayNumber: null,
      playbackScene: "day",
      boardEarned: false,
      recentWeekMetrics: [],
      floorBurnout: next.zoomProgress.floorBurnout || burnout,
    },
    crew: { ...next.crew, morale },
  };
  next = postAbnormalIdleLaborMinutes(next, idleMinutes, "Zoom in idle labor", "zoom-in-idle");
  return log(next, "floor", "zoom-in", null, "Down to the floor for hands-on work");
}

export function zoomOutToBoard(state: SimState): SimState {
  if (state.zoomProgress.floorBurnout) {
    throw new Error("Floor burnout blocks zoom out until the week recovers");
  }
  if (!weeklyZoomUnlocked(state.zoomProgress)) {
    throw new Error("Weekly zoom is not unlocked");
  }
  if (state.zoomProgress.playbackScene === "week") {
    return state;
  }
  return {
    ...state,
    zoomProgress: { ...state.zoomProgress, playbackScene: "week" },
  };
}

export function resetPlaybackZoomForWeek(state: SimState): SimState {
  const playbackScene = boardSceneAllowed(state.zoomProgress) ? "week" : "day";
  return {
    ...state,
    zoomProgress: { ...state.zoomProgress, playbackScene },
  };
}

function lastHrCause(state: SimState): string | null {
  return state.actors.find((item) => item.id === "hr")?.lastDecisionId ?? null;
}

/** Older saves missing `boardEarned`: keep week board when lead + habits already met (tier 0). */
export function grandfatherBoardEarned(progress: ZoomProgressState): boolean {
  return (
    progress.shiftLeadHired &&
    habitCount(progress) >= HABITS_REQUIRED_FOR_WEEKLY_ZOOM
  );
}

export { rollingAverageUnlockSatisfied, deriveBoardEarnedAtTierZero } from "./weekScorecardMetrics";