import type { SimState } from "../sim/types";
import { applyWeekPlan, defaultWeekPlan } from "../sim/player";

export interface WeekPlanPanel {
  readonly root: HTMLElement;
  show(state: SimState): void;
  hide(): void;
  onSubmit(handler: (state: SimState) => void): void;
}

export function mountWeekPlanPanel(): WeekPlanPanel {
  const root = document.createElement("section");
  root.className = "panel week-plan-panel";
  root.hidden = true;

  const makeLabel = document.createElement("label");
  makeLabel.textContent = "Make this week";
  const makeInput = document.createElement("input");
  makeInput.type = "number";
  makeInput.min = "0";
  makeInput.step = "10";
  makeLabel.append(makeInput);

  const capacity = document.createElement("button");
  capacity.type = "button";
  capacity.textContent = "Run at capacity";

  const refillLabel = document.createElement("label");
  refillLabel.textContent = "Extra resin kg";
  const refillInput = document.createElement("input");
  refillInput.type = "number";
  refillInput.min = "0";
  refillInput.step = "50";
  refillLabel.append(refillInput);

  const otLabel = document.createElement("label");
  otLabel.textContent = "Overtime minutes";
  const otInput = document.createElement("input");
  otInput.type = "number";
  otInput.min = "0";
  otInput.max = "240";
  otInput.step = "30";
  otLabel.append(otInput);

  const runBtn = document.createElement("button");
  runBtn.type = "button";
  runBtn.className = "primary";
  runBtn.textContent = "Run week";

  root.append(makeLabel, capacity, refillLabel, otLabel, runBtn);

  let current: SimState | null = null;
  let submit: ((state: SimState) => void) | null = null;

  function show(state: SimState): void {
    current = state;
    root.hidden = false;
    const plan = state.playerOverridesWeek ? state.weekPlan : defaultWeekPlan(state);
    const makeVal = plan.makeTarget === "capacity" ? state.weekDue : plan.makeTarget;
    makeInput.value = String(makeVal);
    refillInput.value = String(Math.round(plan.materialRefillGrams / 1000));
    otInput.value = String(plan.overtimeMinutes);
  }

  function hide(): void {
    root.hidden = true;
  }

  capacity.addEventListener("click", () => {
    if (!current) {
      return;
    }
    makeInput.value = String(current.weekDue * 2);
  });

  runBtn.addEventListener("click", () => {
    if (!current || !submit) {
      return;
    }
    const make = Number(makeInput.value);
    const refillKg = Number(refillInput.value);
    const ot = Number(otInput.value);
    const due = current.weekDue;
    const target = make >= due * 1.5 ? ("capacity" as const) : Math.max(0, Math.round(make));
    let next = applyWeekPlan(current, {
      makeTarget: target,
      materialRefillGrams: Math.max(0, Math.round(refillKg * 1000)),
      overtimeMinutes: ot,
    });
    submit(next);
  });

  return {
    root,
    show,
    hide,
    onSubmit(handler) {
      submit = handler;
    },
  };
}