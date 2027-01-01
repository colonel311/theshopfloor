import type { ZoomScene } from "../sim/scene";
import type { FloorView } from "../sim/views";
import { MOTION_MS } from "./motion";

export interface ScheduleStrip {
  readonly root: HTMLElement;
  readonly planSheetHost: HTMLElement;
  readonly eventSummaryHost: HTMLElement;
  update(
    view: FloorView,
    phase: "week-plan" | "playback" | "week-review" | "month-complete",
    zoomScene?: ZoomScene,
  ): void;
  /** Pace marker and pace line during playback — no week-stack rebuild. */
  updatePlaybackMotion(view: FloorView): void;
  /** Docks the pace readout under the day clock during playback. */
  attachPaceUnderClock(clockRoot: HTMLElement): void;
  setRunWeekGate(blocked: boolean, reason: string): void;
  onRunWeek(handler: () => void): void;
}

const DAY_NAMES: Record<string, string> = {
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
};

function paceStatus(view: FloorView): { text: string; ahead: boolean } {
  const day = DAY_NAMES[view.dayLabel] ?? view.dayLabel;
  if (view.aheadKits > 0) {
    return { text: `${day}: ${view.aheadKits} kits ahead of pace`, ahead: true };
  }
  if (view.aheadKits < 0) {
    return { text: `${day}: ${Math.abs(view.aheadKits)} kits behind pace`, ahead: false };
  }
  return { text: `${day}: on pace`, ahead: true };
}

interface WeekStackNodes {
  readonly stack: HTMLElement;
  readonly bar: HTMLElement;
  readonly marker: HTMLElement | null;
  readonly target: HTMLElement;
  backlog: HTMLElement | null;
  bank: HTMLElement | null;
}

export function mountScheduleStrip(): ScheduleStrip {
  const root = document.createElement("div");
  root.className = "schedule";

  const weeks = document.createElement("div");
  weeks.className = "schedule-weeks";

  const planSheetHost = document.createElement("div");
  planSheetHost.className = "plan-sheet-host";

  const eventSummaryHost = document.createElement("div");
  eventSummaryHost.className = "event-summaries";

  const planActions = document.createElement("div");
  planActions.className = "plan-row plan-actions";

  const runBtn = document.createElement("button");
  runBtn.type = "button";
  runBtn.className = "btn-primary";
  runBtn.textContent = "Run week";

  const runGateLine = document.createElement("p");
  runGateLine.className = "run-gate-reason";
  runGateLine.hidden = true;

  planActions.append(runBtn, runGateLine);

  const pace = document.createElement("div");
  pace.className = "schedule-pace";

  const paceMade = document.createElement("span");
  paceMade.className = "pace-made pace-swap tabular";

  pace.append(paceMade);
  root.append(weeks, planSheetHost, eventSummaryHost, planActions, pace);

  let onRun: (() => void) | null = null;
  let stacks: WeekStackNodes[] | null = null;
  let lastPaceText = "";
  let lastAhead: boolean | null = null;
  let lastPlaybackWeekIndex = -1;
  let lastBarHeight = 0;
  let paceClockRoot: HTMLElement | null = null;
  let paceHomeParent: HTMLElement | null = null;

  function dockPaceForPlayback(on: boolean): void {
    if (!paceClockRoot) {
      return;
    }
    if (on) {
      if (pace.parentElement !== paceClockRoot) {
        paceHomeParent = pace.parentElement;
        paceClockRoot.append(pace);
      }
      pace.classList.add("schedule-pace-under-clock");
      return;
    }
    pace.classList.remove("schedule-pace-under-clock");
    if (paceHomeParent && pace.parentElement !== paceHomeParent) {
      paceHomeParent.append(pace);
    }
  }

  runBtn.addEventListener("click", () => {
    if (runBtn.disabled) {
      return;
    }
    onRun?.();
  });

  function barHeight(kits: number): number {
    return Math.min(52, 10 + Math.round(kits / 22));
  }

  function ensureStacks(): WeekStackNodes[] {
    if (stacks) {
      return stacks;
    }
    const built: WeekStackNodes[] = [];
    for (let i = 0; i < 4; i += 1) {
      const stack = document.createElement("div");
      stack.className = "week-stack";
      const barWrap = document.createElement("div");
      barWrap.className = "week-bar-wrap";
      const bar = document.createElement("div");
      bar.className = "week-bar";
      bar.style.height = "12px";
      const marker = document.createElement("div");
      marker.className = "pace-marker ahead";
      marker.hidden = true;
      bar.append(marker);
      barWrap.append(bar);
      const caption = document.createElement("span");
      caption.className = "week-caption";
      caption.textContent = `Wk ${i + 1}`;
      const target = document.createElement("span");
      target.className = "week-target tabular";
      stack.append(barWrap, caption, target);
      weeks.append(stack);
      built.push({ stack, bar, marker, target, backlog: null, bank: null });
    }
    stacks = built;
    return built;
  }

  return {
    root,
    planSheetHost,
    eventSummaryHost,
    setRunWeekGate(blocked, reason) {
      runBtn.disabled = blocked;
      if (blocked && reason) {
        runGateLine.textContent = reason;
        runGateLine.hidden = false;
      } else {
        runGateLine.hidden = true;
        runGateLine.textContent = "";
      }
    },
    onRunWeek(handler) {
      onRun = handler;
    },
    attachPaceUnderClock(clockRoot) {
      paceClockRoot = clockRoot;
    },
    update(view, phase, zoomScene) {
      const floorPlayback =
        phase === "playback" && (zoomScene === undefined || zoomScene === "day");
      root.classList.toggle("schedule-playback", floorPlayback);
      planActions.classList.toggle("plan-actions-dormant", phase !== "week-plan");
      const showEventSummaries =
        phase === "week-plan" || (phase === "playback" && zoomScene === "week");
      eventSummaryHost.hidden = !showEventSummaries;
      pace.classList.toggle("schedule-pace-visible", phase === "playback");
      dockPaceForPlayback(phase === "playback");
      const schedule = view.monthSchedule;
      const progress = view.dueKits > 0 ? Math.min(1, view.weekMade / view.dueKits) : 0;
      const ahead = view.aheadKits >= 0;
      const weekStacks = ensureStacks();
      for (let i = 0; i < 4; i += 1) {
        const nodes = weekStacks[i]!;
        const kits = schedule[i] ?? 0;
        const h = barHeight(kits);
        nodes.bar.style.height = `${h}px`;
        nodes.bar.classList.toggle("current", i === view.weekIndex);
        nodes.bar.classList.toggle("future", i > view.weekIndex);

        nodes.backlog?.remove();
        nodes.bank?.remove();
        nodes.backlog = null;
        nodes.bank = null;

        if (i === view.weekIndex && view.backlogIn > 0) {
          const red = document.createElement("div");
          red.className = "backlog-segment";
          red.style.height = `${Math.min(h - 4, barHeight(view.backlogIn))}px`;
          nodes.bar.prepend(red);
          nodes.backlog = red;
        }
        if (i === view.weekIndex + 1 && view.bankedKits > 0) {
          const bank = document.createElement("div");
          bank.className = "banked-segment";
          const bankH = Math.min(h - 2, barHeight(view.bankedKits));
          bank.style.height = `${bankH}px`;
          nodes.bar.prepend(bank);
          nodes.bank = bank;
        }

        if (i === view.weekIndex && phase === "playback") {
          nodes.marker!.hidden = false;
          nodes.marker!.style.bottom = `${Math.round(progress * h)}px`;
          nodes.marker!.classList.toggle("ahead", ahead);
          nodes.marker!.classList.toggle("behind", !ahead);
          lastPlaybackWeekIndex = view.weekIndex;
          lastBarHeight = h;
        } else {
          nodes.marker!.hidden = true;
        }

        if (i === view.weekIndex + 1 && view.bankedKits > 0) {
          nodes.target.textContent = `${kits} +${view.bankedKits} banked`;
        } else {
          nodes.target.textContent = String(kits);
        }
      }

      if (phase === "playback") {
        const status = paceStatus(view);
        if (status.text !== lastPaceText) {
          paceMade.classList.add("is-changing");
          window.setTimeout(() => {
            paceMade.textContent = status.text;
            paceMade.classList.remove("is-changing");
          }, Math.min(80, MOTION_MS.ui / 2));
          lastPaceText = status.text;
        }
        if (lastAhead === null || status.ahead !== lastAhead) {
          paceMade.classList.toggle("ahead", status.ahead);
          paceMade.classList.toggle("behind", !status.ahead);
          lastAhead = status.ahead;
        }
      }
    },
    updatePlaybackMotion(view) {
      if (!stacks || lastPlaybackWeekIndex < 0) {
        return;
      }
      const progress = view.dueKits > 0 ? Math.min(1, view.weekMade / view.dueKits) : 0;
      const ahead = view.aheadKits >= 0;
      const nodes = stacks[lastPlaybackWeekIndex];
      if (!nodes?.marker) {
        return;
      }
      const h = lastBarHeight > 0 ? lastBarHeight : barHeight(view.monthSchedule[lastPlaybackWeekIndex] ?? 0);
      nodes.marker.hidden = false;
      nodes.marker.style.bottom = `${Math.round(progress * h)}px`;
      nodes.marker.classList.toggle("ahead", ahead);
      nodes.marker.classList.toggle("behind", !ahead);

      const status = paceStatus(view);
      if (status.text !== lastPaceText) {
        paceMade.classList.add("is-changing");
        window.setTimeout(() => {
          paceMade.textContent = status.text;
          paceMade.classList.remove("is-changing");
        }, Math.min(80, MOTION_MS.ui / 2));
        lastPaceText = status.text;
      }
      if (lastAhead === null || status.ahead !== lastAhead) {
        paceMade.classList.toggle("ahead", status.ahead);
        paceMade.classList.toggle("behind", !status.ahead);
        lastAhead = status.ahead;
      }
    },
  };
}