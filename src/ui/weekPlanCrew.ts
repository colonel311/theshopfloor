import { packagingResponseCrewHintAtMold } from "../data/events";
import { crewAssignmentComplete, setPendingCrewAtMold, stagedAtMold } from "../sim/player";
import { isWeekPlanLocked, WeekPlanLockedError } from "../sim/weekPlan";
import type { PackagingResponseId } from "../data/events";
import type { SimState } from "../sim/types";

export type WeekPlanCrewPhase = "week-plan" | "playback" | "week-review" | "month-complete";

export interface WeekPlanCrewMount {
  readonly root: HTMLElement;
  sync(state: SimState, phase: WeekPlanCrewPhase): void;
  onChange(listener: (next: SimState) => void): void;
}

const COMMITTED_LABEL = "Committed";

function initialMoldSplit(state: SimState): number {
  const response = state.packaging.response as PackagingResponseId | null;
  if (response) {
    const hint = packagingResponseCrewHintAtMold[response];
    if (hint !== null && hint !== undefined) {
      return hint;
    }
  }
  return Math.ceil(state.crew.headcount / 2);
}

function packagingCrewHintLine(state: SimState, mold: number): string | null {
  const response = state.packaging.response as PackagingResponseId | null;
  if (!response) {
    return null;
  }
  const hintAtMold = packagingResponseCrewHintAtMold[response];
  if (hintAtMold === null || hintAtMold === undefined) {
    return null;
  }
  if (mold === hintAtMold) {
    return null;
  }
  const tail =
    response === "dedicated-pack"
      ? "for a dedicated pack bench"
      : response === "inline-pack"
        ? "for inline pack on the mold line"
        : "";
  return tail ? `Suggested: ${hintAtMold} at mold ${tail}` : `Suggested: ${hintAtMold} at mold`;
}

function displayMoldCount(state: SimState, locked: boolean): number | null {
  if (locked && state.crew.assigned) {
    return state.crew.atMold;
  }
  const staged = stagedAtMold(state);
  if (staged !== null) {
    return staged;
  }
  if (state.crew.assigned) {
    return state.crew.atMold;
  }
  return null;
}

/** Week-plan crew split control (mold vs pack). */
export function mountWeekPlanCrew(): WeekPlanCrewMount {
  const root = document.createElement("div");
  root.className = "week-plan-crew";
  root.hidden = true;

  const main = document.createElement("div");
  main.className = "week-plan-crew-main";

  const statusLabel = document.createElement("p");
  statusLabel.className = "week-plan-crew-status";

  const pipRow = document.createElement("div");
  pipRow.className = "week-plan-crew-pips";

  const labelRow = document.createElement("div");
  labelRow.className = "week-plan-crew-labels";

  const moldCol = document.createElement("div");
  moldCol.className = "week-plan-crew-side-col";
  const moldLabel = document.createElement("span");
  moldLabel.className = "week-plan-crew-side-label";
  moldLabel.textContent = "Mold";
  const moldCount = document.createElement("span");
  moldCount.className = "week-plan-crew-count tabular";

  const packCol = document.createElement("div");
  packCol.className = "week-plan-crew-side-col";
  const packLabel = document.createElement("span");
  packLabel.className = "week-plan-crew-side-label";
  packLabel.textContent = "Pack";
  const packCount = document.createElement("span");
  packCount.className = "week-plan-crew-count tabular";

  moldCol.append(moldLabel, moldCount);
  packCol.append(packLabel, packCount);
  labelRow.append(moldCol, packCol);

  const hintLine = document.createElement("p");
  hintLine.className = "week-plan-crew-hint";

  const stepper = document.createElement("div");
  stepper.className = "week-plan-crew-stepper";

  const lessBtn = document.createElement("button");
  lessBtn.type = "button";
  lessBtn.className = "btn-secondary crew-stepper-btn";
  lessBtn.textContent = "−";
  lessBtn.setAttribute("aria-label", "Move one person to pack");

  const stepperValue = document.createElement("span");
  stepperValue.className = "week-plan-crew-stepper-value tabular";

  const moreBtn = document.createElement("button");
  moreBtn.type = "button";
  moreBtn.className = "btn-secondary crew-stepper-btn";
  moreBtn.textContent = "+";
  moreBtn.setAttribute("aria-label", "Move one person to mold");

  stepper.append(lessBtn, stepperValue, moreBtn);

  main.append(statusLabel, pipRow, labelRow, hintLine, stepper);

  const side = document.createElement("div");
  side.className = "week-plan-crew-side";

  const committedLabel = document.createElement("span");
  committedLabel.className = "event-summary-locked week-plan-crew-committed";
  committedLabel.textContent = COMMITTED_LABEL;

  side.append(committedLabel);
  root.append(main, side);

  const pipButtons: HTMLButtonElement[] = [];

  let planState: SimState | null = null;
  let listener: ((next: SimState) => void) | null = null;

  function apply(next: SimState): void {
    if (listener) {
      listener(next);
    }
  }

  function clampMoldTarget(headcount: number, mold: number): number {
    return Math.max(1, Math.min(headcount - 1, Math.floor(mold)));
  }

  function trySetMold(mold: number): void {
    if (!planState || isWeekPlanLocked(planState)) {
      return;
    }
    try {
      apply(setPendingCrewAtMold(planState, mold));
    } catch (err) {
      if (!(err instanceof WeekPlanLockedError)) {
        throw err;
      }
    }
  }

  function rebuildPips(state: SimState, mold: number | null, interactive: boolean): void {
    pipRow.replaceChildren();
    pipButtons.length = 0;
    const headcount = state.crew.headcount;
    const assigned = mold !== null;
    const moldSlots = assigned ? mold! : Math.ceil(headcount / 2);
    const packSlots = headcount - moldSlots;

    const moldGroup = document.createElement("div");
    moldGroup.className = "week-plan-crew-pip-group";
    const packGroup = document.createElement("div");
    packGroup.className = "week-plan-crew-pip-group";
    const divider = document.createElement("span");
    divider.className = "week-plan-crew-pip-divider";
    divider.setAttribute("aria-hidden", "true");

    function addPip(group: HTMLElement, pipIndex: number): void {
      const pip = document.createElement("button");
      pip.type = "button";
      pip.className = assigned ? "crew-pip crew-pip-filled" : "crew-pip crew-pip-muted";
      const target = clampMoldTarget(headcount, pipIndex);
      if (pipIndex <= headcount - 1) {
        pip.setAttribute("aria-label", `Set ${target} people at mold`);
      }
      if (!interactive || pipIndex > headcount - 1) {
        pip.disabled = true;
        pip.tabIndex = -1;
      } else {
        pip.addEventListener("click", () => trySetMold(target));
        pipButtons.push(pip);
      }
      group.append(pip);
    }

    for (let i = 0; i < moldSlots; i += 1) {
      addPip(moldGroup, i + 1);
    }
    for (let i = 0; i < packSlots; i += 1) {
      addPip(packGroup, moldSlots + i + 1);
    }

    pipRow.append(moldGroup, divider, packGroup);
  }

  lessBtn.addEventListener("click", () => {
    if (!planState) {
      return;
    }
    let base = stagedAtMold(planState);
    if (base === null) {
      base = initialMoldSplit(planState);
    } else {
      base -= 1;
    }
    trySetMold(base);
  });

  moreBtn.addEventListener("click", () => {
    if (!planState) {
      return;
    }
    let base = stagedAtMold(planState);
    if (base === null) {
      base = initialMoldSplit(planState);
    } else {
      base += 1;
    }
    trySetMold(base);
  });

  function sync(state: SimState, phase: WeekPlanCrewPhase): void {
    planState = state;
    const show =
      !state.finished && (phase === "week-plan" || phase === "playback");
    root.hidden = !show;
    if (!show) {
      return;
    }

    const locked = isWeekPlanLocked(state);
    const interactive = phase === "week-plan" && !locked;
    const complete = crewAssignmentComplete(state);
    const mold = displayMoldCount(state, locked);

    statusLabel.textContent = complete ? "" : "Place your crew";
    statusLabel.hidden = complete || locked;

    rebuildPips(state, mold, interactive);

    const countText = mold === null ? "–" : String(mold);
    const packText = mold === null ? "–" : String(state.crew.headcount - mold);
    moldCount.textContent = countText;
    packCount.textContent = packText;

    const hint = mold !== null && interactive ? packagingCrewHintLine(state, mold) : null;
    if (hint) {
      hintLine.textContent = hint;
      hintLine.hidden = false;
    } else {
      hintLine.hidden = true;
      hintLine.textContent = "";
    }

    if (locked || phase === "playback") {
      stepper.hidden = true;
      committedLabel.hidden = false;
      lessBtn.disabled = true;
      moreBtn.disabled = true;
    } else {
      stepper.hidden = false;
      committedLabel.hidden = true;
      stepperValue.textContent = countText;
      const headcount = state.crew.headcount;
      const currentMold = mold ?? 0;
      if (!interactive) {
        lessBtn.disabled = true;
        moreBtn.disabled = true;
      } else if (!complete) {
        lessBtn.disabled = false;
        moreBtn.disabled = false;
      } else {
        lessBtn.disabled = currentMold <= 1;
        moreBtn.disabled = currentMold >= headcount - 1;
      }
    }
  }

  return {
    root,
    sync,
    onChange(fn) {
      listener = fn;
    },
  };
}