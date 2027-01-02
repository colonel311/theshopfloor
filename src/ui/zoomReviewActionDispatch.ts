import type { SystemHabitId } from "../data/systemHabits";
import {
  hireShiftLead,
  investSystemHabit,
  isPlayerInputAllowed,
  zoomInToFloor,
  type SimState,
} from "../sim";
import type { PlayerInputId } from "../sim/scene";
import { zoomSceneForPhase } from "../sim/scene";
import type { ZoomReviewActionProjection } from "../sim/zoomActionGuards";

export function playerInputForReviewAction(
  inputType: ZoomReviewActionProjection["inputType"],
): PlayerInputId {
  switch (inputType) {
    case "hireShiftLead":
      return "zoom.hireShiftLead";
    case "buyHabit":
      return "zoom.investHabit";
    case "zoomIn":
      return "zoom.zoomIn";
  }
}

export function applyZoomReviewMutate(
  state: SimState,
  inputType: ZoomReviewActionProjection["inputType"],
  habitId?: SystemHabitId,
): SimState | null {
  const scene = zoomSceneForPhase("week-review", state.zoomProgress);
  const input = playerInputForReviewAction(inputType);
  if (!isPlayerInputAllowed(state, scene, input)) {
    return null;
  }
  try {
    switch (inputType) {
      case "hireShiftLead":
        return hireShiftLead(state);
      case "buyHabit":
        if (!habitId) {
          return null;
        }
        return investSystemHabit(state, habitId);
      case "zoomIn":
        return zoomInToFloor(state);
    }
  } catch {
    return null;
  }
}