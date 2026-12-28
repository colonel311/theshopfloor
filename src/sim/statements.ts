import { balances, signedBalance, trialBalanceTotals } from "./ledger";
import { rawInventoryCents } from "./costing";
import type {
  AccountId,
  CashFlow,
  InventoryRollforward,
  LedgerState,
  ProfitAndLoss,
  ProfitToCashBridge,
  SimState,
  VarianceId,
  VarianceLine,
} from "./types";

const VARIANCE_ACCOUNTS: readonly { id: VarianceId; account: AccountId }[] = [
  { id: "materialPrice", account: "materialPriceVariance" },
  { id: "materialUsage", account: "materialUsageVariance" },
  { id: "laborRate", account: "laborRateVariance" },
  { id: "laborEfficiency", account: "laborEfficiencyVariance" },
  { id: "variableOhSpending", account: "variableOhSpendingVariance" },
  { id: "variableOhEfficiency", account: "variableOhEfficiencyVariance" },
  { id: "fixedOhSpending", account: "fixedOhSpendingVariance" },
  { id: "fixedOhVolume", account: "fixedOhVolumeVariance" },
  { id: "rounding", account: "roundingVariance" },
];

export function inventoryLedgerCents(ledger: LedgerState): number {
  const bals = balances(ledger);
  return bals.rawInventory + bals.wipInventory + bals.finishedInventory;
}

export function variancesFromLedger(ledger: LedgerState): VarianceLine[] {
  const bals = balances(ledger);
  return VARIANCE_ACCOUNTS.map((item) => ({
    id: item.id,
    amountCents: bals[item.account],
  }));
}

export function pnlFromLedger(state: SimState): ProfitAndLoss {
  const bals = balances(state.ledger);
  const revenueCents = signedBalance("revenue", bals.revenue);
  const cogsStandardCents = signedBalance("cogs", bals.cogs);
  const variances = variancesFromLedger(state.ledger);
  const varianceTotalCents = variances.reduce((sum, line) => sum + line.amountCents, 0);
  const operatingExpenseCents =
    signedBalance("rentExpense", bals.rentExpense) +
    signedBalance("otherOperatingExpense", bals.otherOperatingExpense);
  const grossMarginCents = revenueCents - cogsStandardCents - varianceTotalCents;
  return {
    revenueCents,
    cogsStandardCents,
    variances,
    varianceTotalCents,
    grossMarginCents,
    operatingExpenseCents,
    operatingProfitCents: grossMarginCents - operatingExpenseCents,
    kitsSold: state.actuals.shippedKits,
    kitsMade: state.actuals.goodKits,
  };
}

export function cashFlowFromLedger(state: SimState): CashFlow {
  let collectionsCents = 0;
  let supplierPaymentsCents = 0;
  let payrollCents = 0;
  let overheadCents = 0;
  for (const journal of state.ledger.journals) {
    const cashDelta = journal.lines
      .filter((line) => line.account === "cash")
      .reduce((sum, line) => sum + line.debitCents - line.creditCents, 0);
    if (cashDelta === 0) {
      continue;
    }
    if (journal.memo === "Collect receivables") {
      collectionsCents += cashDelta;
    } else if (journal.memo === "Pay suppliers") {
      supplierPaymentsCents += -cashDelta;
    } else if (journal.memo === "Pay payroll") {
      payrollCents += -cashDelta;
    } else if (
      journal.memo === "Variable overhead incurred" ||
      journal.memo === "Pay fixed overhead" ||
      journal.memo === "Pay rent"
    ) {
      overheadCents += -cashDelta;
    }
  }
  const closingCashCents = balances(state.ledger).cash;
  return {
    openingCashCents: state.opening.cashCents,
    collectionsCents,
    supplierPaymentsCents,
    payrollCents,
    overheadCents,
    closingCashCents,
    changeCents: closingCashCents - state.opening.cashCents,
  };
}

export function bridgeFromLedger(state: SimState, pnl: ProfitAndLoss): ProfitToCashBridge {
  const bals = balances(state.ledger);
  const receivablesIncreaseCents = bals.receivables - state.opening.receivablesCents;
  const inventoryIncreaseCents = inventoryLedgerCents(state.ledger) - state.opening.inventoryCents;
  const payablesIncreaseCents = signedBalance("payables", bals.payables) - state.opening.payablesCents;
  const accruedPayrollIncreaseCents =
    signedBalance("accruedPayroll", bals.accruedPayroll) - state.opening.accruedPayrollCents;
  return {
    operatingProfitCents: pnl.operatingProfitCents,
    receivablesIncreaseCents,
    inventoryIncreaseCents,
    payablesIncreaseCents,
    accruedPayrollIncreaseCents,
    cashFromOperationsCents:
      pnl.operatingProfitCents -
      receivablesIncreaseCents -
      inventoryIncreaseCents +
      payablesIncreaseCents +
      accruedPayrollIncreaseCents,
  };
}

export function inventoryRollforwardFromLedger(state: SimState): InventoryRollforward {
  return {
    openingResinGrams: state.opening.resinGrams,
    receivedGrams: state.actuals.resinReceivedGrams,
    issuedGrams: state.actuals.resinIssuedGrams,
    closingResinGrams: state.inventory.resinGrams,
    openingWipKits: state.opening.wipKits,
    startedKits: state.actuals.goodKits + state.actuals.scrapKits,
    completedKits: state.actuals.goodKits,
    scrappedKits: state.actuals.scrapKits,
    closingWipKits: state.inventory.wipKits,
    openingFinishedKits: state.opening.finishedKits,
    shippedKits: state.actuals.shippedKits,
    closingFinishedKits: state.inventory.finishedKits,
    openingInventoryCents: state.opening.inventoryCents,
    closingInventoryCents: inventoryLedgerCents(state.ledger),
  };
}

export function assertLedgerTies(state: SimState): void {
  const bals = balances(state.ledger);
  const trial = trialBalanceTotals(state.ledger);
  if (trial.debitCents !== trial.creditCents) {
    throw new Error("Trial balance does not balance");
  }
  if (bals.cash !== state.cashCents) {
    throw new Error("Cash does not match the ledger");
  }
  const receivables = state.receivables.reduce((sum, invoice) => sum + invoice.remainingCents, 0);
  if (bals.receivables !== receivables) {
    throw new Error("Receivables do not match the ledger");
  }
  const payables = state.payables.reduce((sum, invoice) => sum + invoice.remainingCents, 0);
  if (signedBalance("payables", bals.payables) !== payables) {
    throw new Error("Payables do not match the ledger");
  }
  if (signedBalance("accruedPayroll", bals.accruedPayroll) !== state.accruedPayrollCents) {
    throw new Error("Accrued payroll does not match the ledger");
  }
  if (bals.rawInventory !== rawInventoryCents(state.industry, state.inventory.resinGrams)) {
    throw new Error("Raw inventory does not match grams on hand at standard");
  }
  if (state.inventory.wipKits === 0 && bals.wipInventory !== 0) {
    throw new Error("WIP ledger is not zero when no kits are in progress");
  }
  const finishedCard = state.inventory.finishedKits;
  if (finishedCard === 0 && bals.finishedInventory !== 0) {
    throw new Error("Finished goods ledger is not zero when no kits are on hand");
  }
  const assets =
    bals.cash + bals.receivables + bals.rawInventory + bals.wipInventory + bals.finishedInventory;
  const liabilities =
    signedBalance("payables", bals.payables) + signedBalance("accruedPayroll", bals.accruedPayroll);
  if (!state.finished) {
    return;
  }
  const equity =
    signedBalance("equity", bals.equity) + signedBalance("retainedEarnings", bals.retainedEarnings);
  if (assets !== liabilities + equity) {
    throw new Error("Balance sheet does not balance");
  }
  for (const item of VARIANCE_ACCOUNTS) {
    if (bals[item.account] !== 0) {
      throw new Error(`Variance account ${item.account} is not closed`);
    }
  }
}
