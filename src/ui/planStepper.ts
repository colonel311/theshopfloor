import { MOTION_MS, tweenNumber, type TweenHandle } from "./motion";

export interface PlanStepperMount {
  readonly root: HTMLElement;
  readonly minus: HTMLButtonElement;
  readonly plus: HTMLButtonElement;
  readonly value: HTMLElement;
  setValue(text: string): void;
  tweenNumber(
    next: number,
    format: (n: number) => string,
    direction?: "up" | "down",
  ): void;
  setDisabled(minus: boolean, plus: boolean): void;
}

function wirePress(btn: HTMLButtonElement): void {
  const press = () => btn.classList.add("is-pressed");
  const release = () => btn.classList.remove("is-pressed");
  btn.addEventListener("pointerdown", press);
  btn.addEventListener("pointerup", release);
  btn.addEventListener("pointerleave", release);
  btn.addEventListener("pointercancel", release);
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

  const valueWrap = document.createElement("span");
  valueWrap.className = "plan-stepper-value-wrap";

  const value = document.createElement("span");
  value.className = "plan-stepper-value tabular";

  valueWrap.append(value);

  const plus = document.createElement("button");
  plus.type = "button";
  plus.className = "plan-stepper-btn";
  plus.textContent = "+";
  plus.setAttribute("aria-label", incrementAria);

  root.append(minus, valueWrap, plus);

  wirePress(minus);
  wirePress(plus);

  let displayedNumber: number | null = null;
  let tween: TweenHandle | null = null;

  function slide(direction: "up" | "down" | undefined): void {
    value.classList.remove("roll-up", "roll-down");
    if (!direction) {
      return;
    }
    void value.offsetWidth;
    value.classList.add(direction === "up" ? "roll-up" : "roll-down");
  }

  return {
    root,
    minus,
    plus,
    value,
    setValue(text) {
      tween?.cancel();
      tween = null;
      displayedNumber = null;
      value.textContent = text;
      value.classList.remove("roll-up", "roll-down");
    },
    tweenNumber(next, format, direction) {
      slide(direction);
      const from = displayedNumber ?? next;
      displayedNumber = next;
      tween?.cancel();
      if (from === next) {
        value.textContent = format(next);
        return;
      }
      tween = tweenNumber(from, next, MOTION_MS.ui, (n) => {
        value.textContent = format(Math.round(n));
      }, () => {
        value.textContent = format(next);
      });
    },
    setDisabled(minusDisabled, plusDisabled) {
      minus.disabled = minusDisabled;
      plus.disabled = plusDisabled;
    },
  };
}