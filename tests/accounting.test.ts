import { describe, expect, it } from "vitest";
import {
  balances,
  journalImbalance,
  simulateMonth,
  trialBalanceTotals,
} from "../src/sim";

describe("accounting tie-out", () => {
  it("balances every journal, the trial balance, and the cash bridge", () => {
    const month = simulateMonth(11, "schedule-true");
    const close = month.monthClose;
    expect(close).not.toBeNull();
    if (!close) {
      return;
    }

    for (const journal of month.ledger.journals) {
      expect(journalImbalance(journal)).toBe(0);
    }

    const trial = trialBalanceTotals(month.ledger);
    expect(trial.debitCents).toBe(trial.creditCents);

    const inv = close.inventory;
    expect(inv.openingResinGrams + inv.receivedGrams - inv.issuedGrams).toBe(inv.closingResinGrams);
    expect(inv.openingWipKits + inv.startedKits - inv.completedKits - inv.scrappedKits).toBe(
      inv.closingWipKits,
    );
    expect(inv.openingFinishedKits + inv.completedKits - inv.shippedKits).toBe(inv.closingFinishedKits);

    const bals = balances(month.ledger);
    expect(bals.cash).toBe(month.cashCents);
    expect(close.cashFlow.closingCashCents).toBe(month.cashCents);
    expect(close.cashFlow.openingCashCents + close.cashFlow.changeCents).toBe(close.cashFlow.closingCashCents);
    expect(close.bridge.cashFromOperationsCents).toBe(close.cashFlow.changeCents);

    const varianceAccounts = [
      "materialPriceVariance",
      "materialUsageVariance",
      "laborRateVariance",
      "laborEfficiencyVariance",
      "variableOhSpendingVariance",
      "variableOhEfficiencyVariance",
      "fixedOhSpendingVariance",
      "fixedOhVolumeVariance",
    ] as const;
    for (const account of varianceAccounts) {
      expect(bals[account]).toBe(0);
    }

    const shipped = month.weekResults.reduce((sum, week) => sum + week.shippedKits, 0);
    expect(shipped).toBe(month.actuals.shippedKits);
    expect(close.pnl.kitsSold).toBe(month.actuals.shippedKits);
    expect(close.pnl.kitsMade).toBe(month.actuals.goodKits);
  });
});
