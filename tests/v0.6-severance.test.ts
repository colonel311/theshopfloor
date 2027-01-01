import { describe, expect, it } from "vitest";
import {
  SCORECARD_ROLLING_WINDOW_WEEKS,
  advanceDay,
  createSim,
  deserializeSimState,
  gameDaysPerMonth,
  hireShiftLead,
  investSystemHabit,
  journalImbalance,
  persistGameThroughJson,
  serializeSimState,
  severanceWeeksForTenure,
  shiftLeadTenureMonths,
  shiftLeadWeeklyPayCents,
  simulateMonth,
  zoomInSeveranceCents,
  zoomInToFloor,
} from "../src/sim";
import type { SimState } from "../src/sim";
import { commitPendingCrewAtRunWeek, setPendingCrewAtMold } from "../src/sim/player";
import { balances } from "../src/sim/ledger";
import { unitsToCents } from "../src/sim/money";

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

function advanceToWeekStart(state: ReturnType<typeof createSim>) {
  let next = state;
  while (next.clock.dayIndex !== 0 && !next.monthClose) {
    next = advanceDay(next);
  }
  return next;
}

describe("shift lead severance (2 weeks + tenure)", () => {
  it("0 months tenure pays 2 weeks", () => {
    const state = unlockedBoard(createSim(3, "schedule-true"));
    const weekly = shiftLeadWeeklyPayCents(state);
    expect(severanceWeeksForTenure(0)).toBe(2);
    expect(shiftLeadTenureMonths(state)).toBe(0);
    expect(zoomInSeveranceCents(state)).toBe(2 * weekly);
  });

  it("N months tenure pays 2+N weeks within cap", () => {
    const weekly = shiftLeadWeeklyPayCents(createSim(1, "schedule-true"));
    for (const months of [1, 5, 12]) {
      expect(severanceWeeksForTenure(months)).toBe(2 + months);
      let state = unlockedBoard(createSim(1, "schedule-true"));
      const dpm = gameDaysPerMonth(state);
      const hiredDay = state.zoomProgress.shiftLeadHiredDayNumber!;
      state = {
        ...state,
        clock: { ...state.clock, dayNumber: hiredDay + months * dpm },
      };
      expect(shiftLeadTenureMonths(state)).toBe(months);
      expect(zoomInSeveranceCents(state)).toBe((2 + months) * weekly);
    }
  });

  it("caps at 26 weeks for 24+ months tenure", () => {
    let state = unlockedBoard(createSim(1, "schedule-true"));
    const dpm = gameDaysPerMonth(state);
    const hiredDay = state.zoomProgress.shiftLeadHiredDayNumber!;
    state = {
      ...state,
      clock: { ...state.clock, dayNumber: hiredDay + 30 * dpm },
    };
    expect(shiftLeadTenureMonths(state)).toBe(30);
    expect(zoomInSeveranceCents(state)).toBe(26 * shiftLeadWeeklyPayCents(state));
  });

  it("tenure edge: hired last week of month 1 yields 0 extra months on day 1 month 2", () => {
    let state = unlockedBoard(createSim(2, "schedule-true"));
    const dpm = gameDaysPerMonth(state);
    state = {
      ...state,
      clock: { ...state.clock, monthIndex: 0, weekIndex: 3, dayIndex: 4, dayNumber: dpm },
      zoomProgress: {
        ...state.zoomProgress,
        shiftLeadHiredDayNumber: dpm - 1,
        shiftLeadHiredMonthIndex: 0,
      },
    };
    expect(state.clock.monthIndex).toBe(0);
    state = {
      ...state,
      clock: { ...state.clock, monthIndex: 1, weekIndex: 0, dayIndex: 0, dayNumber: dpm + 1 },
    };
    expect(shiftLeadTenureMonths(state)).toBe(0);
    expect(zoomInSeveranceCents(state)).toBe(2 * shiftLeadWeeklyPayCents(state));
  });

  it("rehire resets tenure to 2 weeks severance", () => {
    let state = unlockedBoard(createSim(4, "schedule-true"));
    const weekly = shiftLeadWeeklyPayCents(state);
    const dpm = gameDaysPerMonth(state);
    const hiredDay = state.zoomProgress.shiftLeadHiredDayNumber!;
    state = {
      ...state,
      clock: { ...state.clock, dayNumber: hiredDay + 2 * dpm },
    };
    expect(zoomInSeveranceCents(state)).toBe(4 * weekly);
    state = commitCrewAndRunOneDay(state);
    state = zoomInToFloor(state);
    state = advanceToWeekStart(state);
    state = hireShiftLead(state);
    expect(state.zoomProgress.shiftLeadHiredDayNumber).toBe(state.clock.dayNumber);
    expect(shiftLeadTenureMonths(state)).toBe(0);
    expect(zoomInSeveranceCents(state)).toBe(2 * weekly);
  });

  it("posts Dr severanceExpense and removes lead on zoom-in", () => {
    let state = unlockedBoard(createSim(5, "schedule-true"));
    state = commitCrewAndRunOneDay(state);
    const fee = zoomInSeveranceCents(state);
    const cashBefore = state.cashCents;
    state = zoomInToFloor(state);
    expect(state.cashCents).toBe(cashBefore - fee);
    expect(state.zoomProgress.shiftLeadHired).toBe(false);
    expect(unitsToCents(balances(state.ledger).severanceExpense)).toBe(fee);
    for (const journal of state.ledger.journals) {
      expect(journalImbalance(journal)).toBe(0);
    }
  });

  it("round-trips hire day and month through save", () => {
    let state = unlockedBoard(createSim(6, "schedule-true"));
    state = commitCrewAndRunOneDay(state);
    const restored = persistGameThroughJson(6, "week-plan", 650, state);
    expect(restored.zoomProgress.shiftLeadHiredMonthIndex).toBe(
      state.zoomProgress.shiftLeadHiredMonthIndex,
    );
    expect(restored.zoomProgress.shiftLeadHiredDayNumber).toBe(
      state.zoomProgress.shiftLeadHiredDayNumber,
    );
    expect(restored.zoomProgress.shiftLeadHired).toBe(true);
  });

  it("defaults hire day from save clock when lead exists without tenure fields", () => {
    const base = serializeSimState(createSim(7, "schedule-true"));
    const restored = deserializeSimState({
      ...base,
      clock: { ...base.clock, dayNumber: 42, monthIndex: 3 },
      zoomProgress: {
        shiftLeadHired: true,
        shiftLeadHiredMonthIndex: null,
        shiftLeadHiredDayNumber: null,
        habits: {},
        playbackScene: "day",
        floorBurnout: false,
      },
    } as Parameters<typeof deserializeSimState>[0]);
    expect(restored.zoomProgress.shiftLeadHiredMonthIndex).toBe(3);
    expect(restored.zoomProgress.shiftLeadHiredDayNumber).toBe(42);
  });

  it("keeps golden month 21 when player never zooms", () => {
    const month = simulateMonth(21, "schedule-true");
    expect(month.actuals.shippedKits).toBe(1800);
    expect(month.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
    expect(month.cashCents).toBe(2_376_000);
  });
});

function commitCrewAndRunOneDay(state: ReturnType<typeof createSim>) {
  let next = commitPendingCrewAtRunWeek(setPendingCrewAtMold(state, 3));
  next = advanceDay(next);
  return next;
}