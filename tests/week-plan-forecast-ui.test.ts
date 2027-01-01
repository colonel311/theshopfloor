/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from "vitest";
import { advanceDay, createSim, setPendingCrewAtMold } from "../src/sim";
import { forecastWeek } from "../src/sim/weekForecast";
import { bottleneckPlainText, mountWeekPlanOutcome } from "../src/ui/weekPlanForecast";
import { mountWeekPlanSheet } from "../src/ui/weekPlanSheet";

describe("week plan outcome UI", () => {
  it("maps bottlenecks to plain English labels", () => {
    expect(bottleneckPlainText("mold")).toBe("Limited by Mold");
    expect(bottleneckPlainText("pack")).toBe("Limited by Pack");
    expect(bottleneckPlainText("resin")).toBe("Limited by Resin");
    expect(bottleneckPlainText("cash")).toBe("Limited by cash");
    expect(bottleneckPlainText("none")).toBeNull();
    expect(bottleneckPlainText("crew-unassigned")).toBeNull();
  });

  it("shows crew-unassigned forecast prompt with reserved body hidden", () => {
    document.body.innerHTML = "";
    const outcome = mountWeekPlanOutcome();
    document.body.append(outcome.root);
    const state = createSim(21, "schedule-true");
    outcome.sync(forecastWeek(state), true);
    expect(outcome.root.querySelector(".plan-outcome-unassigned:not([hidden])")?.textContent).toMatch(
      /Place your crew/i,
    );
    expect((outcome.root.querySelector(".plan-outcome-body") as HTMLElement).hidden).toBe(
      true,
    );
  });

  it("shows ships line and short status when forecast is short", () => {
    document.body.innerHTML = "";
    const outcome = mountWeekPlanOutcome();
    document.body.append(outcome.root);
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = {
      ...state,
      inventory: { ...state.inventory, resinGrams: 2_000 },
      weekPlan: { ...state.weekPlan, makeTarget: 400 },
    };
    const forecast = forecastWeek(state);
    expect(forecast.projectedShortfall).toBeGreaterThan(0);
    outcome.sync(forecast, true);
    expect(outcome.root.textContent).toMatch(/Ships/);
    expect(outcome.root.querySelector(".plan-outcome-status.is-short")?.textContent).toMatch(/short/);
  });

  it("hides outcome when plan sheet is locked in playback", () => {
    document.body.innerHTML = "";
    const sheet = mountWeekPlanSheet();
    document.body.append(sheet.root);
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = advanceDay(state);
    sheet.sync(state, "playback");
    expect(
      sheet.root.querySelector("#week-plan-forecast")?.classList.contains("is-visible"),
    ).toBe(false);
  });
});