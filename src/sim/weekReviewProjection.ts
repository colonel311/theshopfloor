import {
  HABITS_REQUIRED_FOR_WEEKLY_ZOOM,
  SYSTEM_HABITS,
  type SystemHabitId,
  habitDef,
} from "../data/systemHabits";
import { isMonthReviewPending } from "./calendar";
import { isRunActive } from "./runLifecycle";
import type { SimState, ZoomProgressState } from "./types";
import { isWeekPlanLocked } from "./weekPlan";
import {
  weekBeatsTierTargets,
  weekCloseMetrics,
  weekSavedByOverdrive,
} from "./weekScorecardMetrics";
import {
  isMidWeek,
  isPlayerInputAllowed,
  type PlayerInputId,
  type ZoomScene,
  zoomSceneForPhase,
} from "./scene";

export type ZoomReviewBlockedReason =
  | "run_inactive"
  | "month_review_pending"
  | "week_plan_locked"
  | "wrong_scene"
  | "systems_blocked"
  | "already_hired"
  | "weekly_zoom_locked"
  | "already_on_floor"
  | "floor_burnout";

export interface RollingWindowWeek {
  readonly weekNumber: number;
  readonly label: string;
  readonly onTarget: boolean;
  readonly savedByOverdrive: boolean;
}

export interface RollingWindowProjection {
  readonly entries: readonly RollingWindowWeek[];
  readonly justClosedIndex: number | null;
}

export interface LastClosedWeekProjection {
  readonly weekNumber: number;
  readonly shippedKits: number;
  readonly dueKits: number;
  readonly onTarget: boolean;
}

export interface ZoomReviewActionProjection {
  readonly inputType: "hireShiftLead" | "buyHabit" | "zoomIn";
  readonly allowed: boolean;
  readonly blockedReason: ZoomReviewBlockedReason | null;
}

export interface AvailableHabitProjection {
  readonly id: SystemHabitId;
  readonly displayName: string;
  readonly owned: boolean;
  readonly canBuy: boolean;
  readonly blockedReason: ZoomReviewBlockedReason | null;
}

function habitCount(progress: ZoomProgressState): number {
  return Object.keys(progress.habits).length;
}

function weeklyZoomUnlocked(progress: ZoomProgressState): boolean {
  return (
    progress.boardEarned &&
    progress.shiftLeadHired &&
    habitCount(progress) >= HABITS_REQUIRED_FOR_WEEKLY_ZOOM
  );
}

function boardSceneAllowed(progress: ZoomProgressState): boolean {
  return weeklyZoomUnlocked(progress) && !progress.floorBurnout;
}

function effectivePlaybackScene(
  progress: ZoomProgressState,
): ZoomProgressState["playbackScene"] {
  if (progress.floorBurnout || !weeklyZoomUnlocked(progress)) {
    return "day";
  }
  return progress.playbackScene;
}

function weekReviewScene(state: SimState): ZoomScene {
  return zoomSceneForPhase("week-review", state.zoomProgress);
}

export function projectRollingWindow(state: SimState): RollingWindowProjection {
  const tier = state.zoomProgress.scorecardTier;
  const metrics = state.zoomProgress.recentWeekMetrics;
  const entries: RollingWindowWeek[] = metrics.map((sample) => {
    const weekNumber = sample.weekIndex + 1;
    return {
      weekNumber,
      label: `W${weekNumber}`,
      onTarget: weekBeatsTierTargets(sample, tier),
      savedByOverdrive: weekSavedByOverdrive(sample, tier),
    };
  });
  const justClosedIndex =
    state.clock.dayIndex === 0 && entries.length > 0 ? entries.length - 1 : null;
  return { entries, justClosedIndex };
}

export function projectLastClosedWeek(state: SimState): LastClosedWeekProjection | null {
  const last = state.weekResults.at(-1);
  if (last) {
    const sample = weekCloseMetrics(last);
    return {
      weekNumber: last.weekIndex + 1,
      shippedKits: last.shippedKits,
      dueKits: last.dueKits,
      onTarget: weekBeatsTierTargets(sample, state.zoomProgress.scorecardTier),
    };
  }
  const sample = state.zoomProgress.recentWeekMetrics.at(-1);
  if (!sample) {
    return null;
  }
  return {
    weekNumber: sample.weekIndex + 1,
    shippedKits: sample.shippedKits,
    dueKits: sample.dueKits,
    onTarget: weekBeatsTierTargets(sample, state.zoomProgress.scorecardTier),
  };
}

function blockedReasonForPlayerInput(
  state: SimState,
  scene: ZoomScene,
  input: PlayerInputId,
): ZoomReviewBlockedReason | null {
  if (isPlayerInputAllowed(state, scene, input)) {
    return null;
  }
  if (!isRunActive(state)) {
    return "run_inactive";
  }
  if (isMonthReviewPending(state)) {
    return "month_review_pending";
  }
  if (input === "zoom.investHabit" || input === "zoom.hireShiftLead") {
    if (isWeekPlanLocked(state)) {
      return "week_plan_locked";
    }
    if (state.starvation.systemsBlocked) {
      return "systems_blocked";
    }
    if (!(scene === "week" || !boardSceneAllowed(state.zoomProgress))) {
      return "wrong_scene";
    }
  }
  if (input === "zoom.zoomIn") {
    if (!isMidWeek(state)) {
      return "week_plan_locked";
    }
    if (!weeklyZoomUnlocked(state.zoomProgress)) {
      return "weekly_zoom_locked";
    }
    if (effectivePlaybackScene(state.zoomProgress) !== "week" || scene !== "week") {
      return "wrong_scene";
    }
  }
  return "wrong_scene";
}

function actionAllowedMatchesSim(
  state: SimState,
  scene: ZoomScene,
  input: PlayerInputId,
  extraPredicate?: () => ZoomReviewBlockedReason | null,
): ZoomReviewActionProjection {
  const inputType =
    input === "zoom.hireShiftLead"
      ? ("hireShiftLead" as const)
      : input === "zoom.investHabit"
        ? ("buyHabit" as const)
        : ("zoomIn" as const);
  const extra = extraPredicate?.() ?? null;
  if (extra) {
    return { inputType, allowed: false, blockedReason: extra };
  }
  const blockedReason = blockedReasonForPlayerInput(state, scene, input);
  const allowed = blockedReason === null;
  return { inputType, allowed, blockedReason };
}

export function projectZoomReviewActions(state: SimState): {
  readonly hireShiftLead: ZoomReviewActionProjection;
  readonly buyHabit: ZoomReviewActionProjection;
  readonly zoomIn: ZoomReviewActionProjection;
  readonly availableHabits: readonly AvailableHabitProjection[];
} {
  const scene = weekReviewScene(state);
  const hireShiftLead = actionAllowedMatchesSim(state, scene, "zoom.hireShiftLead");
  const buyHabit = actionAllowedMatchesSim(state, scene, "zoom.investHabit");
  const zoomIn = actionAllowedMatchesSim(state, scene, "zoom.zoomIn", () => {
    if (effectivePlaybackScene(state.zoomProgress) === "day") {
      return "already_on_floor";
    }
    return null;
  });
  const availableHabits: AvailableHabitProjection[] = SYSTEM_HABITS.map((habit) => {
    const owned = Boolean(state.zoomProgress.habits[habit.id]);
    if (owned) {
      return {
        id: habit.id,
        displayName: habitDef(habit.id).label,
        owned: true,
        canBuy: false,
        blockedReason: null,
      };
    }
    const blockedReason = blockedReasonForPlayerInput(state, scene, "zoom.investHabit");
    return {
      id: habit.id,
      displayName: habit.label,
      owned: false,
      canBuy: blockedReason === null,
      blockedReason,
    };
  });
  return { hireShiftLead, buyHabit, zoomIn, availableHabits };
}