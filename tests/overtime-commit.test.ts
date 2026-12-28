import { describe, expect, it } from "vitest";
import {
  advanceDay,
  assertLedgerTies,
  applyWeekPlan,
  commitOvertimeWeeks,
  createSim,
  journalImbalance,
  simulateMonth,
} from "../src/sim";

const DAYS_PER_WEEK = 5;

function runFullWeek(state: ReturnType<typeof createSim>) {
  let next = state;
  for (let i = 0; i < DAYS_PER_WEEK; i += 1) {
    next = advanceDay(next);
  }
  return next;
}

describe("weekly overtime commitments", () => {
  it("locks committed weeks and cannot cancel early", () => {
    let state = createSim(5, "schedule-true");
    state = commitOvertimeWeeks(state, 2);
    expect(state.overtimeCommittedWeeksRemaining).toBe(2);
    state = applyWeekPlan(state, { overtimeMinutes: 0 });
    expect(state.weekPlan.overtimeMinutes).toBeGreaterThan(0);
    expect(state.overtimeCommittedWeeksRemaining).toBe(2);
    state = runFullWeek(state);
    expect(state.overtimeCommittedWeeksRemaining).toBe(1);
    state = applyWeekPlan(state, { overtimeMinutes: 0 });
    expect(state.overtimeCommittedWeeksRemaining).toBe(1);
    state = runFullWeek(state);
    expect(state.overtimeCommittedWeeksRemaining).toBe(0);
    expect(state.weekPlan.overtimeMinutes).toBe(0);
  });

  it("2-week upfront costs one planned morale point", () => {
    let state = createSim(5, "schedule-true");
    expect(state.crew.morale).toBe(5);
    state = commitOvertimeWeeks(state, 2);
    expect(state.crew.morale).toBe(4);
    expect(state.log.some((e) => e.kind === "morale-overtime-commit")).toBe(true);
  });

  it("two consecutive 1-week blocks cost three morale total", () => {
    let state = createSim(5, "schedule-true");
    state = commitOvertimeWeeks(state, 1);
    expect(state.crew.morale).toBe(4);
    state = runFullWeek(state);
    expect(state.previousWeekHadOvertime).toBe(true);
    state = commitOvertimeWeeks(state, 1);
    expect(state.crew.morale).toBe(2);
  });

  it("normal week without overtime recovers morale and clears surprise", () => {
    let state = createSim(5, "schedule-true");
    state = commitOvertimeWeeks(state, 1);
    state = runFullWeek(state);
    expect(state.previousWeekHadOvertime).toBe(true);
    expect(state.crew.morale).toBe(4);
    state = runFullWeek(state);
    expect(state.previousWeekHadOvertime).toBe(false);
    expect(state.crew.morale).toBe(5);
    expect(state.log.some((e) => e.kind === "morale-recovery")).toBe(true);
  });

  it("default headless strategies unchanged for month 21", () => {
    for (const strategy of ["schedule-true", "greedy-build-ahead", "scrap-overtime"] as const) {
      const month = simulateMonth(21, strategy);
      expect(month.finished).toBe(true);
      expect(() => assertLedgerTies(month)).not.toThrow();
    }
    const schedule = simulateMonth(21, "schedule-true");
    expect(schedule.actuals.shippedKits).toBe(1800);
    expect(schedule.cashCents).toBe(2_376_000);
    expect(schedule.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
  });

  it("month with overtime commitments still reconciles ledger", () => {
    let state = createSim(21, "schedule-true");
    const days = state.industry.calendar.weeksPerMonth * state.industry.calendar.daysPerWeek;
    for (let day = 0; day < days; day += 1) {
      if (state.clock.dayIndex === 0) {
        state = commitOvertimeWeeks(state, 1);
      }
      state = advanceDay(state);
    }
    expect(state.monthClose).not.toBeNull();
    for (const journal of state.ledger.journals) {
      expect(journalImbalance(journal)).toBe(0);
    }
    expect(() => assertLedgerTies(state)).not.toThrow();
  });
});