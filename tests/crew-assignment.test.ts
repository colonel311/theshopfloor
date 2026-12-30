import { describe, expect, it } from "vitest";
import {
  advanceDay,
  createSim,
  setPackagingResponse,
  simulateMonth,
} from "../src/sim";
import {
  commitPendingCrewAtRunWeek,
  crewAssignmentComplete,
  setPendingCrewAtMold,
  stagedAtMold,
} from "../src/sim/player";
import { canRunWeek, runWeekBlockedByCrew } from "../src/ui/weekPlanEventModel";

describe("crew assignment", () => {
  it("starts week 1 with all crew unassigned and no staged split", () => {
    const state = createSim(7, "schedule-true");
    expect(state.crew.assigned).toBe(false);
    expect(state.crew.availability).toBe(0);
    expect(state.pendingCrew.atMold).toBe(null);
    expect(crewAssignmentComplete(state)).toBe(false);
    expect(canRunWeek(state)).toBe(false);
    expect(runWeekBlockedByCrew(state).reason).toBe("Place your crew first");
  });

  it("blocks run week until crew is staged and produces nothing while unassigned", () => {
    let state = createSim(21, "schedule-true");
    expect(canRunWeek(state)).toBe(false);
    state = setPendingCrewAtMold(state, 3);
    expect(crewAssignmentComplete(state)).toBe(true);
    state = commitPendingCrewAtRunWeek(state);
    state = advanceDay(state);
    expect(state.crew.assigned).toBe(true);
    expect(state.weekMade).toBeGreaterThan(0);

    let idle = createSim(21, "schedule-true");
    idle = advanceDay(idle);
    expect(idle.weekMade).toBe(0);
  });

  it("carries committed split as pending draft on week 2", () => {
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    for (let i = 0; i < 5; i += 1) {
      state = advanceDay(state);
    }
    expect(state.clock.weekIndex).toBe(1);
    expect(state.clock.dayIndex).toBe(0);
    expect(stagedAtMold(state)).toBe(3);
    expect(state.crew.assigned).toBe(true);
  });

  it("does not stage crew when packaging response is picked", () => {
    let state = createSim(7, "schedule-true");
    for (let i = 0; i < 10; i += 1) {
      state = advanceDay(state);
    }
    state = setPackagingResponse(state, "dedicated-pack");
    expect(state.pendingCrew.atMold).toBe(null);
  });

  it("headless schedule-true month keeps golden ship and OP", () => {
    const month = simulateMonth(21, "schedule-true");
    expect(month.actuals.shippedKits).toBe(1800);
    expect(month.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
    expect(month.cashCents).toBe(2_376_000);
  });
});