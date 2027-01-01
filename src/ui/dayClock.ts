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

export interface DayClockPlaceholder {
  readonly placeholder: true;
  readonly dayLabel: string;
}

export type DayClockState = DayClockPlayback | DayClockPlaceholder;

export interface DayClock {
  readonly root: HTMLElement;
  sync(state: DayClockState | null): void;
  /** Hour cells only — for per-frame playback progress without a full sync. */
  updateTickProgress(tickProgress: number): void;
}

const AMBER_STATUSES = new Set<HourTickStatus>([
  "changeover",
  "maintenance",
  "pack-backlog",
  "crew-unassigned",
]);
const RED_STATUSES = new Set<HourTickStatus>(["resin-out"]);

export function formatClock12(dayLabel: string, hourIndex: number): string {
  const h24 = 8 + hourIndex;
  const isPm = h24 >= 12;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${dayLabel} ${h12}:00 ${isPm ? "PM" : "AM"}`;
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

export function reasonPresentation(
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

/** Sticky reason for the clock row: last non-running tick, held until the next running hour. */
export function clockReasonForPlayback(
  hours: readonly HourTick[],
  tickIndex: number,
): ReturnType<typeof reasonPresentation> {
  const current = hours[tickIndex];
  if (!current) {
    return { text: "", tone: "none" };
  }

  const direct = reasonPresentation(current);
  if (direct.text) {
    return direct;
  }

  for (let i = tickIndex; i >= 0; i -= 1) {
    const tick = hours[i]!;
    const held = reasonPresentation(tick);
    if (!held.text) {
      continue;
    }
    if (current.status === "running" && current.hour > tick.hour) {
      return { text: "", tone: "none" };
    }
    return held;
  }

  return { text: "", tone: "none" };
}

export function mountDayClock(): DayClock {
  const root = document.createElement("div");
  root.className = "day-clock";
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
  labels.append(
    hourLabel("8 AM"),
    hourLabel("12 PM"),
    hourLabel("4 PM"),
  );

  root.append(row, strip, labels);

  let lastReason = "";
  let placeholderBuilt = false;
  let playbackHours: readonly HourTick[] | null = null;
  let playbackTickIndex = -1;
  let playbackOvertimeHours: readonly HourTick[] = [];

  function hourLabel(text: string): HTMLElement {
    const el = document.createElement("span");
    el.className = "day-clock-hour-label";
    el.textContent = text;
    return el;
  }

  function buildPlaceholderStrip(): void {
    strip.replaceChildren();
    for (let i = 0; i < REGULAR_HOUR_COUNT; i += 1) {
      const cell = document.createElement("div");
      cell.className = "day-clock-cell is-future";
      const fill = document.createElement("div");
      fill.className = "day-clock-cell-fill tone-running";
      fill.style.transform = "scaleX(0)";
      cell.append(fill);
      strip.append(cell);
    }
    placeholderBuilt = true;
  }

  function updateCell(
    cell: HTMLElement,
    globalIndex: number,
    tick: HourTick,
    currentIndex: number,
    tickProgress: number,
    overtime: boolean,
  ): void {
    cell.className = "day-clock-cell";
    if (overtime) {
      cell.classList.add("is-overtime-hour");
    }
    const fill = cell.querySelector(".day-clock-cell-fill") as HTMLElement;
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
  }

  return {
    root,
    sync(state) {
      if (!state) {
        root.classList.add("day-clock-off");
        playbackHours = null;
        playbackTickIndex = -1;
        return;
      }
      root.classList.remove("day-clock-off");

      if ("placeholder" in state) {
        playbackHours = null;
        playbackTickIndex = -1;
        if (!placeholderBuilt) {
          buildPlaceholderStrip();
        }
        timeEl.textContent = formatClock12(state.dayLabel, 0);
        timeEl.classList.remove("is-overtime");
        reasonEl.textContent = "";
        reasonEl.className = "day-clock-reason";
        lastReason = "";
        return;
      }

      const { timeline, tickIndex, tickProgress, dayLabel } = state;
      const tick = timeline.hours[tickIndex];
      if (!tick) {
        return;
      }
      playbackHours = timeline.hours.filter((h) => !h.overtime);
      playbackOvertimeHours = timeline.hours.filter((h) => h.overtime);
      playbackTickIndex = tickIndex;

      timeEl.textContent = formatClock12(dayLabel, tick.hour);
      timeEl.classList.toggle("is-overtime", tick.overtime);

      const reason = clockReasonForPlayback(timeline.hours, tickIndex);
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

      const regular = playbackHours;
      const overtime = playbackOvertimeHours;
      const needRebuild =
        strip.children.length !== regular.length + (overtime.length > 0 ? 1 + overtime.length : 0);

      if (needRebuild) {
        strip.replaceChildren();
        for (let i = 0; i < regular.length; i += 1) {
          const cell = document.createElement("div");
          const fill = document.createElement("div");
          fill.className = "day-clock-cell-fill";
          cell.append(fill);
          strip.append(cell);
        }
        if (overtime.length > 0) {
          const divider = document.createElement("div");
          divider.className = "day-clock-divider";
          divider.setAttribute("aria-hidden", "true");
          strip.append(divider);
          for (let i = 0; i < overtime.length; i += 1) {
            const cell = document.createElement("div");
            const fill = document.createElement("div");
            fill.className = "day-clock-cell-fill";
            cell.append(fill);
            strip.append(cell);
          }
        }
        placeholderBuilt = false;
      }

      let cellIndex = 0;
      for (let i = 0; i < regular.length; i += 1) {
        const cell = strip.children[cellIndex] as HTMLElement;
        updateCell(cell, i, regular[i]!, tickIndex, tickProgress, false);
        cellIndex += 1;
      }
      if (overtime.length > 0) {
        cellIndex += 1;
        for (let i = 0; i < overtime.length; i += 1) {
          const globalIndex = REGULAR_HOUR_COUNT + i;
          const cell = strip.children[cellIndex] as HTMLElement;
          updateCell(cell, globalIndex, overtime[i]!, tickIndex, tickProgress, true);
          cellIndex += 1;
        }
      }
    },
    updateTickProgress(tickProgress: number) {
      if (!playbackHours || playbackTickIndex < 0) {
        return;
      }
      const regular = playbackHours;
      const overtime = playbackOvertimeHours;
      let cellIndex = 0;
      for (let i = 0; i < regular.length; i += 1) {
        const cell = strip.children[cellIndex] as HTMLElement;
        updateCell(cell, i, regular[i]!, playbackTickIndex, tickProgress, false);
        cellIndex += 1;
      }
      if (overtime.length > 0) {
        cellIndex += 1;
        for (let i = 0; i < overtime.length; i += 1) {
          const globalIndex = REGULAR_HOUR_COUNT + i;
          const cell = strip.children[cellIndex] as HTMLElement;
          updateCell(cell, globalIndex, overtime[i]!, playbackTickIndex, tickProgress, true);
          cellIndex += 1;
        }
      }
    },
  };
}