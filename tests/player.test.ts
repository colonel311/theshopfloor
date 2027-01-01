import { describe, expect, it } from "vitest";
import { advanceDay, createSim, simulateMonth } from "../src/sim";
import {
  applyWeekPlan,
  commitOvertimeWeeks,
  crewAvailability,
  defaultCrew,
  paceSnapshot,
  setMachinePace,
  shiftCrewToMold,
} from "../src/sim/player";

describe("player actions", () => {
  it("pace snapshot is behind on day one with no production", () => {
    const state = createSim(3, "schedule-true");
    const snap = paceSnapshot(state);
    expect(snap.actualMade).toBe(0);
    expect(snap.aheadKits).toBeLessThanOrEqual(0);
  });

  it("moving crew off mold lowers availability", () => {
    const state = { ...createSim(3, "schedule-true"), crew: defaultCrew(4) };
    const drained = shiftCrewToMold(state, -1);
    expect(drained.crew.atMold).toBeLessThan(state.crew.atMold);
    expect(drained.crew.availability).toBeLessThan(state.crew.availability);
  });

  it("daily pace does not mark weekly plan overrides", () => {
    const state = createSim(3, "schedule-true");
    const faster = setMachinePace(state, 1.2);
    expect(faster.playerOverridesMakeTarget).toBe(false);
    expect(faster.playerOverridesOvertime).toBe(false);
  });

  it("apply week plan marks make target override", () => {
    let state = createSim(3, "schedule-true");
    state = applyWeekPlan(state, { makeTarget: 200 });
    expect(state.playerOverridesMakeTarget).toBe(true);
    expect(state.playerOverridesOvertime).toBe(false);
  });

  it("commit overtime marks weekly overtime override", () => {
    let state = createSim(3, "schedule-true");
    state = commitOvertimeWeeks(state, 1);
    expect(state.playerOverridesOvertime).toBe(true);
    expect(state.overtimeCommittedWeeksRemaining).toBe(1);
  });

  it("week result records that week's scrap", () => {
    let state = createSim(9, "scrap-overtime");
    state = applyWeekPlan(state, { scrapBias: 0.2, makeTarget: "capacity" });
    for (let i = 0; i < 5; i += 1) {
      state = advanceDay(state);
    }
    const wr = state.weekResults[state.weekResults.length - 1];
    expect(wr).toBeDefined();
    expect(wr.scrapKits).toBeGreaterThan(0);
    expect(wr.dueKits).toBe(wr.scheduleKits + wr.backlogIn);
  });

  it("four weeks complete in headless month sim", () => {
    const state = simulateMonth(21, "schedule-true");
    expect(state.weekResults.length).toBe(4);
    expect(state.monthClose).not.toBeNull();
    expect(state.finished).toBe(false);
  });
});

describe("crew availability", () => {
  it("balances mold and pack staffing", () => {
    const crew = defaultCrew(4);
    expect(crewAvailability(crew.atMold, crew.atPack, 4)).toBeGreaterThan(0.8);
    expect(crewAvailability(1, 3, 4)).toBeLessThan(1);
  });
});