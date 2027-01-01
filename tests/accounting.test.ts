import { describe, expect, it } from "vitest";
import { miniaturesIndustry, type IndustryDef } from "../src/data/miniatures";
import {
  assertLedgerTies,
  balances,
  createSim,
  inventoryLedgerCents,
  journalImbalance,
  rawInventoryUnits,
  standardCostCard,
  simulateMonth,
  trialBalanceTotals,
  type StrategyId,
} from "../src/sim";
import { conversionResidualUnitsOnLedger } from "../src/sim/conversionPosting";
import {
  appliedUnitsFromConversionJournals,
  journalCentBalances,
  journalCentDrift,
  MAX_ROUNDING_RESIDUAL_CENT_DRIFT,
  ROUNDING_RESIDUAL_ACCOUNTS,
  signedBalance,
  signedJournalCents,
} from "../src/sim/ledger";
import type { AccountId } from "../src/sim/types";
import { addUnits, laborUnits, materialUnits, scaleUnits, subUnits, unitsToCents } from "../src/sim/money";

const SEEDS = [1, 11, 21, 42] as const;
const STRATEGIES: readonly StrategyId[] = ["schedule-true", "greedy-build-ahead", "scrap-overtime"];

describe("accounting tie-out", () => {
  it("ties every seed and strategy to the ledger", () => {
    for (const seed of SEEDS) {
      for (const strategy of STRATEGIES) {
        assertTiedOut(simulateMonth(seed, strategy), `${seed} ${strategy}`);
      }
    }
  });

  it("ties uneven cost inputs, purchase prices, and deferred maintenance", () => {
    const cases: Array<[string, IndustryDef]> = [
      ["resin 333", withMaterialPrice(333)],
      ["resin 401", withMaterialPrice(401)],
      ["labor 2001", withLaborRate(2001)],
      ["overhead 801", withVariableOh(801)],
      ["201 grams", withGrams(201)],
      ["fixed overhead 800001", withFixedOh(800_001)],
      ["purchase below standard", withPurchasePrice(350)],
      ["purchase above standard", withPurchasePrice(450)],
      ["deferred maintenance", withCash(300_000)],
    ];

    for (const [label, industry] of cases) {
      for (const strategy of STRATEGIES) {
        assertTiedOut(simulateMonth(21, strategy, industry), `${label} ${strategy}`);
      }
    }

    expect(priceVariance(simulateMonth(21, "schedule-true", withPurchasePrice(350)))).toBeLessThan(0);
    expect(priceVariance(simulateMonth(21, "schedule-true", withPurchasePrice(450)))).toBeGreaterThan(0);

    const deferred = simulateMonth(21, "schedule-true", withCash(300_000));
    expect(
      deferred.log.some((event) => event.kind === "defer-pm" || event.kind === "maintenance-deferred"),
    ).toBe(true);
  });

  it("rejects opening WIP until WIP is modeled", () => {
    expect(() => createSim(1, "schedule-true", withWip(3))).toThrow(/Opening WIP is not modeled/);
  });

  it("locks the seed 21 schedule-true golden month", () => {
    const month = simulateMonth(21, "schedule-true");
    const close = month.monthClose;
    expect(close).not.toBeNull();
    if (!close) {
      return;
    }
    expect(month.actuals.shippedKits).toBe(1800);
    expect(month.actuals.goodKits).toBe(1801);
    expect(month.actuals.scrapKits).toBe(59);
    expect(month.cashCents).toBe(2_376_000);
    expect(close.pnl.operatingProfitCents).toBe(3_268_240);
    expect(close.pnl.variances).toEqual([
      { id: "materialPrice", amountCents: 0 },
      { id: "materialUsage", amountCents: 4720 },
      { id: "laborRate", amountCents: 0 },
      { id: "laborEfficiency", amountCents: 239_600 },
      { id: "variableOhSpending", amountCents: 0 },
      { id: "variableOhEfficiency", amountCents: 95_840 },
      { id: "fixedOhSpending", amountCents: 0 },
      { id: "fixedOhVolume", amountCents: 79_600 },
    ]);
    expect(close.inventory.closingInventoryCents).toBe(71_130);
    expect(close.bridge.cashFromOperationsCents).toBe(376_000);
    expect(unitsToCents(signedBalance("retainedEarnings", balances(month.ledger).retainedEarnings))).toBe(
      3_268_240,
    );
  });

  it("keeps COGS at standard equal to kits sold times standard cost", () => {
    for (const price of [333, 401, 1]) {
      const industry = withMaterialPrice(price);
      for (const strategy of STRATEGIES) {
        const month = simulateMonth(21, strategy, industry);
        const card = standardCostCard(month.industry, month.industry.kits[0].id);
        expect(month.monthClose?.pnl.cogsStandardCents).toBe(
          unitsToCents(scaleUnits(card.totalUnits, month.actuals.shippedKits)),
        );
        const scrapGrams = month.actuals.scrapKits * industry.kits[0].bom[0].grams;
        const independentUsage = unitsToCents(materialUnits(scrapGrams, price));
        expect(Math.abs(variance(month, "materialUsage") - independentUsage)).toBeLessThanOrEqual(1);
        expectVisiblePnlAddsUp(month);
      }
    }
  });

  it("keeps kit-cost rounding in labor efficiency", () => {
    const industry = withLaborMinutes(withLaborRate(1667), 7);
    const month = simulateMonth(21, "schedule-true", industry);
    const card = standardCostCard(industry, industry.kits[0].id);
    const applied = appliedUnitsFromConversionJournals(month.ledger, "laborApplied");
    const exact = laborUnits(month.actuals.goodKits * card.laborMinutes, 1667);
    expect(applied).not.toBe(exact);
    const standardOnActual = month.actuals.laborAtStandardRateUnits;
    expect(subUnits(standardOnActual, applied)).not.toBe(0);
    let laborEfficiencyCents = 0;
    for (const journal of month.ledger.journals) {
      if (journal.memo === "Close variances to COGS") {
        continue;
      }
      for (const line of journal.lines) {
        if (line.account !== "laborEfficiencyVariance") {
          continue;
        }
        laborEfficiencyCents += unitsToCents(line.debitUnits) - unitsToCents(line.creditUnits);
      }
    }
    expect(variance(month, "laborEfficiency")).toBe(laborEfficiencyCents);
    expect(variance(month, "laborEfficiency")).toBe(unitsToCents(subUnits(standardOnActual, applied)));
    expect(laborEfficiencyCents).not.toBe(unitsToCents(subUnits(standardOnActual, exact)));
    expectVisiblePnlAddsUp(month);
  });

  it("matches hand-computed variances for 1667 labor rate and overtime payroll", () => {
    const industry = withLaborMinutes(withLaborRate(1667), 7);
    const month = simulateMonth(21, "scrap-overtime", {
      ...industry,
      standards: { ...industry.standards, overtimeRateCentsPerHour: 3002 },
    });
    expectHandComputedVariances(month);
  });

  it("matches hand-computed variances when captains are produced", () => {
    const month = simulateMonth(21, "schedule-true", undefined, {
      autoEventDefaults: true,
      packagingResponseOverride: "outsource-pack",
      secondKitResponseOverride: "long-runs",
    });
    expectHandComputedVariances(month);
    const captainConversions = month.ledger.journals.filter((j) => j.memo === "Apply conversion captain");
    expect(captainConversions.length).toBeGreaterThan(0);
  });

  it("matches hand-computed variances when rework completes kits", () => {
    const month = simulateMonth(21, "schedule-true", undefined, {
      autoEventDefaults: true,
      packagingResponseOverride: "outsource-pack",
      secondKitResponseOverride: "decline-premium",
      qualityReturnsResponseOverride: "rework-loop",
    });
    expect(month.actuals.reworkKits).toBeGreaterThan(0);
    expect(
      month.ledger.journals.some(
        (j) => j.memo.startsWith("Apply conversion") && j.causeId === "quality-rework",
      ),
    ).toBe(true);
    expectHandComputedVariances(month);
  });

  it("books the labor-rate 1667 conversion residual on a variance line", () => {
    const industry = withLaborMinutes(withLaborRate(1667), 7);
    const month = simulateMonth(21, "schedule-true", industry);
    const conversions = month.ledger.journals.filter((journal) => journal.memo.startsWith("Apply conversion"));
    const residualJournals = conversions.filter((journal) =>
      journal.lines.some((line) => ROUNDING_RESIDUAL_ACCOUNTS.includes(line.account)),
    );
    expect(residualJournals.length).toBeGreaterThan(0);
    for (const journal of conversions) {
      expect(journalCentDrift(journal)).toBe(0);
      for (const account of ["laborApplied", "variableOhApplied", "fixedOhAbsorbed"] as const) {
        expect(journal.lines.filter((line) => line.account === account)).toHaveLength(1);
      }
      for (const line of journal.lines) {
        if (
          line.account === "wipInventory" ||
          line.account === "laborApplied" ||
          line.account === "variableOhApplied" ||
          line.account === "fixedOhAbsorbed"
        ) {
          continue;
        }
        expect(ROUNDING_RESIDUAL_ACCOUNTS).toContain(line.account);
        expect(line.account).not.toBe("equity");
      }
    }
    expect(
      residualJournals.some((journal) =>
        journal.lines.some((line) => line.account === "laborEfficiencyVariance"),
      ),
    ).toBe(true);
  });

  it("routes each rounding piece to the variance it came from", () => {
    const material = {
      ...withGrams(201),
      materials: [{ ...miniaturesIndustry.materials[0], standardPriceCentsPerKg: 333 }],
    };
    const materialMonth = simulateMonth(21, "schedule-true", material);
    expect(
      varianceNetUnits(materialMonth, "Raw inventory receipt rounding", "materialPriceVariance"),
    ).toBeGreaterThan(0);
    expect(varianceNetUnits(materialMonth, "Raw inventory issue rounding", "materialUsageVariance")).toBe(
      1,
    );
    expect(varianceNetUnits(materialMonth, "WIP material rounding", "materialUsageVariance")).not.toBe(0);
    expectRoundingTrueUp(
      materialMonth,
      "Raw inventory receipt rounding",
      "rawInventory",
      "materialPriceVariance",
    );
    expectRoundingTrueUp(
      materialMonth,
      "Raw inventory issue rounding",
      "rawInventory",
      "materialUsageVariance",
    );
    expectRoundingTrueUp(materialMonth, "WIP material rounding", "wipInventory", "materialUsageVariance");

    const payrollIndustry = withLaborRate(2001);
    const payrollMonth = simulateMonth(21, "scrap-overtime", {
      ...payrollIndustry,
      standards: { ...payrollIndustry.standards, overtimeRateCentsPerHour: 3002 },
    });
    const payrollRound = payrollMonth.ledger.journals
      .filter((journal) => journal.memo === "Pay payroll" && journal.lines.length > 2)
      .flatMap((journal) => journal.lines)
      .filter((line) => line.account === "laborRateVariance");
    expect(payrollRound.length).toBeGreaterThan(0);
    expect(payrollRound.reduce((sum, line) => sum + line.debitUnits - line.creditUnits, 0)).not.toBe(0);

    const vohMonth = simulateMonth(21, "scrap-overtime", withVariableOh(801));
    const vohRound = vohMonth.ledger.journals
      .filter((journal) => journal.memo === "Variable overhead incurred" && journal.lines.length > 2)
      .flatMap((journal) => journal.lines)
      .filter((line) => line.account === "variableOhSpendingVariance");
    expect(vohRound.length).toBeGreaterThan(0);
    expect(vohRound.reduce((sum, line) => sum + line.debitUnits - line.creditUnits, 0)).not.toBe(0);

    const example = simulateMonth(21, "schedule-true", withMaterialPrice(333));
    expect(example.monthClose?.pnl.cogsStandardCents).toBe(1_847_880);
    expect(example.monthClose?.pnl.grossMarginCents).toBe(3_493_150);
    expect(example.monthClose?.pnl.operatingProfitCents).toBe(3_293_150);
    expectVisiblePnlAddsUp(example);
  });

  it("adds up the P&L lines that the debug readout shows", () => {
    const seeds = [1, 11, 21, 42] as const;
    const prices = [400, 333, 401, 1] as const;
    for (const seed of seeds) {
      for (const price of prices) {
        for (const strategy of STRATEGIES) {
          expectVisiblePnlAddsUp(simulateMonth(seed, strategy, withMaterialPrice(price)));
        }
      }
    }
    const example = simulateMonth(21, "schedule-true", withMaterialPrice(333));
    expectVisiblePnlAddsUp(example);
  });

  it("matches finished goods to kits on hand when kits remain", () => {
    const month = simulateMonth(21, "greedy-build-ahead");
    expect(month.inventory.finishedKits).toBeGreaterThan(0);
    const card = standardCostCard(month.industry, month.industry.kits[0].id);
    expect(balances(month.ledger).finishedInventory).toBe(
      scaleUnits(card.totalUnits, month.inventory.finishedKits),
    );
  });
});

function assertTiedOut(month: ReturnType<typeof simulateMonth>, label: string): void {
  const close = month.monthClose;
  expect(close, label).not.toBeNull();
  if (!close) {
    return;
  }

  for (const journal of month.ledger.journals) {
    expect(journalImbalance(journal), label).toBe(0);
  }

  const trial = trialBalanceTotals(month.ledger);
  expect(trial.debitUnits, label).toBe(trial.creditUnits);
  expect(() => assertLedgerTies(month), label).not.toThrow();

  const bals = balances(month.ledger);
  expect(unitsToCents(bals.cash), label).toBe(month.cashCents);
  expect(unitsToCents(bals.receivables), label).toBe(remaining(month.receivables));
  expect(unitsToCents(signedBalance("payables", bals.payables)), label).toBe(remaining(month.payables));
  expect(signedBalance("accruedPayroll", bals.accruedPayroll), label).toBe(month.accruedPayrollUnits);
  expect(bals.rawInventory, label).toBe(rawInventoryUnits(month.industry, month.inventory.resinGrams));
  expect(bals.wipInventory, label).toBe(0);
  expect(month.inventory.wipKits, label).toBe(0);
  const card = standardCostCard(month.industry, month.industry.kits[0].id);
  expect(bals.finishedInventory, label).toBe(scaleUnits(card.totalUnits, month.inventory.finishedKits));
  expect(inventoryLedgerCents(month.ledger), label).toBe(close.inventory.closingInventoryCents);
  expect(
    unitsToCents(
      addUnits(
        addUnits(addUnits(addUnits(bals.cash, bals.receivables), bals.rawInventory), bals.wipInventory),
        bals.finishedInventory,
      ),
    ),
    label,
  ).toBeGreaterThan(0);
  expect(close.pnl.operatingProfitCents, label).toBe(
    signedJournalCents("retainedEarnings", journalCentBalances(month.ledger).retainedEarnings),
  );
  expect(close.cashFlow.closingCashCents, label).toBe(month.cashCents);
  expect(close.bridge.cashFromOperationsCents, label).toBe(close.cashFlow.changeCents);

  const inv = close.inventory;
  expect(inv.openingResinGrams + inv.receivedGrams - inv.issuedGrams, label).toBe(inv.closingResinGrams);
  expect(inv.openingWipKits + inv.startedKits - inv.completedKits - inv.scrappedKits, label).toBe(
    inv.closingWipKits,
  );
  expect(inv.openingFinishedKits + inv.completedKits - inv.shippedKits, label).toBe(inv.closingFinishedKits);

  const assets = addUnits(
    addUnits(addUnits(addUnits(bals.cash, bals.receivables), bals.rawInventory), bals.wipInventory),
    bals.finishedInventory,
  );
  const liabilities = addUnits(
    signedBalance("payables", bals.payables),
    signedBalance("accruedPayroll", bals.accruedPayroll),
  );
  const equity = addUnits(
    signedBalance("equity", bals.equity),
    signedBalance("retainedEarnings", bals.retainedEarnings),
  );
  expect(assets, label).toBe(addUnits(liabilities, equity));
}

function remaining(invoices: ReturnType<typeof simulateMonth>["receivables"]): number {
  return invoices.reduce((sum, invoice) => sum + invoice.remainingCents, 0);
}

function cloneIndustry(): IndustryDef {
  return structuredClone(miniaturesIndustry);
}

function withMaterialPrice(price: number): IndustryDef {
  const industry = cloneIndustry();
  return {
    ...industry,
    materials: [{ ...industry.materials[0], standardPriceCentsPerKg: price }],
  };
}

function withPurchasePrice(price: number): IndustryDef {
  const industry = cloneIndustry();
  return {
    ...industry,
    materials: [{ ...industry.materials[0], purchasePriceCentsPerKg: price }],
  };
}

function withLaborRate(rate: number): IndustryDef {
  const industry = cloneIndustry();
  return { ...industry, standards: { ...industry.standards, laborRateCentsPerHour: rate } };
}

function withLaborMinutes(industry: IndustryDef, minutes: number): IndustryDef {
  const kit = industry.kits[0];
  return {
    ...industry,
    kits: [
      {
        ...kit,
        routing: kit.routing.map((step, index) =>
          index === 0 ? { ...step, laborMinutes: minutes } : { ...step, laborMinutes: 0 },
        ),
      },
    ],
  };
}

function withVariableOh(rate: number): IndustryDef {
  const industry = cloneIndustry();
  return { ...industry, standards: { ...industry.standards, variableOhCentsPerLaborHour: rate } };
}

function withGrams(grams: number): IndustryDef {
  const industry = cloneIndustry();
  return {
    ...industry,
    kits: [{ ...industry.kits[0], bom: [{ ...industry.kits[0].bom[0], grams }] }],
  };
}

function withFixedOh(amount: number): IndustryDef {
  const industry = cloneIndustry();
  return { ...industry, standards: { ...industry.standards, monthlyFixedOhCents: amount } };
}

function withCash(cashCents: number): IndustryDef {
  const industry = cloneIndustry();
  return { ...industry, starting: { ...industry.starting, cashCents } };
}

function withWip(wipKits: number): IndustryDef {
  const industry = cloneIndustry();
  return { ...industry, starting: { ...industry.starting, wipKits } };
}

function priceVariance(month: ReturnType<typeof simulateMonth>): number {
  return variance(month, "materialPrice");
}

function variance(month: ReturnType<typeof simulateMonth>, id: string): number {
  return month.monthClose?.pnl.variances.find((line) => line.id === id)?.amountCents ?? 0;
}

function ledgerBeforeMonthCloseAdjustments(month: ReturnType<typeof simulateMonth>) {
  const cut = month.ledger.journals.findIndex((entry) => entry.memo === "Clear labor applied");
  expect(cut).toBeGreaterThan(0);
  return { journals: month.ledger.journals.slice(0, cut), nextJournal: month.ledger.nextJournal };
}

function expectHandComputedVariances(month: ReturnType<typeof simulateMonth>): void {
  const preClose = ledgerBeforeMonthCloseAdjustments(month);
  const preBals = balances(preClose);
  const appliedLabor = appliedUnitsFromConversionJournals(month.ledger, "laborApplied");
  const appliedVoh = appliedUnitsFromConversionJournals(month.ledger, "variableOhApplied");
  const convLabor = conversionResidualUnitsOnLedger(month.ledger, "laborEfficiencyVariance");
  const convVoh = conversionResidualUnitsOnLedger(month.ledger, "variableOhSpendingVariance");
  const actualLabor = subUnits(preBals.laborEfficiencyVariance, convLabor);
  const actualVoh = subUnits(preBals.variableOhSpendingVariance, convVoh);
  const vohSpendUnits = subUnits(actualVoh, month.actuals.vohStandardOnActualUnits);
  const vohAfterClearUnits = subUnits(actualVoh, appliedVoh);
  const vohEffUnits = subUnits(vohAfterClearUnits, vohSpendUnits);

  const expected = {
    laborEfficiency: unitsToCents(subUnits(month.actuals.laborAtStandardRateUnits, appliedLabor)),
    laborRate: unitsToCents(subUnits(actualLabor, month.actuals.laborAtStandardRateUnits)),
    variableOhSpending: unitsToCents(vohSpendUnits),
    variableOhEfficiency: unitsToCents(vohEffUnits),
  };
  const varianceIds = [
    ["laborEfficiency", expected.laborEfficiency],
    ["laborRate", expected.laborRate],
    ["variableOhSpending", expected.variableOhSpending],
    ["variableOhEfficiency", expected.variableOhEfficiency],
  ] as const;
  for (const [id, expectedCents] of varianceIds) {
    const residual = variance(month, id) - expectedCents;
    if (residual === 0) {
      expect(variance(month, id)).toBe(expectedCents);
      continue;
    }
    expect(Math.abs(residual)).toBeLessThanOrEqual(MAX_ROUNDING_RESIDUAL_CENT_DRIFT);
  }
}

function expectRoundingTrueUp(
  month: ReturnType<typeof simulateMonth>,
  memo: string,
  inventoryAccount: AccountId,
  varianceAccount: AccountId,
): void {
  for (const journal of month.ledger.journals.filter((entry) => entry.memo === memo)) {
    const inventoryLine = journal.lines.find((line) => line.account === inventoryAccount);
    const varianceLine = journal.lines.find((line) => line.account === varianceAccount);
    expect(inventoryLine).toBeDefined();
    expect(varianceLine).toBeDefined();
    if (!inventoryLine || !varianceLine) {
      continue;
    }
    if (inventoryLine.debitUnits > 0) {
      expect(varianceLine.creditUnits).toBe(inventoryLine.debitUnits);
      expect(varianceLine.creditUnits - varianceLine.debitUnits).toBe(inventoryLine.debitUnits);
    } else {
      expect(varianceLine.debitUnits).toBe(inventoryLine.creditUnits);
      expect(varianceLine.debitUnits - varianceLine.creditUnits).toBe(inventoryLine.creditUnits);
    }
  }
}

function varianceNetUnits(
  month: ReturnType<typeof simulateMonth>,
  memo: string,
  account: AccountId,
): number {
  return month.ledger.journals
    .filter((journal) => journal.memo === memo)
    .flatMap((journal) => journal.lines)
    .filter((line) => line.account === account)
    .reduce((sum, line) => sum + line.creditUnits - line.debitUnits, 0);
}

function expectVisiblePnlAddsUp(month: ReturnType<typeof simulateMonth>): void {
  const pnl = month.monthClose?.pnl;
  expect(pnl).toBeDefined();
  if (!pnl) {
    return;
  }
  const card = standardCostCard(month.industry, month.industry.kits[0].id);
  expect(pnl.cogsStandardCents).toBe(unitsToCents(scaleUnits(card.totalUnits, month.actuals.shippedKits)));
  const visibleVariances = pnl.variances.reduce((sum, line) => sum + line.amountCents, 0);
  expect(pnl.revenueCents - pnl.cogsStandardCents - visibleVariances).toBe(pnl.grossMarginCents);
  expect(pnl.grossMarginCents - pnl.operatingExpenseCents).toBe(pnl.operatingProfitCents);
}
