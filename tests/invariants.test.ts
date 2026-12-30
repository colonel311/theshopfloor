import { describe, expect, it } from "vitest";
import { assertBridgeTies, assertLedgerTies, createSim, journalImbalance, simulateMonth } from "../src/sim";
import { advanceDay } from "../src/sim";
import { setPackagingResponse } from "../src/sim/events";
import {
  PACKAGING_RESPONSES,
  simulatePackagingMonth,
} from "./playabilityPackagingHarness";

const LEDGER_SEEDS = [7, 21, 42, 99] as const;

function assertEveryJournalBalances(state: ReturnType<typeof createSim>): void {
  for (const journal of state.ledger.journals) {
    expect(journalImbalance(journal)).toBe(0);
  }
}

describe("ledger invariants", () => {
  it("ties schedule-true golden month with zero bridge slack", () => {
    const month = simulateMonth(21, "schedule-true");
    expect(month.monthClose).not.toBeNull();
    assertLedgerTies(month);
    assertEveryJournalBalances(month);
    if (month.monthClose) {
      const bridge = month.monthClose.bridge;
      expect(bridge.cashFromOperationsCents).toBeGreaterThan(0);
    }
  });

  for (const seed of LEDGER_SEEDS) {
    for (const response of PACKAGING_RESPONSES) {
      it(`seed ${seed} ${response} month ties ledger at close`, () => {
        const month = simulatePackagingMonth({ seed, response, policy: "good" });
        expect(month.finished).toBe(true);
        assertLedgerTies(month);
        assertBridgeTies(month);
        assertEveryJournalBalances(month);
      });

      it(`seed ${seed} ${response} ties ledger after each day in week 3`, () => {
        let state = createSim(seed, "schedule-true");
        for (let day = 0; day < 10; day += 1) {
          if (
            state.clock.weekIndex === 2 &&
            state.clock.dayIndex === 0 &&
            state.packaging.arrived &&
            state.packaging.response === null
          ) {
            state = setPackagingResponse(state, response);
          }
          state = advanceDay(state);
          assertLedgerTies(state);
        }
      });
    }
  }
});