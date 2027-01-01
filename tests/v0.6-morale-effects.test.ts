import { describe, expect, it } from "vitest";
import {
  SCORECARD_ROLLING_WINDOW_WEEKS,
  advanceDay,
  commitPendingCrewAtRunWeek,
  createSim,
  dailyMoraleRecoveryDelta,
  habitCount,
  investSystemHabit,
  journalImbalance,
  moraleThroughputMultiplier,
  MORALE_EFFECTS,
  ZOOM_PROGRESSION_COSTS,
  persistGameThroughJson,
  setPendingCrewAtMold,
  simulateMonth,
  weeklyZoomUnlocked,
  zoomInSeveranceCents,
  zoomInToFloor,
  hireShiftLead,
} from "../src/sim";
import type { SimState } from "../src/sim";
import { balances } from "../src/sim/ledger";
import { laborUnits, subUnits, unitsToCents } from "../src/sim/money";
import { shiftLeadWeeklyPayCents } from "../src/sim/zoomInPenalty";

function unlockedBoard(state: ReturnType<typeof createSim>): SimState {
  let next = hireShiftLead(state);
  next = investSystemHabit(next, "standard-work");
  next = investSystemHabit(next, "visual-board");
  return {
    ...next,
    zoomProgress: {
      ...next.zoomProgress,
      recentWeekMetrics: Array.from({ length: SCORECARD_ROLLING_WINDOW_WEEKS }, () => ({
        scheduleRatio: 0.98,
        scrapRate: 0.02,
      })),
      playbackScene: "week",
    },
  };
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

  it("sweeps zoom-in idle LE to COGS and lowers OP by idle cents plus severance", () => {
    const seed = 8;
    const runMonth = (start: ReturnType<typeof createSim>) => {
      let next = start;
      const days =
        next.industry.calendar.weeksPerMonth * next.industry.calendar.daysPerWeek;
      for (let d = 0; d < days && !next.monthClose; d += 1) {
        next = advanceDay(next);
      }
      return next;
    };
    const bare = crewReady(unlockedBoard(createSim(seed, "schedule-true")));
    let zoomMonth = crewReady(unlockedBoard(createSim(seed, "schedule-true")));
    zoomMonth = advanceDay(zoomMonth);
    const severance = zoomInSeveranceCents(zoomMonth);
    const idleCents = unitsToCents(
      laborUnits(
        ZOOM_PROGRESSION_COSTS.zoomInIdleMinutes,
        zoomMonth.industry.standards.laborRateCentsPerHour,
      ),
    );
    zoomMonth = zoomInToFloor(zoomMonth);
    const closedBare = runMonth(bare);
    const closedZoom = runMonth(zoomMonth);
    expect(unitsToCents(balances(closedZoom.ledger).laborEfficiencyVariance)).toBe(0);
    const opDiff =
      closedBare.monthClose!.pnl.operatingProfitCents -
      closedZoom.monthClose!.pnl.operatingProfitCents;
    expect(opDiff).toBe(severance + idleCents);
    let bareCloseCogs = 0;
    let zoomCloseCogs = 0;
    for (const journal of closedBare.ledger.journals) {
      if (journal.memo !== "Close variances to COGS") {
        continue;
      }
      for (const line of journal.lines) {
        if (line.account === "cogs") {
          bareCloseCogs += unitsToCents(subUnits(line.debitUnits, line.creditUnits));
        }
      }
    }
    for (const journal of closedZoom.ledger.journals) {
      if (journal.memo !== "Close variances to COGS") {
        continue;
      }
      for (const line of journal.lines) {
        if (line.account === "cogs") {
          zoomCloseCogs += unitsToCents(subUnits(line.debitUnits, line.creditUnits));
        }
      }
    }
    expect(zoomCloseCogs - bareCloseCogs).toBe(idleCents);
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