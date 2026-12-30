import type { FloorView } from "../sim/views";

export interface ScheduleStrip {
  readonly root: HTMLElement;
  readonly planSheetHost: HTMLElement;
  readonly eventSummaryHost: HTMLElement;
  update(view: FloorView, phase: "week-plan" | "playback" | "week-review" | "month-complete"): void;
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
  paceMade.className = "pace-made tabular";

  root.append(weeks, planSheetHost, eventSummaryHost, planActions, pace);

  let onRun: (() => void) | null = null;

  runBtn.addEventListener("click", () => {
    if (runBtn.disabled) {
      return;
    }
    onRun?.();
  });

  function barHeight(kits: number): number {
    return Math.min(52, 10 + Math.round(kits / 22));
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
    update(view, phase) {
      planActions.hidden = phase !== "week-plan";
      eventSummaryHost.hidden = phase !== "week-plan" && phase !== "playback";
      pace.hidden = phase !== "playback";
      weeks.replaceChildren();
      const schedule = view.monthSchedule;
      const progress = view.dueKits > 0 ? Math.min(1, view.weekMade / view.dueKits) : 0;
      const ahead = view.aheadKits >= 0;
      for (let i = 0; i < 4; i += 1) {
        const stack = document.createElement("div");
        stack.className = "week-stack";
        const kits = schedule[i] ?? 0;
        const h = barHeight(kits);
        const barWrap = document.createElement("div");
        barWrap.className = "week-bar-wrap";
        const bar = document.createElement("div");
        bar.className = "week-bar";
        bar.style.height = `${h}px`;
        if (i === view.weekIndex) {
          bar.classList.add("current");
        } else if (i > view.weekIndex) {
          bar.classList.add("future");
        }
        if (i === view.weekIndex && view.backlogIn > 0) {
          const red = document.createElement("div");
          red.className = "backlog-segment";
          red.style.height = `${Math.min(h - 4, barHeight(view.backlogIn))}px`;
          bar.append(red);
        }
        if (i === view.weekIndex + 1 && view.bankedKits > 0) {
          const bank = document.createElement("div");
          bank.className = "banked-segment";
          const bankH = Math.min(h - 2, barHeight(view.bankedKits));
          bank.style.height = `${bankH}px`;
          bar.append(bank);
        }
        if (i === view.weekIndex && phase === "playback") {
          const marker = document.createElement("div");
          marker.className = ahead ? "pace-marker ahead" : "pace-marker behind";
          marker.style.bottom = `${Math.round(progress * h)}px`;
          bar.append(marker);
        }
        barWrap.append(bar);
        const caption = document.createElement("span");
        caption.className = "week-caption";
        caption.textContent = `Wk ${i + 1}`;
        const target = document.createElement("span");
        target.className = "week-target tabular";
        if (i === view.weekIndex + 1 && view.bankedKits > 0) {
          target.textContent = `${kits} +${view.bankedKits} banked`;
        } else {
          target.textContent = String(kits);
        }
        stack.append(barWrap, caption, target);
        weeks.append(stack);
      }

      if (phase === "playback") {
        const status = paceStatus(view);
        paceMade.textContent = status.text;
        paceMade.className = status.ahead ? "pace-made ahead tabular" : "pace-made behind tabular";
        pace.replaceChildren(paceMade);
      }
    },
  };
}