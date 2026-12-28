import type { SimState } from "../sim/types";
import type { FloorView } from "../sim/views";
import { commitOvertimeWeeks } from "../sim/player";

export interface ScheduleStrip {
  readonly root: HTMLElement;
  update(view: FloorView, phase: "week-plan" | "playback" | "week-review" | "month-complete"): void;
  setPlanState(state: SimState): void;
  onPlanChange(handler: (next: SimState) => void): void;
  onRunWeek(handler: () => void): void;
}

export function mountScheduleStrip(): ScheduleStrip {
  const root = document.createElement("div");
  root.className = "schedule";

  const weeks = document.createElement("div");
  weeks.className = "schedule-weeks";

  const planRow = document.createElement("div");
  planRow.className = "plan-row";

  const makeLine = document.createElement("span");
  makeLine.className = "plan-make";

  const otLockLine = document.createElement("span");
  otLockLine.className = "plan-ot-lock";

  const ot1Btn = document.createElement("button");
  ot1Btn.type = "button";
  ot1Btn.className = "plan-ot";
  ot1Btn.textContent = "OT 1 week";

  const ot2Btn = document.createElement("button");
  ot2Btn.type = "button";
  ot2Btn.className = "plan-ot";
  ot2Btn.textContent = "OT 2 weeks";

  const runBtn = document.createElement("button");
  runBtn.type = "button";
  runBtn.className = "primary";
  runBtn.textContent = "Run week";

  planRow.append(makeLine, otLockLine, ot1Btn, ot2Btn, runBtn);

  const pace = document.createElement("div");
  pace.className = "schedule-pace";

  const paceMade = document.createElement("span");
  paceMade.className = "pace-made";

  root.append(weeks, planRow, pace);

  let planState: SimState | null = null;
  let onPlan: ((s: SimState) => void) | null = null;
  let onRun: (() => void) | null = null;

  runBtn.addEventListener("click", () => onRun?.());

  ot1Btn.addEventListener("click", () => {
    if (!planState) {
      return;
    }
    planState = commitOvertimeWeeks(planState, 1);
    syncPlanLabels();
    onPlan?.(planState);
  });

  ot2Btn.addEventListener("click", () => {
    if (!planState) {
      return;
    }
    planState = commitOvertimeWeeks(planState, 2);
    syncPlanLabels();
    onPlan?.(planState);
  });

  function syncPlanLabels(): void {
    if (!planState) {
      return;
    }
    const target =
      planState.weekPlan.makeTarget === "capacity"
        ? "capacity"
        : String(planState.weekPlan.makeTarget);
    const refill = Math.round(planState.weekPlan.materialRefillGrams / 1000);
    makeLine.textContent = `Make ${target}, +${refill} kg resin`;
    const locked = planState.overtimeCommittedWeeksRemaining;
    if (locked > 0) {
      otLockLine.textContent = `OT locked ${locked} wk, ${planState.overtimeCommittedMinutesPerWeek}m per week`;
      otLockLine.hidden = false;
    } else {
      otLockLine.hidden = true;
    }
  }

  function barHeight(kits: number): number {
    return Math.min(52, 10 + Math.round(kits / 22));
  }

  return {
    root,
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
      planRow.hidden = phase !== "week-plan";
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
          bank.style.height = `${Math.min(h - 2, barHeight(view.bankedKits))}px`;
          bar.append(bank);
        }
        if (i === view.weekIndex && phase === "playback") {
          const marker = document.createElement("div");
          marker.className = ahead ? "pace-marker ahead" : "pace-marker behind";
          marker.style.bottom = `${Math.round(progress * h)}px`;
          bar.append(marker);
        }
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
            planState = {
              ...planState,
              weekPlan: { ...planState.weekPlan, makeTarget: next },
              playerOverridesMakeTarget: true,
            };
            syncPlanLabels();
            onPlan?.(planState);
          });
        }
        const label = document.createElement("span");
        label.className = "week-label";
        label.textContent = String(kits);
        stack.append(bar, label);
        weeks.append(stack);
      }

      if (phase === "playback") {
        const sign = view.aheadKits >= 0 ? "+" : "";
        paceMade.textContent = `${view.dayLabel} ${view.weekMade} of ${view.dueKits} ${sign}${view.aheadKits}`;
        paceMade.className = ahead ? "pace-made ahead" : "pace-made behind";
        pace.replaceChildren(paceMade);
      }
    },
  };
}