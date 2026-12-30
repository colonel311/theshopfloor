import { qualityReturnsCrisisEvent, type QualityReturnsResponseId } from "../data/events";
import { setQualityReturnsResponse } from "../sim/qualityReturns";
import type { SimState } from "../sim/types";

export interface QualityReturnsPanel {
  readonly root: HTMLElement;
  sync(state: SimState, visible: boolean): void;
  onChange(handler: (next: SimState) => void): void;
}

export function mountQualityReturnsPanel(): QualityReturnsPanel {
  const root = document.createElement("div");
  root.className = "event-panel quality-returns-panel";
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

  const routing = document.createElement("p");
  routing.className = "event-routing";

  root.append(title, body, hintToggle, hint, choices, routing);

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
    const selected = state.qualityReturns.response;
    for (const response of qualityReturnsCrisisEvent.responses) {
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
        const next = setQualityReturnsResponse(current, response.id as QualityReturnsResponseId);
        current = next;
        rebuildChoices(next);
        syncRouting(next);
        onChange?.(next);
      });
      choices.append(btn);
    }
  }

  function syncRouting(state: SimState): void {
    if (!state.qualityReturns.response) {
      routing.hidden = true;
      return;
    }
    routing.hidden = false;
    const returns = state.inventory.kits.trooper?.returns ?? 0;
    const rework = state.inventory.kits.trooper?.rework ?? 0;
    routing.textContent = `Returns queue ${returns}, rework loop ${rework}`;
  }

  return {
    root,
    sync(state, visible) {
      current = state;
      const show = visible && state.qualityReturns.arrived;
      root.hidden = !show;
      if (!show) {
        return;
      }
      title.textContent = qualityReturnsCrisisEvent.title;
      body.textContent = qualityReturnsCrisisEvent.description;
      const showHintControl =
        !state.qualityReturns.hintSeen && state.qualityReturns.response === null;
      hintToggle.hidden = !showHintControl;
      hint.textContent = qualityReturnsCrisisEvent.plainHint;
      if (!showHintControl) {
        hint.hidden = true;
        hintOpen = false;
        hintToggle.textContent = "Show tradeoffs";
      } else if (!hintOpen) {
        hint.hidden = true;
      }
      rebuildChoices(state);
      syncRouting(state);
    },
    onChange(handler) {
      onChange = handler;
    },
  };
}