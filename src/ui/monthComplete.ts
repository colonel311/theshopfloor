import { projectMonthEndPhysical, type MonthEndPhysicalView } from "../sim/monthReview";
import type { SimState } from "../sim/types";

export interface MonthEndReviewPanel {
  readonly root: HTMLElement;
  show(state: SimState): void;
  hide(): void;
  onContinue(handler: () => void): void;
  onNewGame(handler: () => void): void;
}

/** @deprecated Use MonthEndReviewPanel */
export type MonthCompletePanel = MonthEndReviewPanel;

export function mountMonthEndReviewPanel(): MonthEndReviewPanel {
  const root = document.createElement("section");
  root.className = "panel review-panel month-end-panel";
  root.hidden = true;

  const card = document.createElement("div");
  card.className = "review-card";

  const headline = document.createElement("h2");
  headline.className = "review-headline";

  const weeksList = document.createElement("dl");
  weeksList.className = "review-facts month-week-rows";

  const summary = document.createElement("dl");
  summary.className = "review-facts";

  const readiness = document.createElement("p");

  const continueBtn = document.createElement("button");
  continueBtn.type = "button";
  continueBtn.className = "btn-primary";
  continueBtn.textContent = "Next month";

  const newGame = document.createElement("button");
  newGame.type = "button";
  newGame.className = "btn-secondary";
  newGame.textContent = "New seed";

  card.append(headline, weeksList, summary, readiness, continueBtn, newGame);
  root.append(card);

  let continueHandler: (() => void) | null = null;
  let newGameHandler: (() => void) | null = null;
  continueBtn.addEventListener("click", () => continueHandler?.());
  newGame.addEventListener("click", () => newGameHandler?.());

  function render(view: MonthEndPhysicalView): void {
    root.dataset.monthNumber = String(view.monthNumber);
    root.dataset.fiscalYear = String(view.fiscalYearNumber);
    headline.textContent = view.monthScheduleMet
      ? "Month schedule met"
      : `Month missed by ${view.monthMissKits}`;
    headline.className = view.monthScheduleMet
      ? "review-headline ok"
      : "review-headline miss";

    weeksList.replaceChildren();
    for (const row of view.weeks) {
      addFact(
        weeksList,
        `Week ${row.weekNumber}`,
        row.scheduleMet
          ? `${row.shippedKits} of ${row.dueKits}`
          : `${row.shippedKits} of ${row.dueKits}, missed ${row.missKits}`,
      );
    }

    summary.replaceChildren();
    addFact(summary, "Shipped", `${view.totalShippedKits} of ${view.totalDueKits}`);
    addFact(summary, "Backlog", String(view.backlogCarried));
    addFact(summary, "Scrap", String(view.scrapKits));
    addFact(summary, "People", `${view.crewAtMold} mold, ${view.crewAtPack} pack`);
    addFact(summary, "Finished on hand", String(view.finishedOnHand));
    addFact(summary, "Resin", `${view.resinKg} kg`);

    const showReadiness = view.zoomReadiness.length > 0;
    readiness.hidden = !showReadiness;
    readiness.textContent = showReadiness ? view.zoomReadiness : "";
  }

  return {
    root,
    show(state) {
      const view = projectMonthEndPhysical(state);
      if (!view) {
        root.hidden = true;
        delete root.dataset.monthNumber;
        delete root.dataset.fiscalYear;
        return;
      }
      root.hidden = false;
      render(view);
    },
    hide() {
      root.hidden = true;
      delete root.dataset.monthNumber;
      delete root.dataset.fiscalYear;
    },
    onContinue(handler) {
      continueHandler = handler;
    },
    onNewGame(handler) {
      newGameHandler = handler;
    },
  };
}

export const mountMonthCompletePanel = mountMonthEndReviewPanel;

function addFact(list: HTMLDListElement, term: string, value: string): void {
  const dt = document.createElement("dt");
  dt.textContent = term;
  const dd = document.createElement("dd");
  dd.textContent = value;
  list.append(dt, dd);
}