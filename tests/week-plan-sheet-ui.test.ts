/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from "vitest";
import { advanceDay, createSim, setPackagingResponse } from "../src/sim";
import { processWeekStartEvents } from "../src/sim/events";
import { setPendingCrewAtMold, stagedAtMold } from "../src/sim/player";
import { mountWeekPlanSheet } from "../src/ui/weekPlanSheet";
import {
  canRunWeek,
  runWeekGateReason,
} from "../src/ui/weekPlanEventModel";

describe("week plan sheet UI", () => {
  it("blocks run week when crew is unassigned", () => {
    const state = createSim(21, "schedule-true");
    expect(canRunWeek(state)).toBe(false);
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

  it("crew balancer clamps mold count between 1 and headcount - 1", () => {
    document.body.innerHTML = "";
    const sheet = mountWeekPlanSheet();
    document.body.append(sheet.root);
    let state = createSim(21, "schedule-true");
    state = setPendingCrewAtMold(state, 1);
    sheet.sync(state, "week-plan");

    const toMold = sheet.root.querySelector<HTMLButtonElement>(
      'button[aria-label="Move one person to mold"]',
    );
    const toPack = sheet.root.querySelector<HTMLButtonElement>(
      'button[aria-label="Move one person to pack"]',
    );
    expect(toMold?.disabled).toBe(false);
    expect(toPack?.disabled).toBe(true);

    state = setPendingCrewAtMold(state, state.crew.headcount - 1);
    sheet.sync(state, "week-plan");
    expect(toMold?.disabled).toBe(true);
    expect(toPack?.disabled).toBe(false);
  });

  it("enables crew balancer arrows while crew is unassigned", () => {
    document.body.innerHTML = "";
    const sheet = mountWeekPlanSheet();
    document.body.append(sheet.root);
    const state = createSim(21, "schedule-true");
    sheet.sync(state, "week-plan");
    expect(
      sheet.root.querySelector<HTMLButtonElement>(
        'button[aria-label="Move one person to mold"]',
      )?.disabled,
    ).toBe(false);
    expect(
      sheet.root.querySelector<HTMLButtonElement>(
        'button[aria-label="Move one person to pack"]',
      )?.disabled,
    ).toBe(false);
  });

  it("shows resin short readout when plan need exceeds on hand", () => {
    document.body.innerHTML = "";
    const sheet = mountWeekPlanSheet();
    document.body.append(sheet.root);
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = {
      ...state,
      inventory: { ...state.inventory, resinGrams: 5_000 },
      weekPlan: { ...state.weekPlan, makeTarget: 400 },
    };
    sheet.sync(state, "week-plan");
    expect(sheet.root.textContent).toContain("Short");
  });

  it("first crew arrow tap assigns mold split", () => {
    document.body.innerHTML = "";
    const sheet = mountWeekPlanSheet();
    document.body.append(sheet.root);
    let state = createSim(21, "schedule-true");
    sheet.onChange((next) => {
      state = next;
    });
    sheet.sync(state, "week-plan");
    sheet.root
      .querySelector<HTMLButtonElement>('button[aria-label="Move one person to mold"]')!
      .click();
    expect(stagedAtMold(state)).not.toBe(null);
    expect(canRunWeek(state)).toBe(true);
  });

  it("shows committed read-only state mid-week", () => {
    document.body.innerHTML = "";
    const sheet = mountWeekPlanSheet();
    document.body.append(sheet.root);
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = advanceDay(state);
    sheet.sync(state, "week-plan");

    expect(
      sheet.root.querySelector(".plan-sheet-committed:not([hidden])")?.textContent,
    ).toBe("Committed");
    const lockedValues = sheet.root.querySelectorAll(
      ".plan-decision-locked-value:not([hidden])",
    );
    expect(lockedValues.length).toBe(4);
    const interactive = sheet.root.querySelector<HTMLButtonElement>(
      ".plan-stepper-btn:not([disabled])",
    );
    expect(interactive).toBeNull();
  });

  it("hides the plan sheet during floor playback only", () => {
    document.body.innerHTML = "";
    const sheet = mountWeekPlanSheet();
    document.body.append(sheet.root);
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = advanceDay(state);
    sheet.sync(state, "playback", { atMold: 3, atPack: 1 }, "day");

    expect(sheet.root.hidden).toBe(true);
  });

  it("shows committed read-only plan during week-board playback", () => {
    document.body.innerHTML = "";
    const sheet = mountWeekPlanSheet();
    document.body.append(sheet.root);
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = advanceDay(state);
    sheet.sync(state, "playback", { atMold: 3, atPack: 1 }, "week");

    expect(sheet.root.hidden).toBe(false);
    expect(
      sheet.root.querySelector(".plan-sheet-committed:not([hidden])")?.textContent,
    ).toBe("Committed");
    const lockedValues = sheet.root.querySelectorAll(
      ".plan-decision-locked-value:not([hidden])",
    );
    expect(lockedValues.length).toBe(4);
    expect(
      sheet.root.querySelector<HTMLButtonElement>(".plan-stepper-btn:not([disabled])"),
    ).toBeNull();
  });

  it("carries committed split forward as editable draft on the next week", () => {
    document.body.innerHTML = "";
    const sheet = mountWeekPlanSheet();
    document.body.append(sheet.root);
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    for (let i = 0; i < 5; i += 1) {
      state = advanceDay(state);
    }
    expect(stagedAtMold(state)).toBe(3);
    sheet.sync(state, "week-plan");
    expect(sheet.root.textContent).toContain("Mold 3");
    expect(
      sheet.root.querySelector(".plan-decision-interactive:not([hidden])"),
    ).not.toBeNull();
  });

  it("puts packaging crew hint on crew label tooltip when split differs", () => {
    document.body.innerHTML = "";
    const sheet = mountWeekPlanSheet();
    document.body.append(sheet.root);
    let state = createSim(7, "schedule-true");
    while (state.clock.weekIndex < 2) {
      for (let d = 0; d < 5; d += 1) {
        state = advanceDay(state);
      }
    }
    state = processWeekStartEvents(state);
    state = setPackagingResponse(state, "dedicated-pack");
    state = setPendingCrewAtMold(state, 2);
    sheet.sync(state, "week-plan");
    const labels = [...sheet.root.querySelectorAll(".plan-decision-label")];
    const crewLabel = labels.find((el) => el.textContent === "Crew");
    expect(crewLabel?.getAttribute("title")).toContain("Suggested: 3 at mold");
  });
});