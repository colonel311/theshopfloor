import { MOTION_MS, prefersReducedMotion } from "./motion";

/** Animate habit list to full inner height (no clipping). */
export function syncExpandableHeight(
  shell: HTMLElement,
  inner: HTMLElement,
  open: boolean,
): void {
  if (!open) {
    shell.style.maxHeight = "0px";
    return;
  }
  shell.style.maxHeight = prefersReducedMotion() ? "none" : `${inner.scrollHeight}px`;
}

export function bindExpandableHeightTransition(shell: HTMLElement): void {
  shell.addEventListener("transitionend", (ev) => {
    if (ev.propertyName !== "max-height") {
      return;
    }
    if (shell.classList.contains("habit-list-open")) {
      shell.style.maxHeight = "none";
    }
  });
}

export const HABIT_LIST_EXPAND_MS = MOTION_MS.forecast;