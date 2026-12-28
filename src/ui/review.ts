import type { SimState } from "../sim/types";

export interface WeekReviewPanel {
  readonly root: HTMLElement;
  show(state: SimState): void;
  hide(): void;
  onContinue(handler: () => void): void;
}

export function mountWeekReviewPanel(): WeekReviewPanel {
  const root = document.createElement("section");
  root.className = "panel review-panel";
  root.hidden = true;

  const list = document.createElement("dl");
  list.className = "review-facts";

  const cont = document.createElement("button");
  cont.type = "button";
  cont.className = "primary";
  cont.textContent = "Next week";

  root.append(list, cont);

  let handler: (() => void) | null = null;

  cont.addEventListener("click", () => handler?.());

  function show(state: SimState): void {
    root.hidden = false;
    root.querySelectorAll(".review-badge").forEach((node) => node.remove());
    list.replaceChildren();
    const last = state.weekResults[state.weekResults.length - 1];
    const due = state.weekDue;
    const shipped = last?.shippedKits ?? state.weekShipped;
    const backlog = state.backlog;
    const scrap = state.actuals.scrapKits;
    const people = state.crew.headcount;
    addFact(list, "Shipped", `${shipped} of ${due}`);
    addFact(list, "Backlog", String(backlog));
    addFact(list, "Scrap", String(scrap));
    addFact(list, "People", String(people));
    const met = shipped >= due;
    const badge = document.createElement("p");
    badge.className = met ? "review-badge ok" : "review-badge miss";
    badge.textContent = met ? "Schedule met" : "Schedule missed";
    root.insertBefore(badge, list);
  }

  function hide(): void {
    root.hidden = true;
    root.querySelectorAll(".review-badge").forEach((node) => node.remove());
  }

  return {
    root,
    show,
    hide,
    onContinue(h) {
      handler = h;
    },
  };
}

function addFact(list: HTMLDListElement, term: string, value: string): void {
  const dt = document.createElement("dt");
  dt.textContent = term;
  const dd = document.createElement("dd");
  dd.textContent = value;
  list.append(dt, dd);
}