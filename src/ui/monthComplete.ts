import {
  projectMonthEndPhysical,
  projectZoomProgress,
  type MonthEndPhysicalView,
} from "../sim";
import type { SimState } from "../sim/types";
import { mountWeekBoardProgressTiles } from "./weekBoardProgressTiles";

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

  const body = document.createElement("div");
  body.className = "week-review-body";

  const title = document.createElement("p");
  title.className = "week-review-title";

  const shipLine = document.createElement("p");
  shipLine.className = "week-review-ship-line";

  const shipStatus = document.createElement("p");
  shipStatus.className = "week-review-ship-status";

  const boardTiles = mountWeekBoardProgressTiles("Week board progress");

  const actions = document.createElement("div");
  actions.className = "month-end-actions";

  const continueBtn = document.createElement("button");
  continueBtn.type = "button";
  continueBtn.className = "btn-primary";
  continueBtn.textContent = "Next month";

  const newGame = document.createElement("button");
  newGame.type = "button";
  newGame.className = "btn-outlined";
  newGame.textContent = "New seed";

  actions.append(continueBtn, newGame);
  body.append(title, shipLine, shipStatus, boardTiles.root, actions);
  root.append(body);

  let continueHandler: (() => void) | null = null;
  let newGameHandler: (() => void) | null = null;
  continueBtn.addEventListener("click", () => continueHandler?.());
  newGame.addEventListener("click", () => newGameHandler?.());

  function renderPhysical(view: MonthEndPhysicalView): void {
    title.textContent = `Month ${view.monthNumber}`;
    root.dataset.monthNumber = String(view.monthNumber);
    root.dataset.fiscalYear = String(view.fiscalYearNumber);
    shipLine.textContent = `Shipped ${view.totalShippedKits} of ${view.totalDueKits} kits`;
    shipStatus.textContent = view.monthScheduleMet ? "On target" : "Missed";
    shipStatus.className = view.monthScheduleMet
      ? "week-review-ship-status status-ok"
      : "week-review-ship-status status-bad";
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
      renderPhysical(view);
      const progress = projectZoomProgress(state);
      boardTiles.sync(progress.rollingWindow, false);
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