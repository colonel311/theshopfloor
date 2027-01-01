import { describe, expect, it } from "vitest";
import { miniaturesIndustry } from "../src/data/miniatures";
import {
  advanceDay,
  assertLedgerTies,
  applyWeekPlan,
  commitOvertimeWeeks,
  commitPendingOvertimeAtRunWeek,
  createSim,
  deriveStarvation,
  journalImbalance,
  OVERTIME_MORALE_TUNING,
  setPendingOvertimeWeeks,
  simulateMonth,
} from "../src/sim";
import { asCents } from "../src/sim/money";

const DAYS_PER_WEEK = 5;
const START = OVERTIME_MORALE_TUNING.moraleStart;

type Sim = ReturnType<typeof createSim>;

function runWeeks(state: Sim, count: number): Sim {
  let next = state;
  for (let w = 0; w < count; w += 1) {
    for (let d = 0; d < DAYS_PER_WEEK; d += 1) {
      next = advanceDay(next);
    }
  }
  return next;
}

function moraleDrop(state: Sim): number {
  return START - state.crew.morale;
}

function runPlannedWeek(state: Sim): Sim {
  return runWeeks(commitPendingOvertimeAtRunWeek(state), 1);
}

function runCommitPattern(blockWeeks: readonly number[]): number {
  let state = createSim(5, "schedule-true");
  expect(state.crew.morale).toBe(START);
  for (const weeks of blockWeeks) {
    state = commitOvertimeWeeks(state, weeks);
    state = runWeeks(state, weeks);
  }
  return moraleDrop(state);
}

describe("weekly overtime commitments", () => {
  it("clears pending overtime before Run week without sim effects", () => {
    let state = createSim(5, "schedule-true");
    const morale0 = state.crew.morale;
    const cash0 = state.cashCents;
    const commits0 = state.consecutiveOvertimeCommits;
    state = setPendingOvertimeWeeks(state, 1);
    expect(state.pendingOvertime.weeks).toBe(1);
    expect(state.overtimeCommittedWeeksRemaining).toBe(0);
    state = setPendingOvertimeWeeks(state, 0);
    expect(state.pendingOvertime.weeks).toBe(0);
    expect(state.crew.morale).toBe(morale0);
    expect(state.cashCents).toBe(cash0);
    expect(state.consecutiveOvertimeCommits).toBe(commits0);
    state = commitPendingOvertimeAtRunWeek(state);
    expect(state.overtimeCommittedWeeksRemaining).toBe(0);
    for (let d = 0; d < DAYS_PER_WEEK; d += 1) {
      state = advanceDay(state);
    }
    expect(state.overtimeCommittedWeeksRemaining).toBe(0);
  });

  it("stages 2 weeks then shortens to 1 before Run week commits one week only", () => {
    let state = createSim(5, "schedule-true");
    state = setPendingOvertimeWeeks(state, 2);
    state = setPendingOvertimeWeeks(state, 1);
    state = commitPendingOvertimeAtRunWeek(state);
    expect(state.overtimeCommittedWeeksRemaining).toBe(1);
    expect(state.consecutiveOvertimeCommits).toBe(1);
  });

  it("locks committed weeks and cannot cancel after Run week", () => {
    let state = createSim(5, "schedule-true");
    state = setPendingOvertimeWeeks(state, 2);
    state = commitPendingOvertimeAtRunWeek(state);
    expect(state.overtimeCommittedWeeksRemaining).toBe(2);
    state = applyWeekPlan(state, { overtimeMinutes: 0 });
    expect(state.weekPlan.overtimeMinutes).toBeGreaterThan(0);
    expect(state.overtimeCommittedWeeksRemaining).toBe(2);
    state = runWeeks(state, 1);
    expect(state.overtimeCommittedWeeksRemaining).toBe(1);
    state = applyWeekPlan(state, { overtimeMinutes: 0 });
    expect(state.overtimeCommittedWeeksRemaining).toBe(1);
    state = runWeeks(state, 1);
    expect(state.overtimeCommittedWeeksRemaining).toBe(0);
    expect(state.weekPlan.overtimeMinutes).toBe(0);
  });

  it("does not ramp repeat-commit counter on draft taps", () => {
    let state = createSim(5, "schedule-true");
    state = setPendingOvertimeWeeks(state, 1);
    state = setPendingOvertimeWeeks(state, 1);
    state = setPendingOvertimeWeeks(state, 2);
    expect(state.consecutiveOvertimeCommits).toBe(0);
    state = commitPendingOvertimeAtRunWeek(state);
    expect(state.consecutiveOvertimeCommits).toBe(1);
  });

  it("extend while locked counts as a repeat commit", () => {
    let state = createSim(5, "schedule-true");
    state = setPendingOvertimeWeeks(state, 1);
    state = commitPendingOvertimeAtRunWeek(state);
    expect(state.overtimeCommittedWeeksRemaining).toBe(1);
    expect(state.consecutiveOvertimeCommits).toBe(1);
    state = setPendingOvertimeWeeks(state, 1);
    state = commitPendingOvertimeAtRunWeek(state);
    expect(state.consecutiveOvertimeCommits).toBe(2);
    expect(state.crew.morale).toBe(START - 5 - 5);
    expect(state.overtimeCommittedWeeksRemaining).toBe(2);
  });

  it("clears staged locked-block extension without repeat counter change", () => {
    let state = createSim(5, "schedule-true");
    state = setPendingOvertimeWeeks(state, 1);
    state = commitPendingOvertimeAtRunWeek(state);
    expect(state.consecutiveOvertimeCommits).toBe(1);
    state = setPendingOvertimeWeeks(state, 2);
    expect(state.overtimeCommittedWeeksRemaining).toBe(1);
    state = setPendingOvertimeWeeks(state, 0);
    expect(state.consecutiveOvertimeCommits).toBe(1);
    state = commitPendingOvertimeAtRunWeek(state);
    expect(state.overtimeCommittedWeeksRemaining).toBe(1);
    expect(state.consecutiveOvertimeCommits).toBe(1);
  });

  it("select OT then clear before run matches never selecting OT for a full week", () => {
    const baseline = runPlannedWeek(createSim(21, "schedule-true"));
    let draft = createSim(21, "schedule-true");
    draft = setPendingOvertimeWeeks(draft, 1);
    draft = setPendingOvertimeWeeks(draft, 0);
    const cleared = runPlannedWeek(draft);
    expect(cleared).toEqual(baseline);
  });

  it("staged locked-block extension cleared before run matches no extension", () => {
    const baseline = runPlannedWeek(
      commitPendingOvertimeAtRunWeek(
        setPendingOvertimeWeeks(createSim(21, "schedule-true"), 1),
      ),
    );
    let extended = createSim(21, "schedule-true");
    extended = setPendingOvertimeWeeks(extended, 1);
    extended = commitPendingOvertimeAtRunWeek(extended);
    extended = setPendingOvertimeWeeks(extended, 1);
    extended = setPendingOvertimeWeeks(extended, 0);
    extended = commitPendingOvertimeAtRunWeek(extended);
    extended = runPlannedWeek(extended);
    expect(extended).toEqual(baseline);
  });

  it("back-to-back repeat penalty uses run-week commits only", () => {
    let state = createSim(5, "schedule-true");
    state = setPendingOvertimeWeeks(state, 1);
    state = commitPendingOvertimeAtRunWeek(state);
    state = runWeeks(state, 1);
    state = setPendingOvertimeWeeks(state, 1);
    state = commitPendingOvertimeAtRunWeek(state);
    expect(state.consecutiveOvertimeCommits).toBe(2);
    expect(state.crew.morale).toBe(START - 5 - 5);
  });

  it("normal week without overtime recovers morale and resets consecutive counters", () => {
    let state = createSim(5, "schedule-true");
    state = commitOvertimeWeeks(state, 1);
    state = runWeeks(state, 1);
    expect(state.consecutiveOvertimeWeeks).toBe(1);
    expect(state.consecutiveOvertimeCommits).toBe(1);
    state = runWeeks(state, 1);
    expect(state.consecutiveOvertimeWeeks).toBe(0);
    expect(state.consecutiveOvertimeCommits).toBe(0);
    expect(state.crew.morale).toBe(START);
    expect(state.log.some((e) => e.kind === "morale-recovery")).toBe(true);
  });

  it("logs overtime-denied when starvation blocks committed weekly OT", () => {
    let state = createSim(5, "schedule-true");
    state = commitOvertimeWeeks(state, 1);
    const starved = deriveStarvation(
      miniaturesIndustry,
      miniaturesIndustry.starvation.starvedCashCents,
    );
    state = {
      ...state,
      cashCents: asCents(miniaturesIndustry.starvation.starvedCashCents),
      starvation: starved,
    };
    state = advanceDay(state);
    expect(state.log.some((e) => e.kind === "overtime-denied")).toBe(true);
  });

  it("orders morale total drops: 1×9 < 6+3 < 3×3 < 9×1", () => {
    const oneNine = runCommitPattern([9]);
    const sixThree = runCommitPattern([6, 3]);
    const threeThree = runCommitPattern([3, 3, 3]);
    const nineOne = runCommitPattern([1, 1, 1, 1, 1, 1, 1, 1, 1]);

    expect(oneNine).toBe(5);
    expect(sixThree).toBe(15);
    expect(threeThree).toBe(37);
    expect(nineOne).toBe(100);

    expect(oneNine).toBeLessThan(sixThree);
    expect(sixThree).toBeLessThan(threeThree);
    expect(threeThree).toBeLessThan(nineOne);
  });

  it("orders 1×2-week below 2×1-week", () => {
    const oneTwo = runCommitPattern([2]);
    const twoOne = runCommitPattern([1, 1]);
    expect(oneTwo).toBe(5);
    expect(twoOne).toBe(10);
    expect(oneTwo).toBeLessThan(twoOne);
  });

  it("3×3-week repeat pattern drops more than 3×1-week", () => {
    const threeBlock = runCommitPattern([3, 3, 3]);
    const threeSingle = runCommitPattern([1, 1, 1]);
    expect(threeBlock).toBe(37);
    expect(threeSingle).toBe(21);
    expect(threeBlock).toBeGreaterThan(threeSingle);
  });

  it("default headless strategies unchanged for month 21", () => {
    for (const strategy of ["schedule-true", "greedy-build-ahead", "scrap-overtime"] as const) {
      const month = simulateMonth(21, strategy);
      expect(month.monthClose).not.toBeNull();
      expect(() => assertLedgerTies(month)).not.toThrow();
    }
    const schedule = simulateMonth(21, "schedule-true");
    expect(schedule.actuals.shippedKits).toBe(1800);
    expect(schedule.cashCents).toBe(2_376_000);
    expect(schedule.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
    const usage =
      schedule.monthClose?.pnl.variances.find((line) => line.id === "materialUsage")?.amountCents ??
      0;
    expect(usage).toBe(4720);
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