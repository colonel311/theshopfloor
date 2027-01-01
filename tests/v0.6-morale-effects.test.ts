import { describe, expect, it } from "vitest";
import {
  advanceDay,
  commitPendingCrewAtRunWeek,
  createSim,
  dailyMoraleRecoveryDelta,
  habitCount,
  investSystemHabit,
  journalImbalance,
  moraleThroughputMultiplier,
  MORALE_EFFECTS,
  persistGameThroughJson,
  setPendingCrewAtMold,
  simulateMonth,
  weeklyZoomUnlocked,
  zoomInSeveranceCents,
  zoomInToFloor,
  hireShiftLead,
} from "../src/sim";
import { balances } from "../src/sim/ledger";
import { laborUnits, unitsToCents } from "../src/sim/money";
import { shiftLeadWeeklyPayCents } from "../src/sim/zoomInPenalty";

function unlockedBoard(state: ReturnType<typeof createSim>) {
  let next = hireShiftLead(state);
  next = investSystemHabit(next, "standard-work");
  next = investSystemHabit(next, "visual-board");
  return next;
}

function crewReady(state: ReturnType<typeof createSim>) {
  return commitPendingCrewAtRunWeek(setPendingCrewAtMold(state, 3));
}

describe("v0.6 morale and abnormal idle", () => {
  it("reduces throughput at low morale versus full morale", () => {
    let high = crewReady(createSim(40, "schedule-true"));
    let low = crewReady(createSim(40, "schedule-true"));
    low = { ...low, crew: { ...low.crew, morale: 0 } };
    expect(moraleThroughputMultiplier(100)).toBe(1);
    expect(moraleThroughputMultiplier(0)).toBeCloseTo(1 - MORALE_EFFECTS.maxThroughputPenalty);
    high = advanceDay(high);
    low = advanceDay(low);
    expect(low.actuals.goodKits).toBeLessThan(high.actuals.goodKits);
  });

  it("recovers morale faster with more adopted habits via engine days", () => {
    let few = crewReady(createSim(30, "schedule-true"));
    few = { ...few, crew: { ...few.crew, morale: 70 } };
    let many = unlockedBoard(crewReady(createSim(30, "schedule-true")));
    many = { ...many, crew: { ...many.crew, morale: 70 } };
    few = advanceDay(few);
    many = advanceDay(many);
    expect(many.crew.morale).toBeGreaterThan(few.crew.morale);
    expect(dailyMoraleRecoveryDelta(70, 2)).toBeGreaterThan(dailyMoraleRecoveryDelta(70, 0));
  });

  it("sweeps abnormal idle LE to COGS and lowers OP by idle cents", () => {
    const seed = 38;
    const runMonth = (start: ReturnType<typeof createSim>) => {
      let next = start;
      const days =
        next.industry.calendar.weeksPerMonth * next.industry.calendar.daysPerWeek;
      for (let d = 0; d < days && !next.finished; d += 1) {
        next = advanceDay(next);
      }
      return next;
    };
    const bare = crewReady(createSim(seed, "schedule-true"));
    const withIdle = investSystemHabit(bare, "standard-work");
    const idleCents = unitsToCents(
      laborUnits(6 * 60, bare.industry.standards.laborRateCentsPerHour),
    );
    const closedBare = runMonth(bare);
    const closedHabit = runMonth(withIdle);
    expect(unitsToCents(balances(closedHabit.ledger).laborEfficiencyVariance)).toBe(0);
    const opDiff =
      closedBare.monthClose!.pnl.operatingProfitCents -
      closedHabit.monthClose!.pnl.operatingProfitCents;
    expect(opDiff).toBeGreaterThanOrEqual(idleCents - 80);
    expect(opDiff).toBeLessThanOrEqual(idleCents);
    expect(unitsToCents(balances(withIdle.ledger).laborEfficiencyVariance)).toBe(idleCents);
  });

  it("posts zoom-in idle to labor efficiency variance and severance to cash", () => {
    let state = unlockedBoard(createSim(6, "schedule-true"));
    state = commitPendingCrewAtRunWeek(setPendingCrewAtMold(state, 3));
    state = advanceDay(state);
    const cashBefore = state.cashCents;
    const leBefore = balances(state.ledger).laborEfficiencyVariance;
    const severance = zoomInSeveranceCents(state);
    expect(severance).toBe(2 * shiftLeadWeeklyPayCents(state));
    state = zoomInToFloor(state);
    expect(state.cashCents).toBe(cashBefore - severance);
    expect(balances(state.ledger).laborEfficiencyVariance).toBeGreaterThan(leBefore);
    for (const journal of state.ledger.journals) {
      expect(journalImbalance(journal)).toBe(0);
    }
  });

  it("zoom-in removes shift lead; board stays locked until rehire", () => {
    let state = unlockedBoard(createSim(7, "schedule-true"));
    state = advanceDay(state);
    const first = zoomInSeveranceCents(state);
    state = zoomInToFloor(state);
    expect(state.zoomProgress.shiftLeadHired).toBe(false);
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(false);
    expect(first).toBe(2 * shiftLeadWeeklyPayCents(state));
    expect(habitCount(state.zoomProgress)).toBe(2);
  });

  it("round-trips zoom progress without zoom-in counter field", () => {
    let state = unlockedBoard(createSim(8, "schedule-true"));
    const restored = persistGameThroughJson(8, "week-plan", 650, state);
    expect(restored.zoomProgress.shiftLeadHiredMonthIndex).toBe(
      state.zoomProgress.shiftLeadHiredMonthIndex,
    );
    expect(restored.zoomProgress.shiftLeadHiredDayNumber).toBe(
      state.zoomProgress.shiftLeadHiredDayNumber,
    );
    expect("zoomInsThisWeek" in restored.zoomProgress).toBe(false);
  });

  it("keeps golden month 21 exact when player never zooms", () => {
    const month = simulateMonth(21, "schedule-true");
    expect(month.actuals.shippedKits).toBe(1800);
    expect(month.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
    expect(month.cashCents).toBe(2_376_000);
    expect(month.monthClose?.pnl.variances.find((v) => v.id === "materialUsage")?.amountCents).toBe(
      4_720,
    );
  });
});