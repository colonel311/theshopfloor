import type { FloorView } from "../sim/views";
import { MOTION_MS, tweenNumber, type TweenHandle } from "./motion";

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

  let madeTween: TweenHandle | null = null;
  let lastMade: number | null = null;
  let lastDue: number | null = null;

  return {
    root,
    update(view, phase) {
      const weekNum = view.weekIndex + 1;
      weekLine.textContent = `Week ${weekNum} of 4`;
      if (phase === "playback") {
        kitsLine.hidden = false;
        if (lastMade === null || view.weekMade !== lastMade) {
          madeTween?.cancel();
          const from = lastMade ?? view.weekMade;
          const due = view.dueKits;
          madeTween = tweenNumber(from, view.weekMade, MOTION_MS.count, (n) => {
            kitsLine.textContent = `${Math.round(n)} of ${due} kits`;
          }, () => {
            kitsLine.textContent = `${view.weekMade} of ${due} kits`;
          });
          lastMade = view.weekMade;
        } else if (lastDue !== view.dueKits) {
          kitsLine.textContent = `${view.weekMade} of ${view.dueKits} kits`;
        }
        lastDue = view.dueKits;
      } else if (phase === "week-plan") {
        kitsLine.hidden = true;
        lastMade = null;
        lastDue = null;
        madeTween?.cancel();
      } else {
        kitsLine.hidden = true;
      }
    },
  };
}