import { describe, expect, it } from "vitest";
import { advanceDay, createSim } from "../src/sim";
import { applyWeekPlan, paceSnapshot, setMachinePace } from "../src/sim/player";

describe("player actions", () => {
  it("pace snapshot is behind on day one with no production", () => {
    const state = createSim(3, "schedule-true");
    const snap = paceSnapshot(state);
    expect(snap.actualMade).toBe(0);
    expect(snap.aheadKits).toBeLessThanOrEqual(0);
  });

  it("faster pace changes week plan without advancing sim", () => {
    const state = createSim(3, "schedule-true");
    const faster = setMachinePace(state, 1.2);
    expect(faster.weekPlan.pace).toBe(1.2);
    expect(faster.clock.dayNumber).toBe(state.clock.dayNumber);
  });

  it("apply week plan marks player override", () => {
    let state = createSim(3, "schedule-true");
    state = applyWeekPlan(state, { makeTarget: 200, overtimeMinutes: 60 });
    expect(state.playerOverridesWeek).toBe(true);
    expect(state.weekPlan.makeTarget).toBe(200);
  });

  it("advancing days updates week made", () => {
    let state = createSim(3, "schedule-true");
    state = applyWeekPlan(state, { makeTarget: "capacity", pace: 1.2 });
    state = advanceDay(state);
    expect(state.weekMade).toBeGreaterThan(0);
  });
});