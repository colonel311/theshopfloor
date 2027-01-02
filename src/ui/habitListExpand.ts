import { MOTION_MS, prefersReducedMotion } from "./motion";

export const HABIT_LIST_EXPAND_MS = MOTION_MS.forecast;

/** Open list: no clipping after expand (animation optional). */
export function releaseExpandedClip(shell: HTMLElement): void {
  shell.style.maxHeight = "none";
  shell.style.height = "auto";
  shell.style.overflow = "visible";
}

function collapseClip(shell: HTMLElement): void {
  shell.style.overflow = "hidden";
  shell.style.height = "";
  shell.style.maxHeight = "0px";
}

/** Measure inner content and animate shell max-height, then release clip. */
export function syncExpandableHeight(
  shell: HTMLElement,
  inner: HTMLElement,
  open: boolean,
): void {
  if (!open) {
    collapseClip(shell);
    return;
  }
  shell.style.overflow = "hidden";
  if (prefersReducedMotion()) {
    releaseExpandedClip(shell);
    return;
  }
  const target = inner.scrollHeight;
  shell.style.maxHeight = `${target}px`;
}

export function scheduleExpandedClipRelease(shell: HTMLElement): void {
  if (prefersReducedMotion()) {
    releaseExpandedClip(shell);
    return;
  }
  const release = () => {
    if (shell.classList.contains("habit-list-open")) {
      releaseExpandedClip(shell);
    }
  };
  shell.addEventListener("transitionend", release, { once: true });
  globalThis.setTimeout(release, HABIT_LIST_EXPAND_MS + 80);
}

export function bindExpandableHeightTransition(shell: HTMLElement): void {
  shell.addEventListener("transitionend", (ev) => {
    if (ev.propertyName !== "max-height") {
      return;
    }
    if (shell.classList.contains("habit-list-open")) {
      releaseExpandedClip(shell);
    }
  });
}