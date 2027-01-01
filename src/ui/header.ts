import type { DayTimeline } from "../sim/dayTimeline";
import type { FloorView } from "../sim/views";
import { formatDayTimelineLine } from "./dayTimelineLine";

export interface GameHeader {
  readonly root: HTMLElement;
  update(
    view: FloorView,
    phase: "week-plan" | "playback" | "week-review" | "month-complete",
    timeline?: { readonly timeline: DayTimeline; readonly hour: number },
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

  return {
    root,
    update(view, phase, timeline) {
      const weekNum = view.weekIndex + 1;
      weekLine.textContent = `Week ${weekNum} of 4`;
      if (phase === "playback") {
        kitsLine.textContent = `${view.weekMade} of ${view.dueKits} kits`;
        kitsLine.hidden = false;
        if (timeline) {
          dayTimelineLine.textContent = formatDayTimelineLine(timeline.timeline, timeline.hour);
          dayTimelineLine.hidden = dayTimelineLine.textContent.length === 0;
        } else {
          dayTimelineLine.hidden = true;
        }
      } else if (phase === "month-complete") {
        weekLine.textContent = "Month review";
        kitsLine.hidden = true;
        dayTimelineLine.hidden = true;
      } else if (phase === "week-plan") {
        kitsLine.hidden = true;
        dayTimelineLine.hidden = true;
      } else {
        kitsLine.hidden = true;
        dayTimelineLine.hidden = true;
      }
    },
  };
}