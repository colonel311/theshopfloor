import { MOTION_MS, readLeadingInt, tweenNumber, type TweenHandle } from "./motion";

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
  tweenText(next: string): void;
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

  let settledNumber: number | null = null;
  let displayedText = "";
  let numberTween: TweenHandle | null = null;

  function slide(direction: "up" | "down" | undefined): void {
    value.classList.remove("roll-up", "roll-down");
    if (!direction) {
      return;
    }
    void value.offsetWidth;
    value.classList.add(direction === "up" ? "roll-up" : "roll-down");
  }

  function tweenFrom(next: number): number {
    const parsed = readLeadingInt(value.textContent ?? "");
    if (parsed !== null) {
      return parsed;
    }
    return settledNumber ?? next;
  }

  return {
    root,
    minus,
    plus,
    value,
    setValue(text) {
      numberTween?.cancel();
      numberTween = null;
      displayedText = text;
      settledNumber = readLeadingInt(text);
      value.textContent = text;
      value.classList.remove("roll-up", "roll-down", "text-swap");
    },
    tweenNumber(next, format, direction) {
      slide(direction);
      const from = tweenFrom(next);
      numberTween?.cancel();
      if (from === next) {
        settledNumber = next;
        displayedText = format(next);
        value.textContent = format(next);
        return;
      }
      numberTween = tweenNumber(from, next, MOTION_MS.ui, (n) => {
        value.textContent = format(Math.round(n));
      }, () => {
        settledNumber = next;
        displayedText = format(next);
        value.textContent = format(next);
        numberTween = null;
      });
    },
    tweenText(next) {
      if (next === displayedText) {
        return;
      }
      const prev = displayedText;
      displayedText = next;
      value.classList.add("text-swap");
      value.textContent = next;
      if (prev) {
        requestAnimationFrame(() => value.classList.remove("text-swap"));
      } else {
        value.classList.remove("text-swap");
      }
    },
    setDisabled(minusDisabled, plusDisabled) {
      minus.disabled = minusDisabled;
      plus.disabled = plusDisabled;
    },
  };
}