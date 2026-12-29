import type { SimState, WeekResult } from "../sim/types";

export interface WeekReviewPanel {
  readonly root: HTMLElement;
  show(result: WeekResult, state: SimState): void;
  hide(): void;
  onContinue(handler: () => void): void;
}

export function mountWeekReviewPanel(): WeekReviewPanel {
  const root = document.createElement("section");
  root.className = "panel review-panel";
  root.hidden = true;

  const card = document.createElement("div");
  card.className = "review-card";

  const headline = document.createElement("h2");
  headline.className = "review-headline";

  const list = document.createElement("dl");
  list.className = "review-facts";

  const cont = document.createElement("button");
  cont.type = "button";
  cont.className = "btn-primary";
  cont.textContent = "Next week";

  card.append(headline, list, cont);
  root.append(card);

  let handler: (() => void) | null = null;
  cont.addEventListener("click", () => handler?.());

  function show(result: WeekResult, state: SimState): void {
    root.hidden = false;
    list.replaceChildren();
    const shipped = result.shippedKits;
    const due = result.dueKits;
    const made = result.madeKits;
    addFact(list, "Shipped", `${shipped} of ${due}`);
    addFact(list, "Made", String(made));
    addFact(list, "Scrap", String(result.scrapKits));
    addFact(list, "Backlog", String(result.backlogOut));
    addFact(list, "People", `${state.crew.atMold} mold, ${state.crew.atPack} pack`);
    const met = shipped >= due;
    const miss = Math.max(0, due - shipped);
    headline.textContent = met ? "Schedule met" : `Missed by ${miss}`;
    headline.className = met ? "review-headline ok" : "review-headline miss";
    const lastWeek = result.weekIndex >= state.industry.calendar.weeksPerMonth - 1;
    cont.textContent = lastWeek ? "Finish month" : "Next week";
  }

  return {
    root,
    show,
    hide() {
      root.hidden = true;
    },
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