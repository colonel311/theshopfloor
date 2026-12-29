import type { FloorView } from "../sim/views";

export interface GameHeader {
  readonly root: HTMLElement;
  update(view: FloorView, phase: "week-plan" | "playback" | "week-review" | "month-complete"): void;
}

export function mountGameHeader(): GameHeader {
  const root = document.createElement("header");
  root.className = "game-header";

  const weekLine = document.createElement("span");
  weekLine.className = "header-week";

  const kitsLine = document.createElement("span");
  kitsLine.className = "header-kits tabular";

  root.append(weekLine, kitsLine);

  return {
    root,
    update(view, phase) {
      const weekNum = view.weekIndex + 1;
      weekLine.textContent = `Week ${weekNum} of 4`;
      if (phase === "playback") {
        kitsLine.textContent = `${view.weekMade} of ${view.dueKits} kits`;
        kitsLine.hidden = false;
      } else if (phase === "week-plan") {
        kitsLine.textContent = `${view.dueKits} kits due`;
        kitsLine.hidden = false;
      } else {
        kitsLine.hidden = true;
      }
    },
  };
}