import type { SystemHabitId } from "../data/systemHabits";
import { SYSTEM_HABITS } from "../data/systemHabits";
import {
  hireShiftLead,
  investSystemHabit,
  isPlayerInputAllowed,
  projectZoomProgress,
  zoomInToFloor,
  zoomOutToBoard,
  type SimState,
} from "../sim";
import type { GamePhase, PlayerInputId, ZoomScene } from "../sim/scene";
import { isDebugEnabled } from "./isDebugEnabled";

export interface ZoomProgressDebugMount {
  readonly root: HTMLElement;
  readonly onChange: (handler: (mutate: (state: SimState) => SimState) => void) => void;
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

  let applyMutate: ((mutate: (state: SimState) => SimState) => void) | null = null;
  let currentState: SimState | null = null;
  let currentScene: ZoomScene = "day";

  function tryApply(mutate: (state: SimState) => SimState, input: PlayerInputId): void {
    if (!currentState || !applyMutate) {
      return;
    }
    if (!isPlayerInputAllowed(currentState, currentScene, input)) {
      return;
    }
    try {
      applyMutate(mutate);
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
      tryApply((s) => investSystemHabit(s, habit.id as SystemHabitId), "zoom.investHabit");
    });
    actions.append(btn);
  }

  const hireBtn = document.createElement("button");
  hireBtn.type = "button";
  hireBtn.dataset.action = "hire-shift-lead";
  hireBtn.textContent = "Hire shift lead";
  hireBtn.addEventListener("click", () => {
    tryApply(hireShiftLead, "zoom.hireShiftLead");
  });

  const zoomInBtn = document.createElement("button");
  zoomInBtn.type = "button";
  zoomInBtn.dataset.action = "zoom-in";
  zoomInBtn.textContent = "Zoom in";
  zoomInBtn.addEventListener("click", () => {
    tryApply(zoomInToFloor, "zoom.zoomIn");
  });

  const zoomOutBtn = document.createElement("button");
  zoomOutBtn.type = "button";
  zoomOutBtn.dataset.action = "zoom-out";
  zoomOutBtn.textContent = "Zoom out";
  zoomOutBtn.addEventListener("click", () => {
    tryApply(zoomOutToBoard, "zoom.zoomOut");
  });

  actions.append(hireBtn, zoomInBtn, zoomOutBtn);

  return {
    root,
    onChange(fn) {
      applyMutate = fn;
    },
    sync(state, scene, phase) {
      currentState = state;
      currentScene = scene;
      const view = projectZoomProgress(state);
      const show =
        isDebugEnabled() &&
        (phase === "week-plan" || phase === "playback" || phase === "week-review");
      root.hidden = !show;
      const roll = view.rollingAverages;
      const rollText = roll
        ? `roll ${view.rollingWeeksCounted}/${view.rollingWeeksRequired} wk+ ${view.rollingWeeksAboveTarget}/${view.rollingWeeksAboveTargetRequired} sched ${roll.scheduleRatio.toFixed(2)}/${view.scorecardTargets.schedulePaceFactor} scrap ${roll.scrapRate.toFixed(3)}/${view.scorecardTargets.maxScrapRate}`
        : `roll ${view.rollingWeeksCounted}/${view.rollingWeeksRequired}`;
      const rollWin = view.rollingWindow.entries.length;
      line.textContent = `Zoom ${view.weeklyZoomUnlocked ? "board on" : "floor only"} · earned ${view.boardEarned ? "yes" : "no"} · ${rollText} · win ${rollWin} · tier ${view.scorecardTier} · habits ${view.habitCount}/${view.habitsRequired} · lead ${view.shiftLeadHired ? "yes" : "no"} · scene ${scene}`;
      for (const btn of actions.querySelectorAll<HTMLButtonElement>("button[data-habit-id]")) {
        const id = btn.dataset.habitId as SystemHabitId;
        btn.disabled =
          !isPlayerInputAllowed(state, scene, "zoom.investHabit") ||
          Boolean(state.zoomProgress.habits[id]);
      }
      hireBtn.disabled = !isPlayerInputAllowed(state, scene, "zoom.hireShiftLead");
      zoomInBtn.disabled = !isPlayerInputAllowed(state, scene, "zoom.zoomIn");
      zoomOutBtn.disabled = !isPlayerInputAllowed(state, scene, "zoom.zoomOut");
    },
  };
}