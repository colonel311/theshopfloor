import { describe, expect, it } from "vitest";
import {
  advanceDay,
  applyWeekPlan,
  createSim,
  dailyOvertimeMinutes,
  defaultWeekPlan,
  setOvertimeTonight,
} from "../src/sim";

describe("v0.3b working choices", () => {
  it("overtime tonight adds minutes when the weekly overtime plan is off", () => {
    let state = createSim(11, "schedule-true");
    state = applyWeekPlan(state, { overtimeMinutes: 0 });
    state = setOvertimeTonight(state, true);
    expect(dailyOvertimeMinutes(state)).toBe(120);
  });

  it("does not keep last week's make target when only weekly overtime changes", () => {
    let state = createSim(11, "schedule-true");
    const week1Make = 900;
    state = applyWeekPlan(state, { makeTarget: week1Make });
    const daysPerWeek = state.industry.calendar.daysPerWeek;
    for (let i = 0; i < daysPerWeek; i += 1) {
      state = advanceDay(state);
    }
    expect(state.weekResults.length).toBe(1);
    const expected = defaultWeekPlan(state).makeTarget;
    state = applyWeekPlan(state, { overtimeMinutes: 60 });
    expect(state.weekPlan.makeTarget).toEqual(expected);
    expect(state.weekPlan.makeTarget).not.toBe(week1Make);
  });
});