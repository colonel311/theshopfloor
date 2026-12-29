import type { WeekBoardView } from "../sim/scene";

/** Kiln hook: `#week-board-placeholder` — replace with scheduling board art. */
export interface WeekBoardPlaceholder {
  readonly root: HTMLElement;
  update(view: WeekBoardView, visible: boolean): void;
}

export function mountWeekBoardPlaceholder(): WeekBoardPlaceholder {
  const root = document.createElement("div");
  root.id = "week-board-placeholder";
  root.className = "week-board-placeholder";
  root.setAttribute("aria-hidden", "true");

  const title = document.createElement("p");
  title.className = "week-board-placeholder-title";
  title.textContent = "Scheduling board";

  const detail = document.createElement("p");
  detail.className = "week-board-placeholder-detail tabular";

  root.append(title, detail);

  return {
    root,
    update(view, visible) {
      root.hidden = !visible;
      root.setAttribute("aria-hidden", visible ? "false" : "true");
      detail.textContent = `Week ${view.weekIndex + 1}: ${view.dueKits} kits due`;
    },
  };
}