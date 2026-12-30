import { describe, expect, it } from "vitest";
import { advanceDay, createSim, setPackagingResponse } from "../src/sim";
import { setPendingCrewAtMold } from "../src/sim/player";
import { isWeekPlanLocked } from "../src/sim/weekPlan";
import { processWeekStartEvents } from "../src/sim/events";
import {
  answeredWeekEvents,
  canRunWeek,
  EVENT_SUMMARY_COMMITTED_LABEL,
  eventResponsesLockedForUi,
  pendingWeekEvents,
  runWeekBlockedByEvents,
} from "../src/ui/weekPlanEventModel";

describe("week plan event modal model", () => {
  it("lists pending events in curated order", () => {
    let state = createSim(21, "schedule-true");
    while (state.clock.weekIndex < 3) {
      for (let d = 0; d < 5; d += 1) {
        state = advanceDay(state);
      }
    }
    state = processWeekStartEvents(state);
    expect(state.secondKit.arrived).toBe(true);
    expect(state.qualityReturns.arrived).toBe(true);
    state = setPackagingResponse(state, "dedicated-pack");
    expect(pendingWeekEvents(state)).toEqual(["secondKit", "qualityReturns"]);
  });

  it("blocks run week until crew is assigned", () => {
    const state = createSim(4, "schedule-true");
    expect(canRunWeek(state)).toBe(false);
  });

  it("blocks run week until every arrived event has a response", () => {
    let state = createSim(7, "schedule-true");
    while (state.clock.weekIndex < 2) {
      for (let d = 0; d < 5; d += 1) {
        state = advanceDay(state);
      }
    }
    state = processWeekStartEvents(state);
    expect(runWeekBlockedByEvents(state).blocked).toBe(true);
    expect(canRunWeek(state)).toBe(false);
    state = setPackagingResponse(state, "dedicated-pack");
    state = setPendingCrewAtMold(state, 3);
    expect(runWeekBlockedByEvents(state).blocked).toBe(false);
    expect(canRunWeek(state)).toBe(true);
    expect(answeredWeekEvents(state)).toEqual(["packaging"]);
  });

  it("uses Committed as the mid-week event summary label", () => {
    expect(EVENT_SUMMARY_COMMITTED_LABEL).toBe("Committed");
  });

  it("locks event change UI once the week is running (dayIndex > 0)", () => {
    let state = createSim(4, "schedule-true");
    expect(state.clock.dayIndex).toBe(0);
    expect(eventResponsesLockedForUi(state)).toBe(false);
    state = advanceDay(state);
    expect(state.clock.dayIndex).toBeGreaterThan(0);
    expect(isWeekPlanLocked(state)).toBe(true);
    expect(eventResponsesLockedForUi(state)).toBe(true);
  });
});