import { retailerPackagingEvent } from "../data/events";
import { setPackagingResponse } from "../sim/events";
import type { SimState } from "../sim/types";

export interface EventPanel {
  readonly root: HTMLElement;
  sync(state: SimState, visible: boolean): void;
  onChange(handler: (next: SimState) => void): void;
}

export function mountEventPanel(): EventPanel {
  const root = document.createElement("div");
  root.className = "event-panel";
  root.hidden = true;

  const title = document.createElement("p");
  title.className = "event-title";

  const body = document.createElement("p");
  body.className = "event-body";

  const hint = document.createElement("p");
  hint.className = "event-hint";

  const choices = document.createElement("div");
  choices.className = "event-choices";

  root.append(title, body, hint, choices);

  let current: SimState | null = null;
  let onChange: ((s: SimState) => void) | null = null;

  function rebuildChoices(state: SimState): void {
    choices.replaceChildren();
    const selected = state.packaging.response;
    for (const response of retailerPackagingEvent.responses) {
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
        const next = setPackagingResponse(current, response.id);
        current = next;
        rebuildChoices(next);
        onChange?.(next);
      });
      choices.append(btn);
    }
  }

  return {
    root,
    sync(state, visible) {
      current = state;
      const show = visible && state.packaging.arrived;
      root.hidden = !show;
      if (!show) {
        return;
      }
      title.textContent = retailerPackagingEvent.title;
      body.textContent = retailerPackagingEvent.description;
      const firstTime = !state.packaging.hintSeen && state.packaging.response === null;
      hint.textContent = firstTime ? retailerPackagingEvent.plainHint : "";
      hint.hidden = !firstTime;
      rebuildChoices(state);
    },
    onChange(handler) {
      onChange = handler;
    },
  };
}