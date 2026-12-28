import type { SimState } from "../sim/types";
import {
  setCrewHeadcount,
  setMachinePace,
  setMaintenanceDefer,
  setOvertimeTonight,
  setScrapBias,
} from "../sim/player";

export interface FloorControls {
  readonly root: HTMLElement;
  bind(getState: () => SimState, apply: (next: SimState) => void): void;
  sync(state: SimState): void;
}

export function mountFloorControls(): FloorControls {
  const el = document.createElement("div");
  el.className = "floor-controls";

  const people = actionButton("Move person to mold");
  const paceDown = actionButton("Slower");
  const paceUp = actionButton("Faster");
  const maint = toggleButton("Skip maintenance");
  const ot = toggleButton("Overtime tonight");
  const rework = actionButton("More rework");
  const scrap = actionButton("More scrap");

  el.append(people, paceDown, paceUp, maint, ot, rework, scrap);

  let getState: (() => SimState) | null = null;
  let apply: ((next: SimState) => void) | null = null;

  people.addEventListener("click", () => {
    const state = getState?.();
    if (!state || !apply) {
      return;
    }
    const nextCount =
      state.crew.headcount >= state.industry.crewHeadcount
        ? state.industry.crewHeadcount - 1
        : state.crew.headcount + 1;
    apply(setCrewHeadcount(state, nextCount));
  });

  paceDown.addEventListener("click", () => {
    const state = getState?.();
    if (!state || !apply) {
      return;
    }
    apply(setMachinePace(state, state.weekPlan.pace - 0.1));
  });

  paceUp.addEventListener("click", () => {
    const state = getState?.();
    if (!state || !apply) {
      return;
    }
    apply(setMachinePace(state, state.weekPlan.pace + 0.1));
  });

  maint.addEventListener("click", () => {
    const state = getState?.();
    if (!state || !apply) {
      return;
    }
    apply(setMaintenanceDefer(state, !state.playerMaintenanceDefer));
    syncButtons(state);
  });

  ot.addEventListener("click", () => {
    const state = getState?.();
    if (!state || !apply) {
      return;
    }
    if (!state.starvation.overtimeAllowed) {
      return;
    }
    apply(setOvertimeTonight(state, !state.overtimeTonight));
    syncButtons(state);
  });

  rework.addEventListener("click", () => {
    const state = getState?.();
    if (!state || !apply) {
      return;
    }
    apply(setScrapBias(state, state.weekPlan.scrapBias - 0.03));
  });

  scrap.addEventListener("click", () => {
    const state = getState?.();
    if (!state || !apply) {
      return;
    }
    apply(setScrapBias(state, state.weekPlan.scrapBias + 0.03));
  });

  function syncButtons(state: SimState): void {
    maint.classList.toggle("on", state.playerMaintenanceDefer);
    ot.classList.toggle("on", state.overtimeTonight);
    ot.disabled = !state.starvation.overtimeAllowed;
  }

  return {
    root: el,
    bind(gs, ap) {
      getState = gs;
      apply = ap;
    },
    sync(state) {
      syncButtons(state);
    },
  };
}

function actionButton(label: string): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = label;
  return btn;
}

function toggleButton(label: string): HTMLButtonElement {
  const btn = actionButton(label);
  btn.classList.add("toggle");
  return btn;
}