import type { DayTimeline } from "../sim/dayTimeline";
import type { FloorView } from "../sim/views";
import { formatDayTimelineLine } from "./dayTimelineLine";
import { MOTION_MS, readLeadingInt, tweenNumber, type TweenHandle } from "./motion";

export interface HeaderPlaybackContext {
  readonly weekMadeTarget?: number;
  readonly playbackTickMs?: number;
  readonly timeline?: { readonly timeline: DayTimeline; readonly hour: number };
}

export interface GameHeader {
  readonly root: HTMLElement;
  update(
    view: FloorView,
    phase: "week-plan" | "playback" | "week-review" | "month-complete",
    playback?: HeaderPlaybackContext,
  ): void;
}

export function mountGameHeader(): GameHeader {
  const root = document.createElement("header");
  root.className = "game-header";

  const weekLine = document.createElement("span");
  weekLine.className = "header-week";

  const kitsLine = document.createElement("span");
  kitsLine.className = "header-kits tabular";

  const dayTimelineLine = document.createElement("span");
  dayTimelineLine.className = "header-day-timeline";
  dayTimelineLine.id = "day-timeline-line";

  root.append(weekLine, kitsLine, dayTimelineLine);

  let madeTween: TweenHandle | null = null;
  let lastMade: number | null = null;
  let lastDue: number | null = null;

  return {
    root,
    update(view, phase, playback) {
      const weekNum = view.weekIndex + 1;
      weekLine.textContent = `Week ${weekNum} of 4`;

      if (phase === "playback") {
        kitsLine.hidden = false;
        kitsLine.classList.remove("header-kits-dormant");
        const due = view.dueKits;
        const kitsTarget = playback?.weekMadeTarget ?? view.weekMade;
        const tickMs = playback?.playbackTickMs ?? MOTION_MS.count;
        if (lastMade === null) {
          const parsed = readLeadingInt(kitsLine.textContent ?? "");
          lastMade = parsed ?? 0;
        }
        if (kitsTarget !== lastMade) {
          const from = lastMade;
          if (madeTween) {
            madeTween.retarget(kitsTarget, tickMs);
          } else {
            madeTween = tweenNumber(from, kitsTarget, tickMs, (n) => {
              kitsLine.textContent = `${Math.round(n)} of ${due} kits`;
            }, () => {
              kitsLine.textContent = `${kitsTarget} of ${due} kits`;
              madeTween = null;
            });
          }
          lastMade = kitsTarget;
        } else if (lastDue !== view.dueKits) {
          kitsLine.textContent = `${kitsTarget} of ${view.dueKits} kits`;
        }
        lastDue = view.dueKits;

        if (playback?.timeline) {
          dayTimelineLine.textContent = formatDayTimelineLine(
            playback.timeline.timeline,
            playback.timeline.hour,
          );
          dayTimelineLine.hidden = dayTimelineLine.textContent.length === 0;
        } else {
          dayTimelineLine.hidden = true;
        }
      } else if (phase === "month-complete") {
        weekLine.textContent = "Month review";
        kitsLine.hidden = true;
        dayTimelineLine.hidden = true;
        madeTween?.cancel();
        madeTween = null;
      } else if (phase === "week-plan") {
        kitsLine.hidden = false;
        kitsLine.classList.add("header-kits-dormant");
        kitsLine.textContent = `0 of ${view.dueKits} kits`;
        dayTimelineLine.hidden = true;
        lastMade = 0;
        lastDue = view.dueKits;
        madeTween?.cancel();
        madeTween = null;
      } else {
        kitsLine.hidden = true;
        dayTimelineLine.hidden = true;
        madeTween?.cancel();
        madeTween = null;
      }
    },
  };
}