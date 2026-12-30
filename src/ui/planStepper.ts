export interface PlanStepperMount {
  readonly root: HTMLElement;
  readonly minus: HTMLButtonElement;
  readonly plus: HTMLButtonElement;
  readonly value: HTMLElement;
  setValue(text: string): void;
  setDisabled(minus: boolean, plus: boolean): void;
}

/** Shared − value + row control for plan decision rows. */
export function mountPlanStepper(
  decrementAria: string,
  incrementAria: string,
): PlanStepperMount {
  const root = document.createElement("div");
  root.className = "plan-stepper";

  const minus = document.createElement("button");
  minus.type = "button";
  minus.className = "plan-stepper-btn";
  minus.textContent = "−";
  minus.setAttribute("aria-label", decrementAria);

  const value = document.createElement("span");
  value.className = "plan-stepper-value tabular";

  const plus = document.createElement("button");
  plus.type = "button";
  plus.className = "plan-stepper-btn";
  plus.textContent = "+";
  plus.setAttribute("aria-label", incrementAria);

  root.append(minus, value, plus);

  return {
    root,
    minus,
    plus,
    value,
    setValue(text) {
      value.textContent = text;
    },
    setDisabled(minusDisabled, plusDisabled) {
      minus.disabled = minusDisabled;
      plus.disabled = plusDisabled;
    },
  };
}