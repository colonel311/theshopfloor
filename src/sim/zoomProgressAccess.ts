import { HABITS_REQUIRED_FOR_WEEKLY_ZOOM } from "../data/systemHabits";
import type { ZoomProgressState } from "./types";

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

/** Scene for hire/habit reducers when no UI scene is passed. */
export function zoomInvestReducerScene(state: ZoomProgressState): "day" | "week" {
  return boardSceneAllowed(state) ? "week" : "day";
}