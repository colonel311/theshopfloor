import {
  REGULAR_HOUR_COUNT,
  type DayTimeline,
  type HourTick,
  type HourTickStatus,
} from "../sim/dayTimeline";
import { MOTION_MS, prefersReducedMotion } from "./motion";

export interface DayClockPlayback {
  readonly timeline: DayTimeline;
  readonly tickIndex: number;
  readonly tickProgress: number;
  readonly dayLabel: string;
}

export interface DayClock {
  readonly root: HTMLElement;
  sync(playback: DayClockPlayback | null): void;
}

const AMBER_STATUSES = new Set<HourTickStatus>([
  "changeover",
  "maintenance",
  "pack-backlog",
  "crew-unassigned",
]);
const RED_STATUSES = new Set<HourTickStatus>(["resin-out"]);

export function clockLabelForHour(hourIndex: number): string {
  const h = 8 + hourIndex;
  return `${h}:00`;
}

export function clockTimeLine(dayLabel: string, hourIndex: number): string {
  return `${dayLabel} ${clockLabelForHour(hourIndex)}`;
}

export function hourCellTone(status: HourTickStatus): "running" | "amber" | "red" | "met" {
  if (status === "idle-target-met") {
    return "met";
  }
  if (RED_STATUSES.has(status)) {
    return "red";
  }
  if (AMBER_STATUSES.has(status)) {
    return "amber";
  }
  return "running";
}

function reasonPresentation(
  tick: HourTick,
): { text: string; tone: "none" | "secondary" | "amber" | "red" } {
  if (tick.status === "running") {
    return { text: "", tone: "none" };
  }
  if (tick.status === "idle-target-met") {
    return { text: "Target met", tone: "secondary" };
  }
  const tone = RED_STATUSES.has(tick.status) ? "red" : "amber";
  return { text: tick.reason, tone };
}

export function mountDayClock(): DayClock {
  const root = document.createElement("div");
  root.className = "day-clock day-clock-dormant";
  root.id = "day-clock";

  const row = document.createElement("div");
  row.className = "day-clock-row";

  const timeEl = document.createElement("span");
  timeEl.className = "day-clock-time tabular";

  const reasonEl = document.createElement("span");
  reasonEl.className = "day-clock-reason";

  row.append(timeEl, reasonEl);

  const strip = document.createElement("div");
  strip.className = "day-clock-strip";

  const labels = document.createElement("div");
  labels.className = "day-clock-labels";

  root.append(row, strip, labels);

  let lastReason = "";

  return {
    root,
    sync(playback) {
      if (!playback) {
        root.classList.add("day-clock-dormant");
        return;
      }
      root.classList.remove("day-clock-dormant");
      const { timeline, tickIndex, tickProgress, dayLabel } = playback;
      const tick = timeline.hours[tickIndex];
      if (!tick) {
        return;
      }

      timeEl.textContent = clockTimeLine(dayLabel, tick.hour);
      timeEl.classList.toggle("is-overtime", tick.overtime);

      const reason = reasonPresentation(tick);
      const nextReason = reason.text;
      if (nextReason !== lastReason) {
        reasonEl.classList.add("is-swapping");
        if (prefersReducedMotion()) {
          reasonEl.textContent = nextReason;
          reasonEl.classList.remove("is-swapping");
        } else {
          window.setTimeout(() => {
            reasonEl.textContent = nextReason;
            reasonEl.className = "day-clock-reason";
            if (reason.tone === "amber") {
              reasonEl.classList.add("is-amber");
            } else if (reason.tone === "red") {
              reasonEl.classList.add("is-red");
            } else if (reason.tone === "secondary") {
              reasonEl.classList.add("is-secondary");
            }
            reasonEl.classList.remove("is-swapping");
          }, MOTION_MS.ui / 2);
        }
        lastReason = nextReason;
      } else {
        reasonEl.textContent = nextReason;
        reasonEl.className = "day-clock-reason";
        if (reason.tone === "amber") {
          reasonEl.classList.add("is-amber");
        } else if (reason.tone === "red") {
          reasonEl.classList.add("is-red");
        } else if (reason.tone === "secondary") {
          reasonEl.classList.add("is-secondary");
        }
      }

      const regular = timeline.hours.filter((h) => !h.overtime);
      const overtime = timeline.hours.filter((h) => h.overtime);
      strip.replaceChildren();
      for (let i = 0; i < regular.length; i += 1) {
        strip.append(makeHourCell(regular[i]!, i, tickIndex, tickProgress, false));
      }
      if (overtime.length > 0) {
        const divider = document.createElement("div");
        divider.className = "day-clock-divider";
        divider.setAttribute("aria-hidden", "true");
        strip.append(divider);
        for (let i = 0; i < overtime.length; i += 1) {
          const globalIndex = REGULAR_HOUR_COUNT + i;
          strip.append(
            makeHourCell(overtime[i]!, globalIndex, tickIndex, tickProgress, true),
          );
        }
      }

      labels.replaceChildren();
      labels.append(makeHourLabel("8 AM", 0, regular.length));
      labels.append(makeHourLabel("12 PM", 3, regular.length));
      labels.append(makeHourLabel("4 PM", 7, regular.length));
    },
  };
}

function makeHourLabel(text: string, hourIndex: number, count: number): HTMLElement {
  const el = document.createElement("span");
  el.className = "day-clock-hour-label";
  el.textContent = text;
  el.style.setProperty("--hour-index", String(hourIndex));
  el.style.setProperty("--hour-count", String(Math.max(1, count)));
  return el;
}

function makeHourCell(
  tick: HourTick,
  globalIndex: number,
  currentIndex: number,
  tickProgress: number,
  overtime: boolean,
): HTMLElement {
  const cell = document.createElement("div");
  cell.className = "day-clock-cell";
  if (overtime) {
    cell.classList.add("is-overtime-hour");
  }
  const fill = document.createElement("div");
  fill.className = "day-clock-cell-fill";
  const tone = hourCellTone(tick.status);
  fill.classList.add(`tone-${tone}`);

  if (globalIndex < currentIndex) {
    cell.classList.add("is-done");
    fill.style.transform = "scaleX(1)";
  } else if (globalIndex === currentIndex) {
    cell.classList.add("is-current");
    const p = prefersReducedMotion() ? 1 : Math.max(0, Math.min(1, tickProgress));
    fill.style.transform = `scaleX(${p})`;
    if (tick.status !== "running" && tick.status !== "idle-target-met") {
      cell.classList.add(tone === "red" ? "is-slow-red" : "is-slow-amber");
    }
  } else {
    cell.classList.add("is-future");
    fill.style.transform = "scaleX(0)";
  }

  cell.append(fill);
  return cell;
}