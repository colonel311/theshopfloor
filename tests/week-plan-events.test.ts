import { describe, expect, it } from "vitest";
import { advanceDay, createSim, setPackagingResponse } from "../src/sim";
import { processWeekStartEvents } from "../src/sim/events";
import {
  answeredWeekEvents,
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

  it("blocks run week until every arrived event has a response", () => {
    let state = createSim(7, "schedule-true");
    while (state.clock.weekIndex < 2) {
      for (let d = 0; d < 5; d += 1) {
        state = advanceDay(state);
      }
    }
    state = processWeekStartEvents(state);
    expect(runWeekBlockedByEvents(state).blocked).toBe(true);
    state = setPackagingResponse(state, "dedicated-pack");
    expect(runWeekBlockedByEvents(state).blocked).toBe(false);
    expect(answeredWeekEvents(state)).toEqual(["packaging"]);
  });
});