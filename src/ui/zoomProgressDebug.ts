import type { SystemHabitId } from "../data/systemHabits";
import { SYSTEM_HABITS } from "../data/systemHabits";
import {
  hireShiftLead,
  investSystemHabit,
  projectZoomProgress,
  zoomInToFloor,
  zoomOutToBoard,
  type SimState,
} from "../sim";
import type { GamePhase, ZoomScene } from "../sim/scene";

export interface ZoomProgressDebugMount {
  readonly root: HTMLElement;
  readonly onChange: (handler: (state: SimState) => void) => void;
  sync(state: SimState, scene: ZoomScene, phase: GamePhase): void;
}

/** Bare readout for systems verification; Kiln replaces `#zoom-progress-panel`. */
export function mountZoomProgressDebug(): ZoomProgressDebugMount {
  const root = document.createElement("div");
  root.id = "zoom-progress-debug";
  root.hidden = true;
  const line = document.createElement("p");
  const actions = document.createElement("div");
  root.append(line, actions);

  let applyState: ((state: SimState) => void) | null = null;
  let currentState: SimState | null = null;

  function tryApply(mutate: (state: SimState) => SimState): void {
    if (!currentState || !applyState) {
      return;
    }
    try {
      applyState(mutate(currentState));
    } catch {
      /* debug only */
    }
  }

  for (const habit of SYSTEM_HABITS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.habitId = habit.id;
    btn.textContent = habit.label;
    btn.addEventListener("click", () => {
      tryApply((s) => investSystemHabit(s, habit.id as SystemHabitId));
    });
    actions.append(btn);
  }

  const hireBtn = document.createElement("button");
  hireBtn.type = "button";
  hireBtn.dataset.action = "hire-shift-lead";
  hireBtn.textContent = "Hire shift lead";
  hireBtn.addEventListener("click", () => {
    tryApply(hireShiftLead);
  });

  const zoomInBtn = document.createElement("button");
  zoomInBtn.type = "button";
  zoomInBtn.dataset.action = "zoom-in";
  zoomInBtn.textContent = "Zoom in";
  zoomInBtn.addEventListener("click", () => {
    tryApply(zoomInToFloor);
  });

  const zoomOutBtn = document.createElement("button");
  zoomOutBtn.type = "button";
  zoomOutBtn.dataset.action = "zoom-out";
  zoomOutBtn.textContent = "Zoom out";
  zoomOutBtn.addEventListener("click", () => {
    tryApply(zoomOutToBoard);
  });

  actions.append(hireBtn, zoomInBtn, zoomOutBtn);

  return {
    root,
    onChange(fn) {
      applyState = fn;
    },
    sync(state, scene, phase) {
      currentState = state;
      const view = projectZoomProgress(state);
      const show =
        phase === "week-plan" || phase === "playback" || phase === "week-review";
      root.hidden = !show;
      line.textContent = `Zoom ${view.weeklyZoomUnlocked ? "board on" : "floor only"} · habits ${view.habitCount}/${view.habitsRequired} · lead ${view.shiftLeadHired ? "yes" : "no"} · scene ${scene}`;
      const weekStart = state.clock.dayIndex === 0 && !state.finished;
      for (const btn of actions.querySelectorAll<HTMLButtonElement>("button[data-habit-id]")) {
        const id = btn.dataset.habitId as SystemHabitId;
        btn.disabled = !weekStart || Boolean(state.zoomProgress.habits[id]);
      }
      hireBtn.disabled = !weekStart || state.zoomProgress.shiftLeadHired;
      zoomInBtn.disabled =
        phase !== "playback" ||
        scene !== "week" ||
        !view.weeklyZoomUnlocked ||
        state.zoomProgress.playbackScene !== "week";
      zoomOutBtn.disabled =
        !view.weeklyZoomUnlocked || state.zoomProgress.playbackScene !== "day";
    },
  };
}