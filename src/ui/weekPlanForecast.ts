import type { WeekForecast, WeekForecastBottleneck } from "../sim/weekForecast";
import { MOTION_MS, readLeadingInt, tweenNumber, type TweenHandle } from "./motion";

export function bottleneckPlainText(bottleneck: WeekForecastBottleneck): string | null {
  switch (bottleneck) {
    case "mold":
      return "Limited by Mold";
    case "pack":
      return "Limited by Pack";
    case "resin":
      return "Limited by Resin";
    case "cash":
      return "Limited by cash";
    case "none":
    case "crew-unassigned":
      return null;
  }
}

export interface WeekPlanOutcomeMount {
  readonly root: HTMLElement;
  sync(forecast: WeekForecast, visible: boolean): void;
}

/** Outcome row: `#week-plan-forecast` — ships forecast vs week due before Run week. */
export function mountWeekPlanOutcome(): WeekPlanOutcomeMount {
  const root = document.createElement("div");
  root.id = "week-plan-forecast";
  root.className = "plan-outcome-row";

  const body = document.createElement("div");
  body.className = "plan-outcome-body";

  const mainLine = document.createElement("div");
  mainLine.className = "plan-outcome-main";

  const shipsPrefix = document.createElement("span");
  shipsPrefix.className = "plan-outcome-ships-label";
  shipsPrefix.textContent = "Ships ";

  const shipsNum = document.createElement("span");
  shipsNum.className = "plan-outcome-ships-num tabular";

  const shipsSuffix = document.createElement("span");
  shipsSuffix.className = "plan-outcome-ships-label";
  shipsSuffix.textContent = " kits";

  const status = document.createElement("span");
  status.className = "plan-outcome-status tabular";

  mainLine.append(shipsPrefix, shipsNum, shipsSuffix, status);

  const secondaryLine = document.createElement("div");
  secondaryLine.className = "plan-outcome-secondary";

  const bottleneckEl = document.createElement("span");
  bottleneckEl.className = "plan-outcome-bottleneck";

  const noteEl = document.createElement("span");
  noteEl.className = "plan-outcome-note";

  secondaryLine.append(bottleneckEl, noteEl);

  const unassigned = document.createElement("p");
  unassigned.className = "plan-outcome-unassigned";
  unassigned.textContent = "Place your crew to see the forecast";

  body.append(mainLine, secondaryLine);
  root.append(body, unassigned);

  let shipTween: TweenHandle | null = null;
  let lastShipped: number | null = null;
  let lastShort: boolean | null = null;
  let lastShortfall = 0;
  let lastBottleneckText = "";

  return {
    root,
    sync(forecast, visible) {
      root.classList.toggle("is-visible", visible);
      if (!visible) {
        return;
      }

      if (forecast.bottleneck === "crew-unassigned") {
        body.hidden = true;
        unassigned.hidden = false;
        root.removeAttribute("title");
        return;
      }

      body.hidden = false;
      unassigned.hidden = true;

      const shipped = forecast.projectedShipped;
      if (lastShipped === null) {
        const parsed = readLeadingInt(shipsNum.textContent ?? "");
        lastShipped = parsed ?? shipped;
        if (parsed === null) {
          shipsNum.textContent = String(shipped);
          lastShipped = shipped;
        }
      }
      if (shipped !== lastShipped) {
        const from = lastShipped ?? shipped;
        if (shipTween) {
          shipTween.retarget(shipped, MOTION_MS.forecast);
        } else if (from !== shipped) {
          shipTween = tweenNumber(from, shipped, MOTION_MS.forecast, (n) => {
            shipsNum.textContent = String(Math.round(n));
          }, () => {
            shipsNum.textContent = String(shipped);
            shipTween = null;
          });
        } else {
          shipsNum.textContent = String(shipped);
        }
        lastShipped = shipped;
      }

      const isShort = forecast.projectedShortfall > 0;
      if (
        lastShort !== isShort ||
        (isShort && lastShortfall !== forecast.projectedShortfall)
      ) {
        status.classList.add("is-changing");
        status.classList.toggle("is-on-time", !isShort);
        status.classList.toggle("is-short", isShort);
        status.textContent = isShort
          ? `${forecast.projectedShortfall} short`
          : "On time";
        lastShort = isShort;
        lastShortfall = forecast.projectedShortfall;
        requestAnimationFrame(() => status.classList.remove("is-changing"));
      }

      const bottleneckText = bottleneckPlainText(forecast.bottleneck) ?? "";
      if (bottleneckText !== lastBottleneckText) {
        bottleneckEl.classList.add("is-changing");
        bottleneckEl.textContent = bottleneckText;
        bottleneckEl.hidden = bottleneckText.length === 0;
        lastBottleneckText = bottleneckText;
        requestAnimationFrame(() => bottleneckEl.classList.remove("is-changing"));
      }

      const firstNote = forecast.notes[0];
      const restNotes = forecast.notes.slice(1);
      noteEl.textContent = firstNote ?? "";
      noteEl.hidden = !firstNote;
      if (restNotes.length > 0) {
        root.title = restNotes.join(" ");
      } else {
        root.removeAttribute("title");
      }
    },
  };
}