import { balances, signedBalance, trialBalanceTotals } from "./ledger";
import { rawInventoryUnits, standardCostCard } from "./costing";
import { asCents, centsToUnits, unitsToCents, type Cents } from "./money";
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

export function inventoryLedgerCents(ledger: LedgerState): Cents {
  const bals = balances(ledger);
  return unitsToCents(bals.rawInventory + bals.wipInventory + bals.finishedInventory);
}

export function variancesFromLedger(ledger: LedgerState): VarianceLine[] {
  const bals = balances(ledger);
  return VARIANCE_ACCOUNTS.map((item) => ({
    id: item.id,
    amountCents: unitsToCents(bals[item.account]),
  }));
}

export function pnlFromLedger(state: SimState): ProfitAndLoss {
  const bals = balances(state.ledger);
  const revenueUnits = signedBalance("revenue", bals.revenue);
  const cogsUnits = signedBalance("cogs", bals.cogs);
  const opexUnits =
    signedBalance("rentExpense", bals.rentExpense) +
    signedBalance("otherOperatingExpense", bals.otherOperatingExpense);
  const varianceUnits = VARIANCE_ACCOUNTS.reduce((sum, item) => sum + bals[item.account], 0);
  const profitUnits = revenueUnits - cogsUnits - varianceUnits - opexUnits;
  const revenueCents = unitsToCents(revenueUnits);
  const cogsStandardCents = unitsToCents(cogsUnits);
  const operatingExpenseCents = unitsToCents(opexUnits);
  const operatingProfitCents = unitsToCents(profitUnits);
  const allVariances = variancesFromLedger(state.ledger);
  const listedVarianceCents = allVariances.reduce((sum, line) => sum + line.amountCents, 0);
  const reconciledVarianceCents =
    revenueCents - cogsStandardCents - operatingExpenseCents - operatingProfitCents;
  const roundingDisplayCents =
    (allVariances.find((line) => line.id === "rounding")?.amountCents ?? 0) +
    (reconciledVarianceCents - listedVarianceCents);
  const variances = allVariances.filter((line) => line.id !== "rounding");
  const cogsWithRoundingCents = cogsStandardCents + roundingDisplayCents;
  const varianceTotalCents = variances.reduce((sum, line) => sum + line.amountCents, 0);
  const grossMarginCents = revenueCents - cogsWithRoundingCents - varianceTotalCents;
  return {
    revenueCents,
    cogsStandardCents: asCents(cogsWithRoundingCents),
    variances,
    varianceTotalCents: asCents(varianceTotalCents),
    grossMarginCents: asCents(grossMarginCents),
    operatingExpenseCents,
    operatingProfitCents: asCents(grossMarginCents - operatingExpenseCents),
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
      .reduce((sum, line) => sum + line.debitUnits - line.creditUnits, 0);
    if (cashDelta === 0) {
      continue;
    }
    const cashCents = unitsToCents(cashDelta);
    if (journal.memo === "Collect receivables") {
      collectionsCents += cashCents;
    } else if (journal.memo === "Pay suppliers") {
      supplierPaymentsCents += -cashCents;
    } else if (journal.memo === "Pay payroll") {
      payrollCents += -cashCents;
    } else if (
      journal.memo === "Variable overhead incurred" ||
      journal.memo === "Pay fixed overhead" ||
      journal.memo === "Pay rent"
    ) {
      overheadCents += -cashCents;
    }
  }
  const closingCashCents = unitsToCents(balances(state.ledger).cash);
  return {
    openingCashCents: state.opening.cashCents,
    collectionsCents: asCents(collectionsCents),
    supplierPaymentsCents: asCents(supplierPaymentsCents),
    payrollCents: asCents(payrollCents),
    overheadCents: asCents(overheadCents),
    closingCashCents,
    changeCents: asCents(closingCashCents - state.opening.cashCents),
  };
}

export function bridgeFromLedger(state: SimState, pnl: ProfitAndLoss): ProfitToCashBridge {
  const bals = balances(state.ledger);
  const receivablesIncreaseCents = unitsToCents(bals.receivables) - state.opening.receivablesCents;
  const inventoryIncreaseCents = inventoryLedgerCents(state.ledger) - state.opening.inventoryCents;
  const payablesIncreaseCents =
    unitsToCents(signedBalance("payables", bals.payables)) - state.opening.payablesCents;
  const accruedPayrollIncreaseCents =
    unitsToCents(signedBalance("accruedPayroll", bals.accruedPayroll)) -
    unitsToCents(state.opening.accruedPayrollUnits);
  return {
    operatingProfitCents: pnl.operatingProfitCents,
    receivablesIncreaseCents: asCents(receivablesIncreaseCents),
    inventoryIncreaseCents: asCents(inventoryIncreaseCents),
    payablesIncreaseCents: asCents(payablesIncreaseCents),
    accruedPayrollIncreaseCents: asCents(accruedPayrollIncreaseCents),
    cashFromOperationsCents: asCents(
      pnl.operatingProfitCents -
        receivablesIncreaseCents -
        inventoryIncreaseCents +
        payablesIncreaseCents +
        accruedPayrollIncreaseCents,
    ),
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
  if (trial.debitUnits !== trial.creditUnits) {
    throw new Error("Trial balance does not balance");
  }
  if (bals.cash !== centsToUnits(state.cashCents)) {
    throw new Error("Cash does not match the ledger");
  }
  const receivables = state.receivables.reduce((sum, invoice) => sum + invoice.remainingCents, 0);
  if (bals.receivables !== centsToUnits(receivables)) {
    throw new Error("Receivables do not match the ledger");
  }
  const payables = state.payables.reduce((sum, invoice) => sum + invoice.remainingCents, 0);
  if (signedBalance("payables", bals.payables) !== centsToUnits(payables)) {
    throw new Error("Payables do not match the ledger");
  }
  if (signedBalance("accruedPayroll", bals.accruedPayroll) !== state.accruedPayrollUnits) {
    throw new Error("Accrued payroll does not match the ledger");
  }
  if (bals.rawInventory !== rawInventoryUnits(state.industry, state.inventory.resinGrams)) {
    throw new Error("Raw inventory does not match grams on hand at standard");
  }
  if (state.inventory.wipKits === 0 && bals.wipInventory !== 0) {
    throw new Error("WIP ledger is not zero when no kits are in progress");
  }
  const card = standardCostCard(state.industry, state.industry.kits[0].id);
  if (bals.finishedInventory !== state.inventory.finishedKits * card.totalUnits) {
    throw new Error("Finished goods do not match kits on hand at standard");
  }
  if (!state.finished) {
    return;
  }
  const assets =
    bals.cash + bals.receivables + bals.rawInventory + bals.wipInventory + bals.finishedInventory;
  const liabilities =
    signedBalance("payables", bals.payables) + signedBalance("accruedPayroll", bals.accruedPayroll);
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
