import { describe, expect, it } from "vitest";
import { miniaturesIndustry } from "../src/data/miniatures";
import {
  advanceDay,
  applyWeekPlan,
  assertLedgerTies,
  createSim,
  dailyOvertimeMinutes,
  defaultWeekPlan,
  journalImbalance,
  setOvertimeTonight,
  simulateMonth,
} from "../src/sim";

describe("v0.3b working choices", () => {
  it("overtime tonight adds minutes when the weekly overtime plan is off", () => {
    let state = createSim(11, "schedule-true");
    state = applyWeekPlan(state, { overtimeMinutes: 0 });
    state = setOvertimeTonight(state, true);
    expect(dailyOvertimeMinutes(state)).toBe(120);
  });

  it("overtime tonight applies 120 minutes that day only, not the next", () => {
    let state = createSim(11, "schedule-true");
    state = applyWeekPlan(state, { overtimeMinutes: 0 });
    state = setOvertimeTonight(state, true);
    expect(dailyOvertimeMinutes(state)).toBe(120);
    const laborBefore = state.actuals.laborMinutesOvertime;
    state = advanceDay(state);
    expect(state.overtimeTonight).toBe(false);
    expect(dailyOvertimeMinutes(state)).toBe(0);
    expect(state.actuals.laborMinutesOvertime).toBeGreaterThan(laborBefore);
    state = advanceDay(state);
    expect(dailyOvertimeMinutes(state)).toBe(0);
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

  it("places refill from week-plan on day 0 of that week with lead-time arrival", () => {
    let withoutRefill = createSim(11, "schedule-true");
    let withRefill = createSim(11, "schedule-true");
    const refillGrams = 2_000_000;
    const orderDay = withRefill.clock.dayNumber;
    withRefill = applyWeekPlan(withRefill, { materialRefillGrams: refillGrams });
    withoutRefill = advanceDay(withoutRefill);
    withRefill = advanceDay(withRefill);
    expect(withRefill.inbound.length).toBeGreaterThan(0);
    const delivery = withRefill.inbound[withRefill.inbound.length - 1];
    expect(delivery.arriveDay).toBe(orderDay + miniaturesIndustry.supplierLeadDays);
    expect(delivery.arriveDay).toBeGreaterThan(orderDay);
    const baseOrder =
      withoutRefill.inbound[withoutRefill.inbound.length - 1]?.gramsOrdered ?? 0;
    expect(delivery.gramsOrdered).toBeGreaterThan(baseOrder);
    if (baseOrder > 0) {
      expect(delivery.gramsOrdered - baseOrder).toBe(refillGrams);
    } else {
      expect(delivery.gramsOrdered).toBeGreaterThan(refillGrams / 2);
    }
  });

  it("week-plan refill orders for the current week, not the prior week rollover", () => {
    let state = createSim(11, "schedule-true");
    const daysPerWeek = state.industry.calendar.daysPerWeek;
    for (let i = 0; i < daysPerWeek; i += 1) {
      state = advanceDay(state);
    }
    expect(state.clock.weekIndex).toBe(1);
    expect(state.clock.dayIndex).toBe(0);
    const inboundBefore = state.inbound.length;
    const orderDay = state.clock.dayNumber;
    const refillGrams = 150_000;
    state = applyWeekPlan(state, { materialRefillGrams: refillGrams });
    expect(state.inbound.length).toBe(inboundBefore);
    state = advanceDay(state);
    expect(state.inbound.length).toBeGreaterThan(inboundBefore);
    const placed = state.inbound[state.inbound.length - 1];
    expect(placed.arriveDay).toBe(orderDay + miniaturesIndustry.supplierLeadDays);
  });

  it("refill override month still reconciles the ledger", () => {
    let state = createSim(21, "schedule-true");
    const days =
      state.industry.calendar.weeksPerMonth * state.industry.calendar.daysPerWeek;
    for (let day = 0; day < days; day += 1) {
      if (state.clock.dayIndex === 0) {
        state = applyWeekPlan(state, { materialRefillGrams: 40_000 });
      }
      state = advanceDay(state);
    }
    expect(state.monthClose).not.toBeNull();
    for (const journal of state.ledger.journals) {
      expect(journalImbalance(journal)).toBe(0);
    }
    expect(() => assertLedgerTies(state)).not.toThrow();
  });

  it("default headless month without refill override is unchanged", () => {
    const month = simulateMonth(21, "schedule-true");
    expect(month.actuals.shippedKits).toBe(1800);
    expect(month.cashCents).toBe(2_376_000);
    expect(month.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
  });
});