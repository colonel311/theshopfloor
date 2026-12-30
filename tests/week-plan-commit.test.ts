import { describe, expect, it } from "vitest";
import { advanceDay, createSim } from "../src/sim";
import {
  commitPendingCrewAtRunWeek,
  commitPendingOvertimeAtRunWeek,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
} from "../src/sim/player";

describe("run week commits (UI vs advanceDay)", () => {
  it("commits overtime on run week then crew once on first advanceDay", () => {
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = setPendingOvertimeWeeks(state, 1, 90);
    const moldBefore = state.crew.atMold;

    state = commitPendingOvertimeAtRunWeek(state);
    expect(state.pendingOvertime.weeks).toBe(0);
    expect(state.overtimeCommittedWeeksRemaining).toBe(1);
    expect(state.pendingCrew.atMold).toBe(3);
    expect(state.crew.atMold).toBe(moldBefore);

    state = advanceDay(state);
    expect(state.crew.atMold).toBe(3);
    expect(state.pendingCrew.atMold).toBe(null);
    expect(state.overtimeCommittedWeeksRemaining).toBe(1);

    const otMinutesWeek1 = state.overtimeCommittedMinutesPerWeek;
    state = advanceDay(state);
    expect(state.overtimeCommittedMinutesPerWeek).toBe(otMinutesWeek1);
    expect(state.overtimeCommittedWeeksRemaining).toBe(1);
  });

  it("does not double-apply crew when advanceDay runs after headless pre-commit", () => {
    let state = createSim(21, "schedule-true");
    state = setPendingCrewAtMold(state, 2);
    state = commitPendingCrewAtRunWeek(state);
    expect(state.crew.atMold).toBe(2);
    state = advanceDay(state);
    expect(state.crew.atMold).toBe(2);
  });
});