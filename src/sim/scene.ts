import type { SimState } from "./types";
import { isWeekPlanLocked } from "./weekPlan";
import { projectFloor, type FloorView } from "./views";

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
  | "floor.scrapBias";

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

export function zoomSceneForPhase(phase: GamePhase): ZoomScene {
  return phase === "playback" ? "day" : "week";
}

export function isMidWeek(state: SimState): boolean {
  return state.clock.dayIndex > 0;
}

export function floorTweaksAllowed(state: SimState, scene: ZoomScene): boolean {
  if (state.finished || scene !== "day") {
    return false;
  }
  return !isMidWeek(state);
}

export function weekPlanInputsAllowed(state: SimState, scene: ZoomScene): boolean {
  if (state.finished || scene !== "week") {
    return false;
  }
  return !isWeekPlanLocked(state);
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
];

export function allowedPlayerInputs(state: SimState, scene: ZoomScene): readonly PlayerInputId[] {
  return ALL_INPUTS.filter((input) => isPlayerInputAllowed(state, scene, input));
}

export function buildSceneModel(
  state: SimState,
  phase: GamePhase,
  transition: ZoomTransition = "stable",
): SceneModel {
  const scene = zoomSceneForPhase(phase);
  return {
    scene,
    transition,
    weekPlanLocked: isWeekPlanLocked(state),
    floorTweaksLocked: !floorTweaksAllowed(state, scene),
    allowedInputs: allowedPlayerInputs(state, scene),
  };
}

export function assertFloorTweaksAllowed(state: SimState): void {
  if (state.finished) {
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