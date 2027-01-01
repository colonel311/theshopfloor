import { describe, expect, it } from "vitest";
import {
  advanceDay,
  createSim,
  deserializeSimState,
  hireShiftLead,
  investSystemHabit,
  journalImbalance,
  persistGameThroughJson,
  serializeSimState,
  severanceWeeksForTenure,
  shiftLeadWeeklyPayCents,
  simulateMonth,
  weeklyZoomUnlocked,
  zoomInSeveranceCents,
  zoomInToFloor,
} from "../src/sim";
import { balances } from "../src/sim/ledger";
import { unitsToCents } from "../src/sim/money";

function unlockedBoard(state: ReturnType<typeof createSim>) {
  let next = hireShiftLead(state);
  next = investSystemHabit(next, "standard-work");
  next = investSystemHabit(next, "visual-board");
  return next;
}

describe("shift lead severance (2 weeks + tenure)", () => {
  it("0 months tenure pays 2 weeks", () => {
    const state = unlockedBoard(createSim(3, "schedule-true"));
    const weekly = shiftLeadWeeklyPayCents(state);
    expect(severanceWeeksForTenure(0)).toBe(2);
    expect(zoomInSeveranceCents(state)).toBe(2 * weekly);
  });

  it("N months tenure pays 2+N weeks within cap", () => {
    const weekly = shiftLeadWeeklyPayCents(createSim(1, "schedule-true"));
    for (const months of [1, 5, 12]) {
      expect(severanceWeeksForTenure(months)).toBe(2 + months);
      let state = unlockedBoard(createSim(1, "schedule-true"));
      state = {
        ...state,
        clock: { ...state.clock, monthIndex: months },
        zoomProgress: {
          ...state.zoomProgress,
          shiftLeadHiredMonthIndex: 0,
          shiftLeadHiredDayNumber: 1,
        },
      };
      expect(zoomInSeveranceCents(state)).toBe((2 + months) * weekly);
    }
  });

  it("caps at 26 weeks for 24+ months tenure", () => {
    expect(severanceWeeksForTenure(24)).toBe(26);
    expect(severanceWeeksForTenure(30)).toBe(26);
    const weekly = shiftLeadWeeklyPayCents(createSim(1, "schedule-true"));
    let state = unlockedBoard(createSim(1, "schedule-true"));
    state = {
      ...state,
      clock: { ...state.clock, monthIndex: 30 },
      zoomProgress: {
        ...state.zoomProgress,
        shiftLeadHiredMonthIndex: 0,
      },
    };
    expect(zoomInSeveranceCents(state)).toBe(26 * weekly);
  });

  it("rehire resets tenure to 2 weeks severance", () => {
    let state = unlockedBoard(createSim(4, "schedule-true"));
    const weekly = shiftLeadWeeklyPayCents(state);
    state = {
      ...state,
      clock: { ...state.clock, monthIndex: 10 },
      zoomProgress: {
        ...state.zoomProgress,
        shiftLeadHiredMonthIndex: 0,
      },
    };
    expect(zoomInSeveranceCents(state)).toBe(12 * weekly);
    state = {
      ...state,
      zoomProgress: {
        ...state.zoomProgress,
        shiftLeadHired: true,
        shiftLeadHiredMonthIndex: 10,
        shiftLeadHiredDayNumber: state.clock.dayNumber,
      },
    };
    expect(zoomInSeveranceCents(state)).toBe(2 * weekly);
  });

  it("posts Dr severanceExpense and removes lead on zoom-in", () => {
    let state = unlockedBoard(createSim(5, "schedule-true"));
    state = advanceDay(state);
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
    state = advanceDay(state);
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

  it("severance is flat 2 weeks again right after rehire in the same month", () => {
    let state = unlockedBoard(createSim(8, "schedule-true"));
    state = {
      ...state,
      zoomProgress: {
        ...state.zoomProgress,
        shiftLeadHiredMonthIndex: 0,
      },
      clock: { ...state.clock, monthIndex: 6 },
    };
    expect(zoomInSeveranceCents(state)).toBe(8 * shiftLeadWeeklyPayCents(state));
    state = {
      ...state,
      zoomProgress: {
        ...state.zoomProgress,
        shiftLeadHired: true,
        shiftLeadHiredMonthIndex: state.clock.monthIndex,
        shiftLeadHiredDayNumber: state.clock.dayNumber,
      },
    };
    expect(zoomInSeveranceCents(state)).toBe(2 * shiftLeadWeeklyPayCents(state));
    expect(weeklyZoomUnlocked(state.zoomProgress)).toBe(true);
  });

  it("keeps golden month 21 when player never zooms", () => {
    const month = simulateMonth(21, "schedule-true");
    expect(month.actuals.shippedKits).toBe(1800);
    expect(month.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
    expect(month.cashCents).toBe(2_376_000);
  });
});