import type { ZoomScene } from "../sim/scene";

/** Kiln hook: duration and easing for scene crossfade. */
export const ZOOM_TRANSITION_MS = 260;

export function applyZoomSceneAttributes(
  stage: HTMLElement,
  scene: ZoomScene,
  transition: "stable" | "active",
): void {
  stage.dataset.zoomScene = scene;
  stage.dataset.zoomTransition = transition;
  stage.classList.toggle("zoom-scene-day", scene === "day");
  stage.classList.toggle("zoom-scene-week", scene === "week");
  stage.classList.toggle("zoom-transition-active", transition === "active");
}

export function runZoomTransition(
  stage: HTMLElement,
  nextScene: ZoomScene,
  onSettled: () => void,
): void {
  applyZoomSceneAttributes(stage, nextScene, "active");
  window.setTimeout(() => {
    applyZoomSceneAttributes(stage, nextScene, "stable");
    onSettled();
  }, ZOOM_TRANSITION_MS);
}