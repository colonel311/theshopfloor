import { describe, expect, it } from "vitest";
import { assertBridgeTies, assertLedgerTies, journalImbalance, simulateMonth } from "../src/sim";

describe("ledger invariants", () => {
  it("ties schedule-true golden month with ledger and bridge at close", () => {
    const month = simulateMonth(21, "schedule-true");
    expect(month.monthClose).not.toBeNull();
    assertLedgerTies(month);
    assertBridgeTies(month);
    for (const journal of month.ledger.journals) {
      expect(journalImbalance(journal)).toBe(0);
    }
    if (month.monthClose) {
      expect(month.monthClose.bridge.cashFromOperationsCents).toBeGreaterThan(0);
    }
  });
});