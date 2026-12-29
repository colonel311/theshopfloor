import { SYSTEM_HABITS } from "../data/systemHabits";
import type { SimState } from "../sim/types";
import {
  hireShiftLead,
  investSystemHabit,
  projectZoomProgress,
  zoomInToFloor,
  zoomOutToBoard,
} from "../sim/zoomProgress";
import type { ZoomScene } from "../sim/scene";

/** Kiln hook: `#zoom-progress-panel` — system habits, shift lead, zoom in/out. */
export interface ZoomProgressPanel {
  readonly root: HTMLElement;
  sync(state: SimState, scene: ZoomScene, phase: string): void;
  onChange(handler: (next: SimState) => void): void;
}

export function mountZoomProgressPanel(): ZoomProgressPanel {
  const root = document.createElement("div");
  root.id = "zoom-progress-panel";
  root.className = "zoom-progress-panel";

  const readiness = document.createElement("p");
  readiness.className = "zoom-progress-readiness";

  const actions = document.createElement("div");
  actions.className = "zoom-progress-actions";

  root.append(readiness, actions);

  let onChange: ((s: SimState) => void) | null = null;

  function rebuildButtons(state: SimState, scene: ZoomScene, phase: string): void {
    actions.replaceChildren();
    const view = projectZoomProgress(state);
    if (view.weeklyZoomUnlocked) {
      readiness.textContent = "Shift lead can hold the floor at the board";
    } else {
      const need = Math.max(0, view.habitsRequired - view.habitCount);
      const lead = view.shiftLeadHired ? "Shift lead ready" : "Promote shift lead";
      readiness.textContent =
        need > 0 ? `${lead}. ${need} more system habit(s) to unlock the board` : lead;
    }

    if (phase === "week-plan" && state.clock.dayIndex === 0) {
      if (!view.shiftLeadHired) {
        const hire = document.createElement("button");
        hire.type = "button";
        hire.className = "btn-secondary";
        hire.textContent = "Promote shift lead";
        hire.disabled = view.systemsBlocked;
        hire.addEventListener("click", () => {
          try {
            onChange?.(hireShiftLead(state));
          } catch {
            /* week locked or guardrail */
          }
        });
        actions.append(hire);
      }
      for (const habit of SYSTEM_HABITS) {
        if (state.zoomProgress.habits[habit.id]) {
          continue;
        }
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn-secondary";
        btn.textContent = `Add ${habit.label.toLowerCase()}`;
        btn.disabled = view.systemsBlocked;
        btn.addEventListener("click", () => {
          try {
            onChange?.(investSystemHabit(state, habit.id));
          } catch {
            /* blocked */
          }
        });
        actions.append(btn);
      }
    }

    if (phase === "playback" && view.weeklyZoomUnlocked) {
      if (scene === "week" && state.zoomProgress.playbackScene === "week") {
        const down = document.createElement("button");
        down.type = "button";
        down.className = "btn-secondary";
        down.textContent = "Go to the floor";
        down.addEventListener("click", () => {
          try {
            const next = zoomInToFloor(state);
            onChange?.(next);
          } catch {
            /* */
          }
        });
        actions.append(down);
      }
      if (scene === "day" && state.zoomProgress.playbackScene === "day") {
        const up = document.createElement("button");
        up.type = "button";
        up.className = "btn-secondary";
        up.textContent = "Back to the board";
        up.addEventListener("click", () => {
          onChange?.(zoomOutToBoard(state));
        });
        actions.append(up);
      }
    }
  }

  return {
    root,
    sync(state, scene, phase) {
      root.hidden = phase === "month-complete" || phase === "week-review";
      rebuildButtons(state, scene, phase);
    },
    onChange(handler) {
      onChange = handler;
    },
  };
}