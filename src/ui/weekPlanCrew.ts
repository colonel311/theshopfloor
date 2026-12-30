import { setPendingCrewAtMold } from "../sim/player";
import { WeekPlanLockedError } from "../sim/weekPlan";
import type { SimState } from "../sim/types";

export interface WeekPlanCrewMount {
  readonly root: HTMLElement;
  readonly sync: (state: SimState) => void;
  readonly onChange: (listener: (next: SimState) => void) => void;
}

/** Small crew-split staging controls for the week board (Kiln-friendly hook). */
export function mountWeekPlanCrew(): WeekPlanCrewMount {
  const root = document.createElement("div");
  root.className = "week-plan-crew";
  root.hidden = true;

  const label = document.createElement("span");
  label.className = "week-plan-crew-label";
  label.textContent = "Mold crew";

  const value = document.createElement("span");
  value.className = "week-plan-crew-value";

  const lessBtn = document.createElement("button");
  lessBtn.type = "button";
  lessBtn.textContent = "Fewer mold";
  const moreBtn = document.createElement("button");
  moreBtn.type = "button";
  moreBtn.textContent = "More mold";

  root.append(label, value, lessBtn, moreBtn);

  let planState: SimState | null = null;
  let listener: ((next: SimState) => void) | null = null;

  function apply(next: SimState): void {
    if (listener) {
      listener(next);
    }
  }

  function stagedAtMold(state: SimState): number {
    const pending = state.pendingCrew.atMold;
    return pending > 0 ? pending : state.crew.atMold;
  }

  function sync(state: SimState): void {
    planState = state;
    const mold = stagedAtMold(state);
    value.textContent = `${mold} mold, ${state.crew.headcount - mold} pack`;
    root.hidden = state.clock.dayIndex > 0 || state.finished;
  }

  lessBtn.addEventListener("click", () => {
    if (!planState) {
      return;
    }
    try {
      const base = stagedAtMold(planState);
      apply(setPendingCrewAtMold(planState, base - 1));
    } catch (err) {
      if (!(err instanceof WeekPlanLockedError)) {
        throw err;
      }
    }
  });

  moreBtn.addEventListener("click", () => {
    if (!planState) {
      return;
    }
    try {
      const base = stagedAtMold(planState);
      apply(setPendingCrewAtMold(planState, base + 1));
    } catch (err) {
      if (!(err instanceof WeekPlanLockedError)) {
        throw err;
      }
    }
  });

  return {
    root,
    sync,
    onChange(fn) {
      listener = fn;
    },
  };
}