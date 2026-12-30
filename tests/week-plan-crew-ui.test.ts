/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from "vitest";
import { advanceDay, createSim, setPackagingResponse } from "../src/sim";
import { processWeekStartEvents } from "../src/sim/events";
import { setPendingCrewAtMold, stagedAtMold } from "../src/sim/player";
import { mountWeekPlanCrew } from "../src/ui/weekPlanCrew";
import {
  canRunWeek,
  runWeekGateReason,
} from "../src/ui/weekPlanEventModel";

function runWeekButtonDisabled(state: ReturnType<typeof createSim>): boolean {
  return !canRunWeek(state);
}

describe("week plan crew UI", () => {
  it("blocks run week when crew is unassigned", () => {
    const state = createSim(21, "schedule-true");
    expect(runWeekButtonDisabled(state)).toBe(true);
    expect(runWeekGateReason(state)).toBe("Place your crew first");
  });

  it("combines crew and event reasons for run week gate", () => {
    let state = createSim(7, "schedule-true");
    while (state.clock.weekIndex < 2) {
      for (let d = 0; d < 5; d += 1) {
        state = advanceDay(state);
      }
    }
    state = processWeekStartEvents(state);
    expect(runWeekGateReason(state)).toBe("Place your crew and answer the event");
  });

  it("stepper clamps mold count between 1 and headcount - 1", () => {
    document.body.innerHTML = "";
    const crew = mountWeekPlanCrew();
    document.body.append(crew.root);
    let state = createSim(21, "schedule-true");
    state = setPendingCrewAtMold(state, 1);
    crew.sync(state, "week-plan");

    const more = crew.root.querySelector<HTMLButtonElement>(
      'button[aria-label="Move one person to mold"]',
    );
    const less = crew.root.querySelector<HTMLButtonElement>(
      'button[aria-label="Move one person to pack"]',
    );
    expect(more?.disabled).toBe(false);
    expect(less?.disabled).toBe(true);

    state = setPendingCrewAtMold(state, state.crew.headcount - 1);
    crew.sync(state, "week-plan");
    expect(more?.disabled).toBe(true);
    expect(less?.disabled).toBe(false);
  });

  it("pip tap sets the mold split", () => {
    document.body.innerHTML = "";
    const crew = mountWeekPlanCrew();
    document.body.append(crew.root);
    let state = createSim(21, "schedule-true");
    crew.onChange((next) => {
      state = next;
    });
    crew.sync(state, "week-plan");

    const pip = crew.root.querySelector<HTMLButtonElement>(
      'button[aria-label="Set 3 people at mold"]',
    );
    expect(pip).toBeTruthy();
    pip!.click();

    expect(stagedAtMold(state)).toBe(3);
    expect(canRunWeek(state)).toBe(true);
  });

  it("shows committed read-only state mid-week", () => {
    document.body.innerHTML = "";
    const crew = mountWeekPlanCrew();
    document.body.append(crew.root);
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = advanceDay(state);
    crew.sync(state, "playback");

    expect((crew.root.querySelector(".week-plan-crew-stepper") as HTMLElement)?.hidden).toBe(
      true,
    );
    expect(crew.root.querySelector(".week-plan-crew-committed")?.textContent).toBe(
      "Committed",
    );
    const interactivePip = crew.root.querySelector<HTMLButtonElement>(".crew-pip:not([disabled])");
    expect(interactivePip).toBeNull();
  });

  it("carries committed split forward as editable draft on the next week", () => {
    document.body.innerHTML = "";
    const crew = mountWeekPlanCrew();
    document.body.append(crew.root);
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    for (let i = 0; i < 5; i += 1) {
      state = advanceDay(state);
    }
    expect(state.clock.weekIndex).toBe(1);
    expect(stagedAtMold(state)).toBe(3);
    crew.sync(state, "week-plan");
    const moldCount = crew.root.querySelector(".week-plan-crew-count");
    expect(moldCount?.textContent).toBe("3");
    expect((crew.root.querySelector(".week-plan-crew-stepper") as HTMLElement)?.hidden).toBe(
      false,
    );
  });

  it("shows packaging crew hint after response without matching split", () => {
    document.body.innerHTML = "";
    const crew = mountWeekPlanCrew();
    document.body.append(crew.root);
    let state = createSim(7, "schedule-true");
    while (state.clock.weekIndex < 2) {
      for (let d = 0; d < 5; d += 1) {
        state = advanceDay(state);
      }
    }
    state = processWeekStartEvents(state);
    state = setPackagingResponse(state, "dedicated-pack");
    state = setPendingCrewAtMold(state, 2);
    crew.sync(state, "week-plan");
    const hint = crew.root.querySelector(".week-plan-crew-hint");
    expect((hint as HTMLElement)?.hidden).toBe(false);
    expect(hint?.textContent).toContain("Suggested: 3 at mold");
  });
});