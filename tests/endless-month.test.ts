import { describe, expect, it } from "vitest";
import { monthScheduleKits, DEMAND_PLATEAU_MULTIPLIER } from "../src/data/monthDemand";
import { miniaturesIndustry } from "../src/data/miniatures";
import {
  advanceDay,
  continueToNextMonth,
  createSim,
  deserializeGame,
  parsePersistedGame,
  serializeGame,
  simulateMonth,
} from "../src/sim";
import { isMonthReviewPending, MONTH_PNL_HISTORY_LIMIT } from "../src/sim/calendar";
import { balances, signedJournalCents, journalCentBalances } from "../src/sim/ledger";
import { assertLedgerTies, assertPeriodCloseAccounts } from "../src/sim/statements";

function runThroughMonthEnd(state: ReturnType<typeof createSim>): ReturnType<typeof createSim> {
  const cap = state.industry.calendar.weeksPerMonth * state.industry.calendar.daysPerWeek + 2;
  let next = state;
  for (let i = 0; i < cap && !isMonthReviewPending(next); i += 1) {
    next = advanceDay(next);
  }
  return next;
}

describe("endless month rollover", () => {
  it("keeps golden month 1 unchanged for seed 21", () => {
    const month = simulateMonth(21, "schedule-true");
    expect(month.actuals.shippedKits).toBe(1800);
    expect(month.cashCents).toBe(2_376_000);
    expect(month.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
    expect(month.monthClose?.pnl.variances.find((v) => v.id === "materialUsage")?.amountCents).toBe(
      4720,
    );
    expect(month.finished).toBe(false);
    expect(month.runEnd).toBeNull();
  });

  it("balances the ledger for 14 closed months", () => {
    let state = createSim(44, "schedule-true", miniaturesIndustry, {
      applyHeadlessStrategyCrew: true,
      autoEventDefaults: true,
    });
    for (let m = 0; m < 14; m += 1) {
      state = runThroughMonthEnd(state);
      expect(state.monthClose).not.toBeNull();
      assertLedgerTies(state);
      assertPeriodCloseAccounts(state.ledger);
      if (m < 13) {
        state = continueToNextMonth(state);
        expect(state.monthClose).toBeNull();
        expect(state.clock.monthIndex).toBe(m + 1);
      }
    }
  });

  it("closes fiscal year P&L into retained earnings at month 12", () => {
    let state = createSim(9, "schedule-true", miniaturesIndustry, {
      applyHeadlessStrategyCrew: true,
      autoEventDefaults: true,
    });
    for (let m = 0; m < 12; m += 1) {
      state = runThroughMonthEnd(state);
      state = continueToNextMonth(state);
    }
    state = runThroughMonthEnd(state);
    assertPeriodCloseAccounts(state.ledger);
    const re = signedJournalCents(
      "retainedEarnings",
      journalCentBalances(state.ledger).retainedEarnings,
    );
    expect(re).not.toBe(0);
    expect(state.clock.monthIndex).toBe(12);
  });

  it("carries balance sheet, crew, habits, and shift-lead tenure into month 2", () => {
    const month1 = simulateMonth(21, "schedule-true");
    const cashEnd = month1.cashCents;
    const habits = month1.zoomProgress.habits;
    const hireMonth = month1.zoomProgress.shiftLeadHiredMonthIndex;
    const inbound = month1.inbound.length;
    const month2 = continueToNextMonth(month1);
    expect(month2.cashCents).toBe(cashEnd);
    expect(month2.zoomProgress.habits).toEqual(habits);
    expect(month2.zoomProgress.shiftLeadHiredMonthIndex).toBe(hireMonth);
    expect(month2.inbound.length).toBe(inbound);
    expect(month2.crew.assigned).toBe(month1.crew.assigned);
    expect(month2.monthPnlHistory).toHaveLength(1);
    expect(month2.monthPnlHistory[0]?.monthIndex).toBe(0);
    expect(balances(month2.ledger).cash).toBe(balances(month1.ledger).cash);
  });

  it("ramps demand then plateaus deterministically per seed", () => {
    const m0 = monthScheduleKits(21, miniaturesIndustry, 0);
    expect(m0).toEqual(miniaturesIndustry.monthScheduleKits);
    const m6 = monthScheduleKits(21, miniaturesIndustry, 6);
    const m0Sum = m0.reduce((a, b) => a + b, 0);
    const m6Sum = m6.reduce((a, b) => a + b, 0);
    expect(m6Sum).toBeGreaterThan(m0Sum);
    const mA = monthScheduleKits(21, miniaturesIndustry, 10);
    const mB = monthScheduleKits(21, miniaturesIndustry, 11);
    const plateauWeek = Math.round(miniaturesIndustry.monthScheduleKits[0]! * DEMAND_PLATEAU_MULTIPLIER);
    expect(mA[0]).toBeGreaterThanOrEqual(plateauWeek - 50);
    expect(mB).toEqual(monthScheduleKits(21, miniaturesIndustry, 11));
    expect(monthScheduleKits(99, miniaturesIndustry, 5)).toEqual(
      monthScheduleKits(99, miniaturesIndustry, 5),
    );
  });

  it("bounds month P&L history to thirteen records", () => {
    let state = createSim(3, "schedule-true", miniaturesIndustry, {
      applyHeadlessStrategyCrew: true,
      autoEventDefaults: true,
    });
    for (let m = 0; m < 15; m += 1) {
      state = runThroughMonthEnd(state);
      state = continueToNextMonth(state);
    }
    expect(state.monthPnlHistory.length).toBe(MONTH_PNL_HISTORY_LIMIT);
  });

  it("migrates version 1 saves without losing sim state", () => {
    const month1 = simulateMonth(21, "schedule-true");
    const v1 = JSON.stringify({
      version: 1,
      savedAt: 1,
      seed: 21,
      phase: "month-complete",
      msPerDay: 650,
      sim: { ...serializeGame(21, "month-complete", 650, month1).sim, finished: true },
    });
    const loaded = deserializeGame(parsePersistedGame(v1));
    expect(loaded.state.finished).toBe(false);
    expect(loaded.state.monthClose).not.toBeNull();
    expect(loaded.state.monthPnlHistory).toEqual([]);
    expect(loaded.state.cashCents).toBe(month1.cashCents);
  });

  it("save and load mid month 2 matches uninterrupted play", () => {
    const seed = 21;
    let direct = continueToNextMonth(simulateMonth(seed, "schedule-true"));
    let paused = continueToNextMonth(simulateMonth(seed, "schedule-true"));
    const pauseAfter = 7;
    for (let i = 0; i < pauseAfter; i += 1) {
      direct = advanceDay(direct);
      paused = advanceDay(paused);
    }
    const raw = JSON.stringify(serializeGame(seed, "week-plan", 650, paused));
    let resumed = deserializeGame(parsePersistedGame(raw)).state;
    const daysInMonth =
      direct.industry.calendar.weeksPerMonth * direct.industry.calendar.daysPerWeek;
    for (let i = pauseAfter; i < daysInMonth; i += 1) {
      direct = advanceDay(direct);
      resumed = advanceDay(resumed);
    }
    expect(direct.monthClose?.pnl.operatingProfitCents).toBe(
      resumed.monthClose?.pnl.operatingProfitCents,
    );
    expect(direct.actuals.shippedKits).toBe(resumed.actuals.shippedKits);
  });
});