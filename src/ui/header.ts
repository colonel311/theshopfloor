import type { FloorView } from "../sim/views";
import { MOTION_MS, readLeadingInt, tweenNumber, type TweenHandle } from "./motion";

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
        kitsLine.classList.remove("header-kits-dormant");
        const due = view.dueKits;
        if (lastMade === null) {
          const parsed = readLeadingInt(kitsLine.textContent ?? "");
          lastMade = parsed ?? 0;
        }
        if (view.weekMade !== lastMade) {
          const from = lastMade;
          if (madeTween) {
            madeTween.retarget(view.weekMade, MOTION_MS.count);
          } else {
            madeTween = tweenNumber(from, view.weekMade, MOTION_MS.count, (n) => {
              kitsLine.textContent = `${Math.round(n)} of ${due} kits`;
            }, () => {
              kitsLine.textContent = `${view.weekMade} of ${due} kits`;
              madeTween = null;
            });
          }
          lastMade = view.weekMade;
        } else if (lastDue !== view.dueKits) {
          kitsLine.textContent = `${view.weekMade} of ${view.dueKits} kits`;
        }
        lastDue = view.dueKits;
      } else if (phase === "week-plan") {
        kitsLine.classList.add("header-kits-dormant");
        kitsLine.textContent = `0 of ${view.dueKits} kits`;
        lastMade = 0;
        lastDue = view.dueKits;
        madeTween?.cancel();
        madeTween = null;
      } else {
        kitsLine.classList.add("header-kits-dormant");
        madeTween?.cancel();
        madeTween = null;
      }
    },
  };
}