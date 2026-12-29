import { distributorSecondKitEvent, type SecondKitResponseId } from "../data/events";
import { applyWeekPlan } from "../sim/player";
import { captainLineActive, setSecondKitResponse } from "../sim/secondKit";
import { WeekPlanLockedError } from "../sim/weekPlan";
import type { SimState } from "../sim/types";

const SECOND_KIT_BODY =
  "A distributor wants a captain kit molded alongside troopers. Every switch costs press time.";

export interface SecondKitPanel {
  readonly root: HTMLElement;
  sync(state: SimState, visible: boolean): void;
  onChange(handler: (next: SimState) => void): void;
}

export function mountSecondKitPanel(): SecondKitPanel {
  const root = document.createElement("div");
  root.className = "event-panel second-kit-panel";
  root.hidden = true;

  const title = document.createElement("p");
  title.className = "event-title";

  const body = document.createElement("p");
  body.className = "event-body";

  const hintToggle = document.createElement("button");
  hintToggle.type = "button";
  hintToggle.className = "hint-link";
  hintToggle.textContent = "Show tradeoffs";
  hintToggle.hidden = true;

  const hint = document.createElement("p");
  hint.className = "event-hint";
  hint.hidden = true;

  const choices = document.createElement("div");
  choices.className = "event-choices";

  const batchRow = document.createElement("div");
  batchRow.className = "batch-row";
  batchRow.hidden = true;

  const batchLabel = document.createElement("span");
  batchLabel.className = "batch-label";

  const batchDown = document.createElement("button");
  batchDown.type = "button";
  batchDown.className = "btn-secondary";
  batchDown.textContent = "Smaller batch";

  const batchUp = document.createElement("button");
  batchUp.type = "button";
  batchUp.className = "btn-secondary";
  batchUp.textContent = "Larger batch";

  batchRow.append(batchLabel, batchDown, batchUp);

  root.append(title, body, hintToggle, hint, choices, batchRow);

  let current: SimState | null = null;
  let onChange: ((s: SimState) => void) | null = null;
  let hintOpen = false;

  hintToggle.addEventListener("click", () => {
    hintOpen = !hintOpen;
    hint.hidden = !hintOpen;
    hintToggle.textContent = hintOpen ? "Hide tradeoffs" : "Show tradeoffs";
  });

  function rebuildChoices(state: SimState): void {
    choices.replaceChildren();
    const selected = state.secondKit.response;
    for (const response of distributorSecondKitEvent.responses) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn-secondary event-choice";
      btn.textContent = response.label;
      if (selected === response.id) {
        btn.classList.add("selected");
      }
      btn.addEventListener("click", () => {
        if (!current) {
          return;
        }
        const next = setSecondKitResponse(current, response.id as SecondKitResponseId);
        current = next;
        rebuildChoices(next);
        syncBatch(next);
        onChange?.(next);
      });
      choices.append(btn);
    }
  }

  function syncBatch(state: SimState): void {
    const show = captainLineActive(state);
    batchRow.hidden = !show;
    if (!show) {
      return;
    }
    batchLabel.textContent = `Batch ${state.weekPlan.batchKits} kits`;
  }

  batchDown.addEventListener("click", () => {
    if (!current || !captainLineActive(current)) {
      return;
    }
    const step = 10;
    const nextBatch = Math.max(5, current.weekPlan.batchKits - step);
    try {
      let next = applyWeekPlan(current, { batchKits: nextBatch });
      next = {
        ...next,
        productionRun: {
          ...next.productionRun,
          batchRemaining: Math.min(next.productionRun.batchRemaining, nextBatch),
        },
      };
      current = next;
    } catch (err) {
      if (err instanceof WeekPlanLockedError) {
        return;
      }
      throw err;
    }
    syncBatch(current);
    onChange?.(current);
  });

  batchUp.addEventListener("click", () => {
    if (!current || !captainLineActive(current)) {
      return;
    }
    const step = 10;
    const nextBatch = Math.min(120, current.weekPlan.batchKits + step);
    try {
      current = applyWeekPlan(current, { batchKits: nextBatch });
    } catch (err) {
      if (err instanceof WeekPlanLockedError) {
        return;
      }
      throw err;
    }
    syncBatch(current);
    onChange?.(current);
  });

  return {
    root,
    sync(state, visible) {
      current = state;
      const show = visible && state.secondKit.arrived;
      root.hidden = !show;
      if (!show) {
        return;
      }
      title.textContent = distributorSecondKitEvent.title;
      body.textContent = SECOND_KIT_BODY;
      const showHintControl = !state.secondKit.hintSeen && state.secondKit.response === null;
      hintToggle.hidden = !showHintControl;
      hint.textContent = distributorSecondKitEvent.plainHint;
      if (!showHintControl) {
        hint.hidden = true;
        hintOpen = false;
        hintToggle.textContent = "Show tradeoffs";
      } else if (!hintOpen) {
        hint.hidden = true;
      }
      rebuildChoices(state);
      syncBatch(state);
    },
    onChange(handler) {
      onChange = handler;
    },
  };
}