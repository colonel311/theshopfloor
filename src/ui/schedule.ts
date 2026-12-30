import type { SimState } from "../sim/types";
import type { FloorView } from "../sim/views";
import { applyWeekPlan, setPendingOvertimeWeeks } from "../sim/player";
import { forecastWeek } from "../sim/weekForecast";
import { makeTargetShortfallWarning, WeekPlanLockedError } from "../sim/weekPlan";
import { formatWeekForecastLine } from "./weekPlanForecast";

export interface ScheduleStrip {
  readonly root: HTMLElement;
  readonly eventSummaryHost: HTMLElement;
  update(view: FloorView, phase: "week-plan" | "playback" | "week-review" | "month-complete"): void;
  setPlanState(state: SimState): void;
  setRunWeekGate(blocked: boolean, reason: string): void;
  onPlanChange(handler: (next: SimState) => void): void;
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

function formatMakeTarget(state: SimState): string {
  if (state.weekPlan.makeTarget === "capacity") {
    return "full capacity";
  }
  return `${state.weekPlan.makeTarget} kits`;
}

export function mountScheduleStrip(): ScheduleStrip {
  const root = document.createElement("div");
  root.className = "schedule";

  const weeks = document.createElement("div");
  weeks.className = "schedule-weeks";

  const planControls = document.createElement("div");
  planControls.className = "plan-row plan-controls";

  const makeLine = document.createElement("span");
  makeLine.className = "plan-make";

  const otLockLine = document.createElement("span");
  otLockLine.className = "plan-ot-lock";

  const ot1Btn = document.createElement("button");
  ot1Btn.type = "button";
  ot1Btn.className = "btn-secondary";
  ot1Btn.textContent = "Overtime 1 week";

  const ot2Btn = document.createElement("button");
  ot2Btn.type = "button";
  ot2Btn.className = "btn-secondary";
  ot2Btn.textContent = "Overtime 2 weeks";

  const otClearBtn = document.createElement("button");
  otClearBtn.type = "button";
  otClearBtn.className = "btn-secondary plan-ot-clear";
  otClearBtn.textContent = "Remove overtime";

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

  planControls.append(makeLine, otLockLine, ot1Btn, ot2Btn, otClearBtn);
  planActions.append(runBtn, runGateLine);

  const pace = document.createElement("div");
  pace.className = "schedule-pace";

  const paceMade = document.createElement("span");
  paceMade.className = "pace-made tabular";

  const shortfallLine = document.createElement("p");
  shortfallLine.className = "plan-shortfall";

  const forecastLine = document.createElement("p");
  forecastLine.id = "week-plan-forecast";
  forecastLine.className = "plan-forecast tabular";

  root.append(weeks, planControls, eventSummaryHost, planActions, shortfallLine, forecastLine, pace);

  let planState: SimState | null = null;
  let onPlan: ((s: SimState) => void) | null = null;
  let onRun: (() => void) | null = null;

  runBtn.addEventListener("click", () => {
    if (runBtn.disabled) {
      return;
    }
    onRun?.();
  });

  ot1Btn.addEventListener("click", () => {
    if (!planState) {
      return;
    }
    planState = setPendingOvertimeWeeks(planState, 1);
    syncPlanLabels();
    onPlan?.(planState);
  });

  ot2Btn.addEventListener("click", () => {
    if (!planState) {
      return;
    }
    planState = setPendingOvertimeWeeks(planState, 2);
    syncPlanLabels();
    onPlan?.(planState);
  });

  otClearBtn.addEventListener("click", () => {
    if (!planState) {
      return;
    }
    planState = setPendingOvertimeWeeks(planState, 0);
    syncPlanLabels();
    onPlan?.(planState);
  });

  function syncPlanLabels(): void {
    if (!planState) {
      return;
    }
    const target = formatMakeTarget(planState);
    const refill = Math.round(planState.weekPlan.materialRefillGrams / 1000);
    makeLine.textContent = `Make ${target}, order ${refill} kg resin`;
    const locked = planState.overtimeCommittedWeeksRemaining;
    const pending = planState.pendingOvertime.weeks;
    if (locked > 0) {
      const lockText = `Overtime locked ${locked} week${locked === 1 ? "" : "s"}, ${planState.overtimeCommittedMinutesPerWeek} min per week`;
      otLockLine.textContent =
        pending > 0
          ? `${lockText}. Extend ${pending} week${pending === 1 ? "" : "s"} planned`
          : lockText;
      otLockLine.hidden = false;
      ot1Btn.hidden = false;
      ot2Btn.hidden = false;
      otClearBtn.hidden = pending === 0;
      otClearBtn.textContent = "Remove planned extension";
    } else if (pending > 0) {
      otLockLine.textContent = `Overtime planned ${pending} week${pending === 1 ? "" : "s"}, ${planState.pendingOvertime.minutesPerWeek} min per week`;
      otLockLine.hidden = false;
      ot1Btn.hidden = false;
      ot2Btn.hidden = false;
      otClearBtn.hidden = false;
      otClearBtn.textContent = "Remove overtime";
    } else {
      otLockLine.hidden = true;
      ot1Btn.hidden = false;
      ot2Btn.hidden = false;
      otClearBtn.hidden = true;
      otClearBtn.textContent = "Remove overtime";
    }
    const warn = makeTargetShortfallWarning(planState, planState.weekPlan.makeTarget);
    if (warn) {
      shortfallLine.textContent = `This plan makes about ${warn.expectedKits} kits; the week needs ${warn.weekNeed}. You may finish about ${warn.shortfallKits} kits short. Next week can correct.`;
      shortfallLine.hidden = false;
    } else {
      shortfallLine.hidden = true;
    }
    forecastLine.textContent = formatWeekForecastLine(forecastWeek(planState));
    forecastLine.hidden = false;
  }

  function barHeight(kits: number): number {
    return Math.min(52, 10 + Math.round(kits / 22));
  }

  return {
    root,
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
    setPlanState(state) {
      planState = state;
      syncPlanLabels();
    },
    onPlanChange(handler) {
      onPlan = handler;
    },
    onRunWeek(handler) {
      onRun = handler;
    },
    update(view, phase) {
      planControls.hidden = phase !== "week-plan";
      planActions.hidden = phase !== "week-plan";
      forecastLine.hidden = phase !== "week-plan";
      shortfallLine.hidden = phase !== "week-plan" || shortfallLine.hidden;
      eventSummaryHost.hidden = phase !== "week-plan" && phase !== "playback";
      pace.hidden = phase !== "playback";
      weeks.replaceChildren();
      const schedule = view.monthSchedule;
      const progress = view.dueKits > 0 ? Math.min(1, view.weekMade / view.dueKits) : 0;
      const ahead = view.aheadKits >= 0;
      for (let i = 0; i < 4; i += 1) {
        const stack = document.createElement("div");
        stack.className = "week-stack";
        if (phase === "week-plan" && i === view.weekIndex) {
          stack.classList.add("tappable");
        }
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
        if (phase === "week-plan" && i === view.weekIndex) {
          const cueL = document.createElement("span");
          cueL.className = "week-tap-cue week-tap-left";
          cueL.setAttribute("aria-hidden", "true");
          cueL.textContent = "‹";
          const cueR = document.createElement("span");
          cueR.className = "week-tap-cue week-tap-right";
          cueR.setAttribute("aria-hidden", "true");
          cueR.textContent = "›";
          barWrap.append(cueL, cueR);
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
        if (phase === "week-plan" && i === view.weekIndex) {
          bar.addEventListener("click", (ev) => {
            if (!planState) {
              return;
            }
            const due = planState.weekDue;
            const current =
              planState.weekPlan.makeTarget === "capacity"
                ? Math.round(due * 1.4)
                : (planState.weekPlan.makeTarget as number);
            const rect = bar.getBoundingClientRect();
            const raise = ev.clientX >= rect.left + rect.width / 2;
            const next = raise
              ? current >= due * 1.4
                ? ("capacity" as const)
                : current + 25
              : Math.max(0, current - 25);
            try {
              planState = applyWeekPlan(planState, { makeTarget: next });
            } catch (err) {
              if (err instanceof WeekPlanLockedError) {
                return;
              }
              throw err;
            }
            syncPlanLabels();
            onPlan?.(planState);
          });
        }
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