import {
  balances,
  journalCentBalances,
  signedBalance,
  signedJournalCents,
  trialBalanceTotals,
} from "./ledger";
import { rawInventoryUnits, standardCostCard } from "./costing";
import {
  addUnits,
  asCents,
  asUnits,
  centsToUnits,
  scaleUnits,
  subCents,
  unitsToCents,
  type Cents,
} from "./money";
import { daysPerCalendarMonth, firstDayOfMonth } from "./ledgerCompaction";
import type {
  AccountId,
  CashFlow,
  InventoryRollforward,
  LedgerState,
  MonthClose,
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
  { id: "outsourcePack", account: "outsourcePackVariance" },
];

function accountCents(ledger: LedgerState, account: AccountId): Cents {
  return asCents(signedJournalCents(account, journalCentBalances(ledger)[account] ?? 0));
}

export function inventoryLedgerCents(ledger: LedgerState): Cents {
  const cents = journalCentBalances(ledger);
  return asCents(
    (cents.rawInventory ?? 0) +
      (cents.wipInventory ?? 0) +
      (cents.finishedInventory ?? 0) +
      (cents.returnedGoodsInventory ?? 0),
  );
}

export function variancesFromLedger(ledger: LedgerState): VarianceLine[] {
  return VARIANCE_ACCOUNTS.map((item) => ({
    id: item.id,
    amountCents: accountCents(ledger, item.account),
  }));
}

export function pnlFromLedger(state: SimState): ProfitAndLoss {
  const revenueCents = asCents(
    accountCents(state.ledger, "revenue") - accountCents(state.ledger, "salesReturns"),
  );
  const cogsStandardCents = accountCents(state.ledger, "cogs");
  const operatingExpenseCents = asCents(
    accountCents(state.ledger, "rentExpense") +
      accountCents(state.ledger, "otherOperatingExpense") +
      accountCents(state.ledger, "severanceExpense") +
      accountCents(state.ledger, "qualityScrapLoss"),
  );
  const variances = variancesFromLedger(state.ledger);
  const varianceTotalCents = variances.reduce((sum, line) => sum + line.amountCents, 0);
  const grossMarginCents = revenueCents - cogsStandardCents - varianceTotalCents;
  const operatingProfitCents = asCents(grossMarginCents - operatingExpenseCents);
  return {
    revenueCents,
    cogsStandardCents,
    variances,
    varianceTotalCents: asCents(varianceTotalCents),
    grossMarginCents: asCents(grossMarginCents),
    operatingExpenseCents,
    operatingProfitCents,
    kitsSold: state.actuals.shippedKits,
    kitsMade: state.actuals.goodKits,
  };
}

function journalCashCentsDelta(journal: LedgerState["journals"][number]): number {
  let cashCents = 0;
  for (const line of journal.lines) {
    if (line.account !== "cash") {
      continue;
    }
    cashCents += unitsToCents(line.debitUnits) - unitsToCents(line.creditUnits);
  }
  return cashCents;
}

function classifyPeriodCashMemo(memo: string, cashCents: number): keyof CashFlow | null {
  if (cashCents === 0) {
    return null;
  }
  if (memo === "Collect receivables") {
    return "collectionsCents";
  }
  if (memo === "Pay suppliers") {
    return "supplierPaymentsCents";
  }
  if (memo === "Pay payroll") {
    return "payrollCents";
  }
  if (
    memo === "Variable overhead incurred" ||
    memo === "Pay fixed overhead" ||
    memo === "Pay rent"
  ) {
    return "overheadCents";
  }
  return "otherCents";
}

export function cashFlowFromLedger(state: SimState): CashFlow {
  const daysPerMonth = daysPerCalendarMonth(
    state.industry.calendar.weeksPerMonth,
    state.industry.calendar.daysPerWeek,
  );
  const periodStartDay = firstDayOfMonth(state.clock.monthIndex, daysPerMonth);
  const periodEndDay = state.clock.dayNumber;
  let collectionsCents = 0;
  let supplierPaymentsCents = 0;
  let payrollCents = 0;
  let overheadCents = 0;
  let otherCents = 0;
  for (const journal of state.ledger.journals) {
    if (journal.day < periodStartDay || journal.day > periodEndDay) {
      continue;
    }
    const cashCents = journalCashCentsDelta(journal);
    if (cashCents === 0) {
      continue;
    }
    const bucket = classifyPeriodCashMemo(journal.memo, cashCents);
    if (bucket === "collectionsCents") {
      collectionsCents += cashCents;
    } else if (bucket === "supplierPaymentsCents") {
      supplierPaymentsCents += -cashCents;
    } else if (bucket === "payrollCents") {
      payrollCents += -cashCents;
    } else if (bucket === "overheadCents") {
      overheadCents += -cashCents;
    } else if (bucket === "otherCents") {
      otherCents += cashCents;
    }
  }
  const closingCashCents = asCents(journalCentBalances(state.ledger).cash ?? 0);
  return {
    openingCashCents: state.opening.cashCents,
    collectionsCents: asCents(collectionsCents),
    supplierPaymentsCents: asCents(supplierPaymentsCents),
    payrollCents: asCents(payrollCents),
    overheadCents: asCents(overheadCents),
    otherCents: asCents(otherCents),
    closingCashCents,
    changeCents: asCents(closingCashCents - state.opening.cashCents),
  };
}

export function classifiedCashFlowChangeCents(flow: CashFlow): Cents {
  return asCents(
    flow.collectionsCents -
      flow.supplierPaymentsCents -
      flow.payrollCents -
      flow.overheadCents +
      flow.otherCents,
  );
}

export function assertMonthCloseCashFlowIdentity(close: MonthClose): void {
  if (classifiedCashFlowChangeCents(close.cashFlow) !== close.cashFlow.changeCents) {
    throw new Error("Classified cash flow lines do not sum to period cash change");
  }
  if (close.bridge.cashFromOperationsCents !== close.cashFlow.changeCents) {
    throw new Error("Profit-to-cash bridge does not match period cash change");
  }
}

function accruedPayrollCents(state: SimState): Cents {
  return accountCents(state.ledger, "accruedPayroll");
}

export function bridgeFromLedger(state: SimState, pnl: ProfitAndLoss): ProfitToCashBridge {
  const receivablesIncreaseCents = subCents(
    accountCents(state.ledger, "receivables"),
    state.opening.receivablesCents,
  );
  const inventoryIncreaseCents = subCents(
    inventoryLedgerCents(state.ledger),
    state.opening.inventoryCents,
  );
  const payablesIncreaseCents = subCents(
    accountCents(state.ledger, "payables"),
    state.opening.payablesCents,
  );
  const accruedPayrollIncreaseCents = subCents(
    accruedPayrollCents(state),
    asCents(unitsToCents(state.opening.accruedPayrollUnits)),
  );
  const cashFromOperationsCents = asCents(
    pnl.operatingProfitCents -
      receivablesIncreaseCents -
      inventoryIncreaseCents +
      payablesIncreaseCents +
      accruedPayrollIncreaseCents,
  );
  return {
    operatingProfitCents: pnl.operatingProfitCents,
    receivablesIncreaseCents: asCents(receivablesIncreaseCents),
    inventoryIncreaseCents: asCents(inventoryIncreaseCents),
    payablesIncreaseCents: asCents(payablesIncreaseCents),
    accruedPayrollIncreaseCents: asCents(accruedPayrollIncreaseCents),
    cashFromOperationsCents: asCents(cashFromOperationsCents),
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

/** Week close before month-end: ledger cash matches sim cash and opening-to-close change (no full P&L bridge yet). */
export function assertWeekCloseCashIdentity(state: SimState): void {
  const cashFlow = cashFlowFromLedger(state);
  if (cashFlow.closingCashCents !== state.cashCents) {
    throw new Error("Week close cash flow does not match sim cash");
  }
  if (cashFlow.changeCents !== subCents(state.cashCents, state.opening.cashCents)) {
    throw new Error("Week close cash change does not match opening to closing cash");
  }
}

/** Month-to-date profit-to-cash bridge must match ledger cash change at month close. */
const INCOME_STATEMENT_ACCOUNTS: readonly AccountId[] = [
  "revenue",
  "salesReturns",
  "cogs",
  "qualityScrapLoss",
  "rentExpense",
  "otherOperatingExpense",
  "severanceExpense",
];

/** After month-end close, nominals and variances must be zero on the ledger. */
export function assertPeriodCloseAccounts(ledger: LedgerState): void {
  const bals = balances(ledger);
  const cents = journalCentBalances(ledger);
  for (const item of VARIANCE_ACCOUNTS) {
    if (bals[item.account] !== asUnits(0) || (cents[item.account] ?? 0) !== 0) {
      throw new Error(`Variance account ${item.account} is not closed`);
    }
  }
  for (const account of INCOME_STATEMENT_ACCOUNTS) {
    if (bals[account] !== asUnits(0) || (cents[account] ?? 0) !== 0) {
      throw new Error(`Income statement account ${account} is not closed`);
    }
  }
}

export function assertBridgeTies(state: SimState): void {
  const close = state.monthClose;
  if (!close) {
    throw new Error("Month is not closed");
  }
  assertMonthCloseCashFlowIdentity(close);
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
  if (!state.monthClose?.variancesClosed) {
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
