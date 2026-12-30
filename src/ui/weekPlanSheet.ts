import { packagingResponseCrewHintAtMold } from "../data/events";
import type { PackagingResponseId } from "../data/events";
import { estimateWeeklyMakeKits, standardCostCard } from "../sim";
import {
  applyWeekPlan,
  crewAssignmentComplete,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
  stagedAtMold,
} from "../sim/player";
import {
  EVENT_SUMMARY_COMMITTED_LABEL,
} from "./weekPlanEventModel";
import { isWeekPlanLocked, makeTargetShortfallWarning, WeekPlanLockedError } from "../sim/weekPlan";
import type { SimState } from "../sim/types";
import { mountPlanStepper } from "./planStepper";

export type WeekPlanSheetPhase = "week-plan" | "playback" | "week-review" | "month-complete";

export interface WeekPlanSheetMount {
  readonly root: HTMLElement;
  sync(state: SimState, phase: WeekPlanSheetPhase): void;
  onChange(listener: (next: SimState) => void): void;
}

const RESIN_ORDER_STEP_GRAMS = 50_000;
const MAKE_STEP_KITS = 25;
const MAX_PENDING_OT_WEEKS = 2;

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

function crewHintTooltip(state: SimState, mold: number): string | undefined {
  const response = state.packaging.response as PackagingResponseId | null;
  if (!response) {
    return undefined;
  }
  const hintAtMold = packagingResponseCrewHintAtMold[response];
  if (hintAtMold === null || hintAtMold === undefined || mold === hintAtMold) {
    return undefined;
  }
  const tail =
    response === "dedicated-pack"
      ? "for a dedicated pack bench"
      : response === "inline-pack"
        ? "for inline pack on the mold line"
        : "";
  return tail
    ? `Suggested: ${hintAtMold} at mold ${tail}`
    : `Suggested: ${hintAtMold} at mold`;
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

function plannedMakeKits(state: SimState): number {
  return estimateWeeklyMakeKits(state, state.weekPlan.makeTarget);
}

function resinNeedGrams(state: SimState): number {
  const card = standardCostCard(state.industry, state.productionRun.kitId);
  return plannedMakeKits(state) * card.resinGrams;
}

function formatKg(grams: number): string {
  const kg = Math.round(grams / 1000);
  return `${kg} kg`;
}

function makeDisplayKits(state: SimState): number {
  if (state.weekPlan.makeTarget === "capacity") {
    return Math.round(state.weekDue * 1.4);
  }
  return state.weekPlan.makeTarget as number;
}

function overtimeDisplay(state: SimState): string {
  const locked = state.overtimeCommittedWeeksRemaining;
  const pending = state.pendingOvertime.weeks;
  if (locked > 0 && pending > 0) {
    return `${locked} wk locked, +${pending} wk, ${state.pendingOvertime.minutesPerWeek} min`;
  }
  if (locked > 0) {
    return `${locked} wk, ${state.overtimeCommittedMinutesPerWeek} min`;
  }
  if (pending > 0) {
    return `${pending} wk, ${state.pendingOvertime.minutesPerWeek} min`;
  }
  return "None";
}

function createDecisionRow(labelText: string): {
  row: HTMLElement;
  label: HTMLElement;
  controlSlot: HTMLElement;
  committed: HTMLElement;
} {
  const row = document.createElement("div");
  row.className = "plan-decision-row";

  const label = document.createElement("span");
  label.className = "plan-decision-label";
  label.textContent = labelText;

  const controlSlot = document.createElement("div");
  controlSlot.className = "plan-decision-control";

  const committed = document.createElement("span");
  committed.className = "event-summary-locked plan-decision-committed";
  committed.textContent = EVENT_SUMMARY_COMMITTED_LABEL;

  row.append(label, controlSlot, committed);
  return { row, label, controlSlot, committed };
}

/** Week-plan decision sheet: stock readouts and Make, resin, overtime, crew controls. */
export function mountWeekPlanSheet(): WeekPlanSheetMount {
  const root = document.createElement("div");
  root.className = "plan-sheet";
  root.hidden = true;

  const stockStrip = document.createElement("div");
  stockStrip.className = "plan-stock-strip";

  const resinReadout = document.createElement("span");
  resinReadout.className = "plan-stock-item tabular";

  const finishedReadout = document.createElement("span");
  finishedReadout.className = "plan-stock-item tabular";

  const dueReadout = document.createElement("span");
  dueReadout.className = "plan-stock-item tabular";

  stockStrip.append(resinReadout, finishedReadout, dueReadout);

  const decisions = document.createElement("div");
  decisions.className = "plan-decisions";

  const makeRow = createDecisionRow("Make");
  const makeStepper = mountPlanStepper("Make fewer kits", "Make more kits");
  makeRow.controlSlot.append(makeStepper.root);

  const resinRow = createDecisionRow("Order resin");
  const resinStepper = mountPlanStepper("Order less resin", "Order more resin");
  resinRow.controlSlot.append(resinStepper.root);

  const otRow = createDecisionRow("Overtime");
  const otStepper = mountPlanStepper("Less overtime", "More overtime");
  otRow.controlSlot.append(otStepper.root);

  const crewRow = createDecisionRow("Crew");
  const crewControl = document.createElement("div");
  crewControl.className = "crew-balancer";

  const crewMoldText = document.createElement("span");
  crewMoldText.className = "crew-balancer-end tabular";

  const crewToPack = document.createElement("button");
  crewToPack.type = "button";
  crewToPack.className = "plan-stepper-btn";
  crewToPack.textContent = "›";
  crewToPack.setAttribute("aria-label", "Move one person to pack");

  const crewToMold = document.createElement("button");
  crewToMold.type = "button";
  crewToMold.className = "plan-stepper-btn";
  crewToMold.textContent = "‹";
  crewToMold.setAttribute("aria-label", "Move one person to mold");

  const crewPackText = document.createElement("span");
  crewPackText.className = "crew-balancer-end tabular";

  const crewSplitBar = document.createElement("div");
  crewSplitBar.className = "crew-split-bar";
  const crewSplitFillDiv = document.createElement("div");
  crewSplitFillDiv.className = "crew-split-fill";
  crewSplitBar.append(crewSplitFillDiv);

  const crewArrows = document.createElement("div");
  crewArrows.className = "crew-balancer-arrows";
  crewArrows.append(crewToMold, crewToPack);

  const crewBalancerMain = document.createElement("div");
  crewBalancerMain.className = "crew-balancer-main";
  crewBalancerMain.append(crewMoldText, crewArrows, crewPackText);

  const crewUnassigned = document.createElement("span");
  crewUnassigned.className = "crew-unassigned";
  crewUnassigned.textContent = "Place your crew";

  crewControl.append(crewUnassigned, crewBalancerMain, crewSplitBar);
  crewRow.controlSlot.append(crewControl);

  decisions.append(makeRow.row, resinRow.row, otRow.row, crewRow.row);
  root.append(stockStrip, decisions);

  let planState: SimState | null = null;
  let listener: ((next: SimState) => void) | null = null;

  function apply(next: SimState): void {
    listener?.(next);
  }

  function tryMutate(mutator: (s: SimState) => SimState): void {
    if (!planState || isWeekPlanLocked(planState)) {
      return;
    }
    try {
      apply(mutator(planState));
    } catch (err) {
      if (!(err instanceof WeekPlanLockedError)) {
        throw err;
      }
    }
  }

  function trySetMold(mold: number): void {
    tryMutate((s) => setPendingCrewAtMold(s, mold));
  }

  function adjustMold(delta: number): void {
    if (!planState) {
      return;
    }
    let base = stagedAtMold(planState);
    if (base === null) {
      base = initialMoldSplit(planState);
      if (delta < 0) {
        base -= 1;
      } else if (delta > 0) {
        base += 1;
      }
    } else {
      base += delta;
    }
    trySetMold(base);
  }

  makeStepper.minus.addEventListener("click", () => {
    if (!planState) {
      return;
    }
    const cur = makeDisplayKits(planState);
    const next = Math.max(0, cur - MAKE_STEP_KITS);
    tryMutate((s) => applyWeekPlan(s, { makeTarget: next }));
  });

  makeStepper.plus.addEventListener("click", () => {
    if (!planState) {
      return;
    }
    const due = planState.weekDue;
    const cur = makeDisplayKits(planState);
    const raised = cur + MAKE_STEP_KITS;
    if (raised >= due * 1.4) {
      tryMutate((s) => applyWeekPlan(s, { makeTarget: "capacity" }));
    } else {
      tryMutate((s) => applyWeekPlan(s, { makeTarget: raised }));
    }
  });

  resinStepper.minus.addEventListener("click", () => {
    if (!planState) {
      return;
    }
    const next = Math.max(
      0,
      planState.weekPlan.materialRefillGrams - RESIN_ORDER_STEP_GRAMS,
    );
    tryMutate((s) => applyWeekPlan(s, { materialRefillGrams: next }));
  });

  resinStepper.plus.addEventListener("click", () => {
    if (!planState) {
      return;
    }
    const next = planState.weekPlan.materialRefillGrams + RESIN_ORDER_STEP_GRAMS;
    tryMutate((s) => applyWeekPlan(s, { materialRefillGrams: next }));
  });

  otStepper.minus.addEventListener("click", () => {
    if (!planState) {
      return;
    }
    const pending = planState.pendingOvertime.weeks;
    if (pending <= 0) {
      return;
    }
    tryMutate((s) => setPendingOvertimeWeeks(s, pending - 1));
  });

  otStepper.plus.addEventListener("click", () => {
    if (!planState) {
      return;
    }
    const pending = planState.pendingOvertime.weeks;
    if (pending >= MAX_PENDING_OT_WEEKS) {
      return;
    }
    tryMutate((s) => setPendingOvertimeWeeks(s, pending + 1));
  });

  crewToPack.addEventListener("click", () => adjustMold(-1));
  crewToMold.addEventListener("click", () => adjustMold(1));

  function syncRowLocked(
    locked: boolean,
    controlSlot: HTMLElement,
    committed: HTMLElement,
  ): void {
    controlSlot.hidden = locked;
    committed.hidden = !locked;
  }

  function sync(state: SimState, phase: WeekPlanSheetPhase): void {
    planState = state;
    const show =
      !state.finished && (phase === "week-plan" || phase === "playback");
    root.hidden = !show;
    if (!show) {
      return;
    }

    const locked = isWeekPlanLocked(state);
    const interactive = phase === "week-plan" && !locked;

    const needGrams = resinNeedGrams(state);
    const onHandGrams = state.inventory.resinGrams;
    const shortGrams = Math.max(0, needGrams - onHandGrams);
    if (shortGrams > 0) {
      resinReadout.className = "plan-stock-item tabular plan-stock-short";
      resinReadout.textContent = `Resin ${formatKg(onHandGrams)} on hand, ${formatKg(needGrams)} for plan. Short ${formatKg(shortGrams)}`;
    } else {
      resinReadout.className = "plan-stock-item tabular";
      resinReadout.textContent = `Resin ${formatKg(onHandGrams)} on hand, ${formatKg(needGrams)} for plan`;
    }

    finishedReadout.textContent = `Finished kits ${state.inventory.finishedKits}`;
    dueReadout.textContent = `Due this week ${state.weekDue} kits`;

    const makeKits = plannedMakeKits(state);
    const makeLabel =
      state.weekPlan.makeTarget === "capacity"
        ? `${makeKits} kits capacity`
        : `${makeKits} kits`;
    makeStepper.setValue(makeLabel);
    const shortfall = makeTargetShortfallWarning(state, state.weekPlan.makeTarget);
    makeRow.label.title = shortfall
      ? `About ${shortfall.expectedKits} kits expected; week needs ${shortfall.weekNeed}`
      : "";

    const orderKg = Math.round(state.weekPlan.materialRefillGrams / 1000);
    resinStepper.setValue(`${orderKg} kg`);

    otStepper.setValue(overtimeDisplay(state));

    const mold = displayMoldCount(state, locked);
    const crewComplete = crewAssignmentComplete(state);
    const headcount = state.crew.headcount;

    crewBalancerMain.hidden = false;
    if (!crewComplete && !locked) {
      crewUnassigned.hidden = false;
      crewRow.label.title = "";
      crewMoldText.textContent = "Mold –";
      crewPackText.textContent = "– Pack";
      crewSplitBar.hidden = true;
    } else {
      crewUnassigned.hidden = true;
      const moldN = mold ?? 0;
      const packN = headcount - moldN;
      crewMoldText.textContent = `Mold ${moldN}`;
      crewPackText.textContent = `${packN} Pack`;
      if (crewComplete && mold !== null) {
        crewRow.label.title = crewHintTooltip(state, mold) ?? "";
      } else {
        crewRow.label.title = "";
      }
      if (mold !== null && headcount > 0) {
        crewSplitFillDiv.style.width = `${Math.round((moldN / headcount) * 100)}%`;
        crewSplitBar.hidden = false;
      } else {
        crewSplitBar.hidden = true;
      }
    }

    syncRowLocked(locked, makeRow.controlSlot, makeRow.committed);
    syncRowLocked(locked, resinRow.controlSlot, resinRow.committed);
    syncRowLocked(locked, otRow.controlSlot, otRow.committed);
    syncRowLocked(locked, crewRow.controlSlot, crewRow.committed);

    if (interactive) {
      const displayKits = makeDisplayKits(state);
      makeStepper.setDisabled(displayKits <= 0, state.weekPlan.makeTarget === "capacity");
      resinStepper.setDisabled(
        state.weekPlan.materialRefillGrams <= 0,
        false,
      );
      otStepper.setDisabled(
        state.pendingOvertime.weeks <= 0,
        state.pendingOvertime.weeks >= MAX_PENDING_OT_WEEKS,
      );
      if (!crewComplete) {
        crewToPack.disabled = false;
        crewToMold.disabled = false;
      } else if (mold !== null) {
        crewToPack.disabled = mold <= 1;
        crewToMold.disabled = mold >= headcount - 1;
      } else {
        crewToPack.disabled = false;
        crewToMold.disabled = false;
      }
    } else {
      makeStepper.setDisabled(true, true);
      resinStepper.setDisabled(true, true);
      otStepper.setDisabled(true, true);
      crewToPack.disabled = true;
      crewToMold.disabled = true;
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