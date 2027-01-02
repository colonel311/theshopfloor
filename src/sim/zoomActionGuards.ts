import type { SystemHabitId } from "../data/systemHabits";
import { isMonthReviewPending } from "./calendar";
import { isRunActive } from "./runLifecycle";
import type { ZoomScene } from "./scene";
import type { SimState } from "./types";
import { isWeekPlanLocked } from "./weekPlan";
import {
  boardSceneAllowed,
  effectivePlaybackScene,
  weeklyZoomUnlocked,
} from "./zoomProgressAccess";

export type ZoomReviewBlockedReason =
  | "run_inactive"
  | "month_review_pending"
  | "week_plan_locked"
  | "wrong_scene"
  | "systems_blocked"
  | "already_hired"
  | "habit_already_owned"
  | "weekly_zoom_locked"
  | "already_on_floor"
  | "floor_burnout";

export interface ZoomActionGuardResult {
  readonly allowed: boolean;
  readonly blockedReason: ZoomReviewBlockedReason | null;
}

export interface RollingWindowWeek {
  readonly weekNumber: number | null;
  readonly label: string | null;
  readonly onTarget: boolean;
  readonly savedByOverdrive: boolean;
}

export interface RollingWindowProjection {
  readonly entries: readonly RollingWindowWeek[];
  readonly justClosedIndex: number | null;
}

export interface LastClosedWeekProjection {
  readonly weekNumber: number | null;
  readonly shippedKits: number | null;
  readonly dueKits: number | null;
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

export class ZoomActionBlockedError extends Error {
  readonly blockedReason: ZoomReviewBlockedReason;

  constructor(blockedReason: ZoomReviewBlockedReason) {
    super(blockedReason);
    this.name = "ZoomActionBlockedError";
    this.blockedReason = blockedReason;
  }
}

function disallowed(reason: ZoomReviewBlockedReason): ZoomActionGuardResult {
  return { allowed: false, blockedReason: reason };
}

function allowed(): ZoomActionGuardResult {
  return { allowed: true, blockedReason: null };
}

function investSceneOk(state: SimState, scene: ZoomScene): boolean {
  return scene === "week" || !boardSceneAllowed(state.zoomProgress);
}

export function guardHireShiftLead(state: SimState, scene: ZoomScene): ZoomActionGuardResult {
  if (!isRunActive(state)) {
    return disallowed("run_inactive");
  }
  if (isMonthReviewPending(state)) {
    return disallowed("month_review_pending");
  }
  if (state.zoomProgress.shiftLeadHired) {
    return disallowed("already_hired");
  }
  if (isWeekPlanLocked(state)) {
    return disallowed("week_plan_locked");
  }
  if (state.starvation.systemsBlocked) {
    return disallowed("systems_blocked");
  }
  if (!investSceneOk(state, scene)) {
    return disallowed("wrong_scene");
  }
  return allowed();
}

export function guardBuyHabit(
  state: SimState,
  scene: ZoomScene,
  habitId: SystemHabitId,
): ZoomActionGuardResult {
  if (!isRunActive(state)) {
    return disallowed("run_inactive");
  }
  if (isMonthReviewPending(state)) {
    return disallowed("month_review_pending");
  }
  if (state.zoomProgress.habits[habitId]) {
    return disallowed("habit_already_owned");
  }
  if (isWeekPlanLocked(state)) {
    return disallowed("week_plan_locked");
  }
  if (state.starvation.systemsBlocked) {
    return disallowed("systems_blocked");
  }
  if (!investSceneOk(state, scene)) {
    return disallowed("wrong_scene");
  }
  return allowed();
}

export function guardZoomOut(state: SimState, scene: ZoomScene): ZoomActionGuardResult {
  if (!isRunActive(state)) {
    return disallowed("run_inactive");
  }
  if (isMonthReviewPending(state)) {
    return disallowed("month_review_pending");
  }
  if (state.zoomProgress.floorBurnout) {
    return disallowed("floor_burnout");
  }
  if (!weeklyZoomUnlocked(state.zoomProgress)) {
    return disallowed("weekly_zoom_locked");
  }
  if (effectivePlaybackScene(state.zoomProgress) !== "day") {
    return disallowed("wrong_scene");
  }
  if (scene !== "day") {
    return disallowed("wrong_scene");
  }
  return allowed();
}

export function assertZoomActionAllowed(result: ZoomActionGuardResult): void {
  if (!result.allowed && result.blockedReason) {
    throw new ZoomActionBlockedError(result.blockedReason);
  }
}

export function guardZoomIn(state: SimState, scene: ZoomScene): ZoomActionGuardResult {
  if (!isRunActive(state)) {
    return disallowed("run_inactive");
  }
  if (isMonthReviewPending(state)) {
    return disallowed("month_review_pending");
  }
  if (!isWeekPlanLocked(state)) {
    return disallowed("week_plan_locked");
  }
  if (state.zoomProgress.floorBurnout) {
    return disallowed("floor_burnout");
  }
  if (!weeklyZoomUnlocked(state.zoomProgress)) {
    return disallowed("weekly_zoom_locked");
  }
  if (effectivePlaybackScene(state.zoomProgress) === "day") {
    return disallowed("already_on_floor");
  }
  if (scene !== "week") {
    return disallowed("wrong_scene");
  }
  return allowed();
}
