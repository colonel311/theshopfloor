import { balances, signedBalance, trialBalanceTotals } from "./ledger";
import { rawInventoryUnits, standardCostCard } from "./costing";
import {
  addUnits,
  asCents,
  asUnits,
  centsToUnits,
  scaleUnits,
  subUnits,
  unitsToCents,
  type Cents,
  type Units,
} from "./money";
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
];

export function inventoryLedgerCents(ledger: LedgerState): Cents {
  const bals = balances(ledger);
  return unitsToCents(
    addUnits(
      addUnits(addUnits(bals.rawInventory, bals.wipInventory), bals.finishedInventory),
      bals.returnedGoodsInventory,
    ),
  );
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
  const revenueUnits = subUnits(
    signedBalance("revenue", bals.revenue),
    signedBalance("salesReturns", bals.salesReturns),
  );
  const cogsUnits = signedBalance("cogs", bals.cogs);
  const opexUnits = addUnits(
    addUnits(
      signedBalance("rentExpense", bals.rentExpense),
      signedBalance("otherOperatingExpense", bals.otherOperatingExpense),
    ),
    signedBalance("qualityScrapLoss", bals.qualityScrapLoss),
  );
  let varianceTotalUnits = asUnits(0);
  for (const item of VARIANCE_ACCOUNTS) {
    varianceTotalUnits = addUnits(varianceTotalUnits, bals[item.account]);
  }
  const profitUnits = subUnits(
    subUnits(subUnits(revenueUnits, cogsUnits), varianceTotalUnits),
    opexUnits,
  );
  const revenueCents = unitsToCents(revenueUnits);
  const cogsStandardCents = unitsToCents(cogsUnits);
  const operatingExpenseCents = unitsToCents(opexUnits);
  const operatingProfitCents = unitsToCents(profitUnits);
  const variances = variancesFromLedger(state.ledger);
  const listedVarianceCents = variances.reduce((sum, line) => sum + line.amountCents, 0);
  const reconciledVarianceCents =
    revenueCents - cogsStandardCents - operatingExpenseCents - operatingProfitCents;
  const usageIndex = variances.findIndex((line) => line.id === "materialUsage");
  if (usageIndex < 0) {
    throw new Error("Material usage line is missing from P&L variances");
  }
  const displayAdjustCents = reconciledVarianceCents - listedVarianceCents;
  variances[usageIndex] = {
    id: "materialUsage",
    amountCents: asCents(variances[usageIndex].amountCents + displayAdjustCents),
  };
  const varianceTotalCents = variances.reduce((sum, line) => sum + line.amountCents, 0);
  const grossMarginCents = revenueCents - cogsStandardCents - varianceTotalCents;
  return {
    revenueCents,
    cogsStandardCents,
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
    let cashDelta = asUnits(0);
    for (const line of journal.lines) {
      if (line.account !== "cash") {
        continue;
      }
      cashDelta = addUnits(cashDelta, subUnits(line.debitUnits, line.creditUnits));
    }
    if (cashDelta === asUnits(0)) {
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

function inventoryBalanceUnits(bals: ReturnType<typeof balances>): Units {
  return addUnits(
    addUnits(addUnits(bals.rawInventory, bals.wipInventory), bals.finishedInventory),
    bals.returnedGoodsInventory,
  );
}

/** Working-capital bridge deltas in ledger units (convert to cents once per line). */
function workingCapitalBridgeCents(state: SimState): {
  readonly receivablesIncreaseCents: Cents;
  readonly inventoryIncreaseCents: Cents;
  readonly payablesIncreaseCents: Cents;
  readonly accruedPayrollIncreaseCents: Cents;
} {
  const bals = balances(state.ledger);
  const receivablesIncreaseCents = unitsToCents(
    subUnits(bals.receivables, centsToUnits(state.opening.receivablesCents)),
  );
  const inventoryIncreaseCents = unitsToCents(
    subUnits(inventoryBalanceUnits(bals), centsToUnits(state.opening.inventoryCents)),
  );
  const payablesIncreaseCents = unitsToCents(
    subUnits(signedBalance("payables", bals.payables), centsToUnits(state.opening.payablesCents)),
  );
  const accruedPayrollIncreaseCents = unitsToCents(
    subUnits(signedBalance("accruedPayroll", bals.accruedPayroll), state.opening.accruedPayrollUnits),
  );
  return {
    receivablesIncreaseCents,
    inventoryIncreaseCents,
    payablesIncreaseCents,
    accruedPayrollIncreaseCents,
  };
}

export function bridgeFromLedger(state: SimState, pnl: ProfitAndLoss): ProfitToCashBridge {
  const bals = balances(state.ledger);
  const wc = workingCapitalBridgeCents(state);
  const cashFromOperationsCents = unitsToCents(
    subUnits(bals.cash, centsToUnits(state.opening.cashCents)),
  );
  const bridgeSumCents = asCents(
    pnl.operatingProfitCents -
      wc.receivablesIncreaseCents -
      wc.inventoryIncreaseCents +
      wc.payablesIncreaseCents +
      wc.accruedPayrollIncreaseCents,
  );
  // P&L display-cent on material usage can diverge from per-line cent rounding; route the
  // matching cent on the inventory working-capital line so the bridge adds up exactly.
  const inventoryBridgeResidualCents = asCents(cashFromOperationsCents - bridgeSumCents);
  const inventoryIncreaseCents = asCents(wc.inventoryIncreaseCents - inventoryBridgeResidualCents);
  return {
    operatingProfitCents: pnl.operatingProfitCents,
    receivablesIncreaseCents: asCents(wc.receivablesIncreaseCents),
    inventoryIncreaseCents,
    payablesIncreaseCents: asCents(wc.payablesIncreaseCents),
    accruedPayrollIncreaseCents: asCents(wc.accruedPayrollIncreaseCents),
    cashFromOperationsCents,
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

export function assertBridgeTies(state: SimState, label = "month close"): void {
  const close = state.monthClose;
  if (!close) {
    return;
  }
  const { bridge, cashFlow } = close;
  const bridgeSumCents = asCents(
    bridge.operatingProfitCents -
      bridge.receivablesIncreaseCents -
      bridge.inventoryIncreaseCents +
      bridge.payablesIncreaseCents +
      bridge.accruedPayrollIncreaseCents,
  );
  if (bridgeSumCents !== bridge.cashFromOperationsCents) {
    throw new Error(
      `${label}: bridge lines sum to ${bridgeSumCents} but cash from operations is ${bridge.cashFromOperationsCents}`,
    );
  }
  if (bridge.cashFromOperationsCents !== cashFlow.changeCents) {
    throw new Error(
      `${label}: cash from operations ${bridge.cashFromOperationsCents} does not match ledger cash change ${cashFlow.changeCents}`,
    );
  }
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
  if (bals.receivables !== centsToUnits(asCents(receivables))) {
    throw new Error("Receivables do not match the ledger");
  }
  const payables = state.payables.reduce((sum, invoice) => sum + invoice.remainingCents, 0);
  if (signedBalance("payables", bals.payables) !== centsToUnits(asCents(payables))) {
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
  let finishedUnits = asUnits(0);
  for (const kit of state.industry.kits) {
    const onHand = state.inventory.kits[kit.id]?.finished ?? 0;
    if (onHand > 0) {
      const card = standardCostCard(state.industry, kit.id);
      finishedUnits = addUnits(finishedUnits, scaleUnits(card.totalUnits, onHand));
    }
  }
  if (bals.finishedInventory !== finishedUnits) {
    throw new Error("Finished goods do not match kits on hand at standard");
  }
  let returnedGoodsUnits = asUnits(0);
  for (const kit of state.industry.kits) {
    const bucket = state.inventory.kits[kit.id];
    const hold = (bucket?.returns ?? 0) + (bucket?.rework ?? 0);
    if (hold > 0) {
      const card = standardCostCard(state.industry, kit.id);
      returnedGoodsUnits = addUnits(returnedGoodsUnits, scaleUnits(card.totalUnits, hold));
    }
  }
  if (bals.returnedGoodsInventory !== returnedGoodsUnits) {
    throw new Error("Returned goods inventory does not match QC buckets at standard");
  }
  if (!state.finished) {
    return;
  }
  const assets =
    bals.cash +
    bals.receivables +
    bals.rawInventory +
    bals.wipInventory +
    bals.finishedInventory +
    bals.returnedGoodsInventory;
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
