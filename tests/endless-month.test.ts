import { describe, expect, it } from "vitest";
import { monthScheduleKits, DEMAND_PLATEAU_MULTIPLIER } from "../src/data/monthDemand";
import { miniaturesIndustry } from "../src/data/miniatures";
import {
  advanceDay,
  applyWeekPlan,
  continueToNextMonth,
  createSim,
  deserializeGame,
  parsePersistedGame,
  serializeGame,
  serializeSimState,
  simulateMonth,
  zoomInToFloor,
} from "../src/sim";
import { isMonthReviewPending, MONTH_PNL_HISTORY_LIMIT } from "../src/sim/calendar";
import { DECISION_LOG_SUMMARY_MONTH_LIMIT } from "../src/sim/decisionLog";
import { balances, signedJournalCents, journalCentBalances } from "../src/sim/ledger";
import { ledgerBalancesFingerprint } from "../src/sim/ledgerCompaction";
import { commitPendingCrewAtRunWeek, setPendingCrewAtMold } from "../src/sim/player";
import {
  assertLedgerTies,
  assertMonthCloseCashFlowIdentity,
  assertPeriodCloseAccounts,
  classifiedCashFlowChangeCents,
} from "../src/sim/statements";
import { isMostlyRed, weekPerformanceScorecard } from "../src/sim/weekScorecard";
import { hireShiftLead, investSystemHabit } from "../src/sim/zoomProgress";
import type { Invoice } from "../src/sim/types";

function runThroughMonthEnd(state: ReturnType<typeof createSim>): ReturnType<typeof createSim> {
  const cap = state.industry.calendar.weeksPerMonth * state.industry.calendar.daysPerWeek + 2;
  let next = state;
  for (let i = 0; i < cap && !isMonthReviewPending(next); i += 1) {
    next = advanceDay(next);
  }
  return next;
}

function runMonthLoop(
  months: number,
  seed: number,
  options: { readonly disableStorageCompaction?: boolean } = {},
): ReturnType<typeof createSim> {
  let state = createSim(seed, "schedule-true", miniaturesIndustry, {
    applyHeadlessStrategyCrew: true,
    autoEventDefaults: true,
    disableStorageCompaction: options.disableStorageCompaction ?? false,
  });
  for (let m = 0; m < months; m += 1) {
    state = runThroughMonthEnd(state);
    if (m < months - 1) {
      state = continueToNextMonth(state);
    }
  }
  return state;
}

function serializedSimBytes(state: ReturnType<typeof createSim>): number {
  return JSON.stringify(serializeSimState(state)).length;
}

function weekPlanLowOutput(state: ReturnType<typeof createSim>) {
  return applyWeekPlan(state, {
    makeTarget: 10,
    overtimeMinutes: 0,
    pace: 1,
    scrapBias: 0,
    materialRefillGrams: 80_000,
    batchKits: 5,
    runOrder: state.weekPlan.runOrder,
  });
}

function burnOutViaZoomIn(state: ReturnType<typeof createSim>) {
  let next = advanceDay(state);
  next = {
    ...next,
    weekMade: 10,
    actuals: { ...next.actuals, scrapKits: next.weekScrapAtStart + 5 },
  };
  expect(isMostlyRed(weekPerformanceScorecard(next))).toBe(true);
  return zoomInToFloor(next);
}

function burnOutWeekOneThenFinishMonth(state: ReturnType<typeof createSim>) {
  let next = weekPlanLowOutput(state);
  next = commitPendingCrewAtRunWeek(setPendingCrewAtMold(next, 3));
  next = burnOutViaZoomIn(next);
  return runThroughMonthEnd(next);
}

function openPayableRows(payables: readonly Invoice[]) {
  return payables
    .filter((row) => row.remainingCents > 0)
    .map((row) => `${row.id}:${row.remainingCents}:${row.dueDay}`)
  .sort();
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

  it("zeros fiscal year P&L at month 12 and RE matches summed operating profit", () => {
    let state = createSim(9, "schedule-true", miniaturesIndustry, {
      applyHeadlessStrategyCrew: true,
      autoEventDefaults: true,
    });
    const reStart = signedJournalCents(
      "retainedEarnings",
      journalCentBalances(state.ledger).retainedEarnings,
    );
    let yearOperatingProfit = 0;
    for (let m = 0; m < 12; m += 1) {
      state = runThroughMonthEnd(state);
      expect(state.monthClose).not.toBeNull();
      yearOperatingProfit += state.monthClose!.pnl.operatingProfitCents;
      assertPeriodCloseAccounts(state.ledger);
      if (m < 11) {
        state = continueToNextMonth(state);
      }
    }
    expect(state.clock.monthIndex).toBe(11);
    const reEnd = signedJournalCents(
      "retainedEarnings",
      journalCentBalances(state.ledger).retainedEarnings,
    );
    expect(reEnd - reStart).toBe(yearOperatingProfit);
    expect(yearOperatingProfit).not.toBe(0);
  });

  it("carries shift lead, habits, inbound resin, burnout, and balance sheet into month 2", () => {
    let state = createSim(21, "schedule-true", miniaturesIndustry, {
      applyHeadlessStrategyCrew: true,
      autoEventDefaults: true,
    });
    state = investSystemHabit(state, "standard-work");
    state = investSystemHabit(state, "visual-board");
    state = hireShiftLead(state);
    const habitIds = Object.keys(state.zoomProgress.habits).sort();
    const month1End = burnOutWeekOneThenFinishMonth(state);
    expect(month1End.zoomProgress.floorBurnout).toBe(true);
    expect(month1End.zoomProgress.shiftLeadHired).toBe(false);
    expect(month1End.actuals.resinReceivedGrams).toBeGreaterThan(0);
    expect(month1End.payables.some((row) => row.remainingCents > 0)).toBe(true);
    expect(month1End.accruedPayrollUnits).not.toBe(0);
    const inboundArriveDays = month1End.inbound.map((row) => row.arriveDay);
    const payablesBefore = openPayableRows(month1End.payables);
    const accrued = month1End.accruedPayrollUnits;
    const month2 = continueToNextMonth(month1End);
    expect(Object.keys(month2.zoomProgress.habits).sort()).toEqual(habitIds);
    expect(month2.zoomProgress.shiftLeadHired).toBe(false);
    expect(month2.zoomProgress.floorBurnout).toBe(true);
    expect(month2.inbound.map((row) => row.arriveDay)).toEqual(inboundArriveDays);
    expect(openPayableRows(month2.payables)).toEqual(payablesBefore);
    expect(month2.inventory.resinGrams).toBe(month1End.inventory.resinGrams);
    expect(month2.inventory.finishedKits).toBe(month1End.inventory.finishedKits);
    expect(month2.inventory.wipKits).toBe(month1End.inventory.wipKits);
    expect(month2.accruedPayrollUnits).toBe(accrued);
    expect(balances(month2.ledger).rawInventory).toBe(balances(month1End.ledger).rawInventory);
  });

  it("classifies each month cash flow in period through ledger compaction", () => {
    const snapshots = new Map<number, ReturnType<typeof createSim>["monthClose"]>();
    let state = createSim(7, "schedule-true", miniaturesIndustry, {
      applyHeadlessStrategyCrew: true,
      autoEventDefaults: true,
    });
    for (let m = 0; m < 16; m += 1) {
      state = runThroughMonthEnd(state);
      expect(state.monthClose).not.toBeNull();
      assertMonthCloseCashFlowIdentity(state.monthClose!);
      expect(classifiedCashFlowChangeCents(state.monthClose!.cashFlow)).toBe(
        state.monthClose!.cashFlow.changeCents,
      );
      snapshots.set(state.clock.monthIndex, state.monthClose);
      if (m < 15) {
        state = continueToNextMonth(state);
      }
    }
    expect(state.clock.monthIndex).toBe(15);
    for (const record of state.monthPnlHistory) {
      assertMonthCloseCashFlowIdentity(record.close);
      const snap = snapshots.get(record.monthIndex);
      if (snap) {
        expect(record.close.cashFlow.changeCents).toBe(snap.cashFlow.changeCents);
        expect(record.close.cashFlow.collectionsCents).toBe(snap.cashFlow.collectionsCents);
      }
    }
  });

  it("bounds serialized save size over 36 months vs uncompacted reference", () => {
    const reference = runMonthLoop(36, 7, { disableStorageCompaction: true });
    const compacted = runMonthLoop(36, 7, { disableStorageCompaction: false });
    expect(ledgerBalancesFingerprint(compacted.ledger)).toBe(
      ledgerBalancesFingerprint(reference.ledger),
    );
    expect(compacted.cashCents).toBe(reference.cashCents);
    assertLedgerTies(compacted);
    const size14 = serializedSimBytes(runMonthLoop(14, 7));
    const size36 = serializedSimBytes(compacted);
    expect(size36).toBeLessThan(size14 * 1.12);
    expect(compacted.ledger.journals.length).toBeLessThan(reference.ledger.journals.length);
    expect(compacted.log.length).toBeLessThanOrEqual(250);
    expect(compacted.decisionLogSummaries.length).toBeLessThanOrEqual(
      DECISION_LOG_SUMMARY_MONTH_LIMIT,
    );
  });

  it("loads pre-rollover saves missing monthIndex, runEnd, and summaries", () => {
    const month1 = simulateMonth(21, "schedule-true");
    const sim = { ...serializeGame(21, "month-complete", 650, month1).sim } as Record<
      string,
      unknown
    >;
    delete sim.runEnd;
    delete sim.monthPnlHistory;
    delete sim.decisionLogSummaries;
    const clock = { ...(sim.clock as Record<string, unknown>) };
    delete clock.monthIndex;
    sim.clock = clock;
    const raw = JSON.stringify({
      version: 1,
      savedAt: 1,
      seed: 21,
      phase: "month-complete",
      msPerDay: 650,
      sim,
    });
    const loaded = deserializeGame(parsePersistedGame(raw));
    expect(loaded.state.clock.monthIndex).toBe(0);
    expect(loaded.state.runEnd).toBeNull();
    expect(loaded.state.monthPnlHistory).toEqual([]);
    expect(loaded.state.decisionLogSummaries).toEqual([]);
    expect(loaded.state.cashCents).toBe(month1.cashCents);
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