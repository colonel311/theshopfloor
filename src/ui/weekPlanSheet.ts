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
import { EVENT_SUMMARY_COMMITTED_LABEL } from "./weekPlanEventModel";
import { isWeekPlanLocked, makeTargetShortfallWarning, WeekPlanLockedError } from "../sim/weekPlan";
import type { SimState } from "../sim/types";
import { forecastWeek } from "../sim/weekForecast";
import { mountPlanStepper } from "./planStepper";
import { formatWeekForecastLine } from "./weekPlanForecast";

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

function makeLockedLabel(state: SimState): string {
  const kits = plannedMakeKits(state);
  if (state.weekPlan.makeTarget === "capacity") {
    return `${kits} kits capacity`;
  }
  return `${kits} kits`;
}

function createStockColumn(labelText: string): {
  col: HTMLElement;
  value: HTMLElement;
  sub: HTMLElement;
} {
  const col = document.createElement("div");
  col.className = "plan-stock-col";

  const label = document.createElement("span");
  label.className = "plan-stock-col-label";
  label.textContent = labelText;

  const value = document.createElement("span");
  value.className = "plan-stock-col-value tabular";

  const sub = document.createElement("span");
  sub.className = "plan-stock-col-sub tabular";

  col.append(label, value, sub);
  return { col, value, sub };
}

function createDecisionRow(labelText: string): {
  row: HTMLElement;
  label: HTMLElement;
  controlSlot: HTMLElement;
  interactive: HTMLElement;
  lockedValue: HTMLElement;
} {
  const row = document.createElement("div");
  row.className = "plan-decision-row";

  const label = document.createElement("span");
  label.className = "plan-decision-label";
  label.textContent = labelText;

  const controlSlot = document.createElement("div");
  controlSlot.className = "plan-decision-control";

  const lockedValue = document.createElement("span");
  lockedValue.className = "plan-decision-locked-value tabular";

  const interactive = document.createElement("div");
  interactive.className = "plan-decision-interactive";

  controlSlot.append(lockedValue, interactive);
  row.append(label, controlSlot);
  return { row, label, controlSlot, interactive, lockedValue };
}

/** Week-plan decision sheet: stock readouts and Make, resin, overtime, crew controls. */
export function mountWeekPlanSheet(): WeekPlanSheetMount {
  const root = document.createElement("div");
  root.className = "plan-sheet";
  root.hidden = true;

  const stockStrip = document.createElement("div");
  stockStrip.className = "plan-stock-strip";

  const resinCol = createStockColumn("Resin");
  const finishedCol = createStockColumn("Finished kits");
  const dueCol = createStockColumn("Due");
  stockStrip.append(resinCol.col, finishedCol.col, dueCol.col);

  const sheetMeta = document.createElement("div");
  sheetMeta.className = "plan-sheet-meta";
  const sheetCommitted = document.createElement("span");
  sheetCommitted.className = "plan-sheet-committed";
  sheetCommitted.textContent = EVENT_SUMMARY_COMMITTED_LABEL;
  sheetCommitted.hidden = true;
  sheetMeta.append(sheetCommitted);

  const decisions = document.createElement("div");
  decisions.className = "plan-decisions";

  const makeRow = createDecisionRow("Make");
  const makeStepper = mountPlanStepper("Make fewer kits", "Make more kits");
  makeRow.interactive.append(makeStepper.root);

  const resinRow = createDecisionRow("Order resin");
  const resinStepper = mountPlanStepper("Order less resin", "Order more resin");
  resinRow.interactive.append(resinStepper.root);

  const otRow = createDecisionRow("Overtime");
  const otStepper = mountPlanStepper("Less overtime", "More overtime");
  otRow.interactive.append(otStepper.root);

  const crewRow = createDecisionRow("Crew");
  const crewBalancerBlock = document.createElement("div");
  crewBalancerBlock.className = "crew-balancer-block";

  crewRow.interactive.classList.add("plan-decision-interactive-crew");

  const crewBalancerMain = document.createElement("div");
  crewBalancerMain.className = "crew-balancer-main";

  const crewReadout = document.createElement("span");
  crewReadout.className = "crew-readout";

  const crewPlacePrompt = document.createElement("span");
  crewPlacePrompt.className = "crew-place-prompt";
  crewPlacePrompt.textContent = "Place your crew";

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

  const crewArrows = document.createElement("div");
  crewArrows.className = "crew-balancer-arrows";
  crewArrows.append(crewToMold, crewToPack);

  crewReadout.append(crewPlacePrompt, crewMoldText, crewPackText);
  crewBalancerMain.append(crewReadout, crewArrows);

  const crewSplitBar = document.createElement("div");
  crewSplitBar.className = "crew-split-bar";
  const crewSplitFillDiv = document.createElement("div");
  crewSplitFillDiv.className = "crew-split-fill";
  crewSplitBar.append(crewSplitFillDiv);

  crewBalancerBlock.append(crewBalancerMain, crewSplitBar);
  crewRow.interactive.append(crewBalancerBlock);

  decisions.append(makeRow.row, resinRow.row, otRow.row, crewRow.row);

  const forecastLine = document.createElement("p");
  forecastLine.id = "week-plan-forecast";
  forecastLine.className = "plan-forecast tabular";

  root.append(stockStrip, sheetMeta, decisions, forecastLine);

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

  function setRowLocked(
    locked: boolean,
    interactive: HTMLElement,
    lockedValue: HTMLElement,
    text: string,
  ): void {
    if (locked) {
      interactive.hidden = true;
      lockedValue.hidden = false;
      lockedValue.textContent = text;
    } else {
      interactive.hidden = false;
      lockedValue.hidden = true;
      lockedValue.textContent = "";
    }
  }

  function sync(state: SimState, phase: WeekPlanSheetPhase): void {
    planState = state;
    const show =
      !state.finished && (phase === "week-plan" || phase === "playback");
    root.hidden = !show;
    forecastLine.hidden = phase !== "week-plan";
    if (!show) {
      return;
    }

    const locked = isWeekPlanLocked(state);
    const interactive = phase === "week-plan" && !locked;

    sheetCommitted.hidden = !locked;

    const needGrams = resinNeedGrams(state);
    const onHandGrams = state.inventory.resinGrams;
    const shortGrams = Math.max(0, needGrams - onHandGrams);
    resinCol.value.textContent = formatKg(onHandGrams);
    finishedCol.value.textContent = `${state.inventory.finishedKits} kits`;
    dueCol.value.textContent = `${state.weekDue} kits`;
    finishedCol.sub.textContent = "";
    dueCol.sub.textContent = "";

    resinCol.value.classList.toggle("is-short", shortGrams > 0);
    resinCol.sub.classList.toggle("is-short", shortGrams > 0);
    if (shortGrams > 0) {
      resinCol.sub.textContent = `Short ${formatKg(shortGrams)}`;
    } else {
      resinCol.sub.textContent = `Need ${formatKg(needGrams)}`;
    }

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

    if (!crewComplete && !locked) {
      crewReadout.classList.add("is-unassigned");
      crewPlacePrompt.hidden = false;
      crewMoldText.hidden = true;
      crewPackText.hidden = true;
      crewRow.label.title = "";
      crewSplitBar.hidden = true;
    } else {
      crewReadout.classList.remove("is-unassigned");
      crewPlacePrompt.hidden = true;
      crewMoldText.hidden = false;
      crewPackText.hidden = false;
      const moldN = mold ?? 0;
      const packN = headcount - moldN;
      crewMoldText.textContent = `Mold ${moldN}`;
      crewPackText.textContent = `${packN} Pack`;
      if (crewComplete && mold !== null && !locked) {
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

    const crewLockedLabel =
      mold !== null && (crewComplete || locked)
        ? `${mold} Mold, ${headcount - mold} Pack`
        : "—";

    setRowLocked(locked, makeRow.interactive, makeRow.lockedValue, makeLockedLabel(state));
    setRowLocked(
      locked,
      resinRow.interactive,
      resinRow.lockedValue,
      `${orderKg} kg`,
    );
    setRowLocked(locked, otRow.interactive, otRow.lockedValue, overtimeDisplay(state));
    setRowLocked(locked, crewRow.interactive, crewRow.lockedValue, crewLockedLabel);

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

    if (phase === "week-plan") {
      forecastLine.textContent = formatWeekForecastLine(forecastWeek(state));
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