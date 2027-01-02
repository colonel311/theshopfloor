import { isMonthReviewPending } from "./calendar";
import { isRunActive } from "./runLifecycle";
import { SYSTEM_HABITS, type SystemHabitId } from "../data/systemHabits";
import type { SimState, ZoomProgressState } from "./types";
import { isWeekPlanLocked } from "./weekPlan";
import { projectFloor, type FloorView } from "./views";
import {
  guardBuyHabit,
  guardHireShiftLead,
  guardZoomIn,
} from "./zoomActionGuards";
import {
  boardSceneAllowed,
  effectivePlaybackScene,
  weeklyZoomUnlocked,
} from "./zoomProgress";

/** Player-facing zoom place: floor (day) or scheduling board (week). */
export type ZoomScene = "day" | "week";

/** UI transition between scenes; Kiln may replace animation. */
export type ZoomTransition = "stable" | "active";

export type GamePhase = "week-plan" | "playback" | "week-review" | "month-complete";

export type PlayerInputId =
  | "weekPlan.makeTarget"
  | "weekPlan.materialRefill"
  | "weekPlan.overtimeCommit"
  | "weekPlan.batchKits"
  | "weekPlan.runOrder"
  | "floor.pace"
  | "floor.crew"
  | "floor.maintenance"
  | "floor.scrapBias"
  | "zoom.investHabit"
  | "zoom.hireShiftLead"
  | "zoom.zoomIn"
  | "zoom.zoomOut";

export interface SceneModel {
  readonly scene: ZoomScene;
  readonly transition: ZoomTransition;
  readonly weekPlanLocked: boolean;
  readonly floorTweaksLocked: boolean;
  readonly allowedInputs: readonly PlayerInputId[];
}

export interface WeekBoardView {
  readonly weekIndex: number;
  readonly dueKits: number;
  readonly monthSchedule: readonly number[];
  readonly backlogIn: number;
  readonly backlogOut: number;
  readonly bankedKits: number;
  readonly weekPlanLocked: boolean;
  readonly allowedInputs: readonly PlayerInputId[];
}

export class FloorTweakLockedError extends Error {
  constructor() {
    super("Floor tweaks are locked after day one of the week");
    this.name = "FloorTweakLockedError";
  }
}

/** When progress is omitted, treats weekly zoom as unlocked (headless / legacy tests). */
export function zoomSceneForPhase(
  phase: GamePhase,
  progress?: ZoomProgressState,
): ZoomScene {
  const unlocked = progress ? weeklyZoomUnlocked(progress) : true;
  const boardOk = progress ? boardSceneAllowed(progress) : unlocked;
  if (phase === "playback") {
    if (!unlocked) {
      return "day";
    }
    return progress ? effectivePlaybackScene(progress) : "day";
  }
  if (!unlocked || !boardOk) {
    return "day";
  }
  return "week";
}

export function isMidWeek(state: SimState): boolean {
  return state.clock.dayIndex > 0;
}

export function floorTweaksAllowed(state: SimState, scene: ZoomScene): boolean {
  if (!isRunActive(state) || isMonthReviewPending(state) || scene !== "day") {
    return false;
  }
  return !isMidWeek(state);
}

export function weekPlanInputsAllowed(state: SimState, scene: ZoomScene): boolean {
  if (!isRunActive(state) || isMonthReviewPending(state) || isWeekPlanLocked(state)) {
    return false;
  }
  if (scene === "week") {
    return true;
  }
  return scene === "day" && !boardSceneAllowed(state.zoomProgress);
}

export function isPlayerInputAllowed(
  state: SimState,
  scene: ZoomScene,
  input: PlayerInputId,
): boolean {
  if (input.startsWith("weekPlan.")) {
    return weekPlanInputsAllowed(state, scene);
  }
  if (input.startsWith("floor.")) {
    return floorTweaksAllowed(state, scene);
  }
  if (input.startsWith("zoom.")) {
    return zoomProgressInputsAllowed(state, scene, input);
  }
  return false;
}

function habitIdForInvestGuard(state: SimState): SystemHabitId {
  const unowned = SYSTEM_HABITS.find((habit) => !state.zoomProgress.habits[habit.id]);
  return unowned?.id ?? SYSTEM_HABITS[0]!.id;
}

function zoomProgressInputsAllowed(
  state: SimState,
  scene: ZoomScene,
  input: PlayerInputId,
): boolean {
  if (input === "zoom.hireShiftLead") {
    return guardHireShiftLead(state, scene).allowed;
  }
  if (input === "zoom.investHabit") {
    return guardBuyHabit(state, scene, habitIdForInvestGuard(state)).allowed;
  }
  if (input === "zoom.zoomIn") {
    return guardZoomIn(state, scene).allowed;
  }
  if (input === "zoom.zoomOut") {
    return (
      boardSceneAllowed(state.zoomProgress) &&
      effectivePlaybackScene(state.zoomProgress) === "day" &&
      scene === "day"
    );
  }
  return false;
}

const ALL_INPUTS: readonly PlayerInputId[] = [
  "weekPlan.makeTarget",
  "weekPlan.materialRefill",
  "weekPlan.overtimeCommit",
  "weekPlan.batchKits",
  "weekPlan.runOrder",
  "floor.pace",
  "floor.crew",
  "floor.maintenance",
  "floor.scrapBias",
  "zoom.investHabit",
  "zoom.hireShiftLead",
  "zoom.zoomIn",
  "zoom.zoomOut",
];

export function allowedPlayerInputs(state: SimState, scene: ZoomScene): readonly PlayerInputId[] {
  return ALL_INPUTS.filter((input) => isPlayerInputAllowed(state, scene, input));
}

export function buildSceneModel(
  state: SimState,
  phase: GamePhase,
  transition: ZoomTransition = "stable",
): SceneModel {
  const scene = zoomSceneForPhase(phase, state.zoomProgress);
  return {
    scene,
    transition,
    weekPlanLocked: isWeekPlanLocked(state),
    floorTweaksLocked: !floorTweaksAllowed(state, scene),
    allowedInputs: allowedPlayerInputs(state, scene),
  };
}

export function assertFloorTweaksAllowed(state: SimState): void {
  if (isMonthReviewPending(state)) {
    return;
  }
  if (isMidWeek(state)) {
    throw new FloorTweakLockedError();
  }
}

export function projectWeekBoard(state: SimState, scene: ZoomScene): WeekBoardView {
  const floor: FloorView = projectFloor(state);
  return {
    weekIndex: floor.weekIndex,
    dueKits: floor.dueKits,
    monthSchedule: floor.monthSchedule,
    backlogIn: floor.backlogIn,
    backlogOut: floor.backlogOut,
    bankedKits: floor.bankedKits,
    weekPlanLocked: isWeekPlanLocked(state),
    allowedInputs: allowedPlayerInputs(state, scene),
  };
}