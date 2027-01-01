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
import { conversionVohSpendingRoundingSignedCents } from "../src/sim/conversionPosting";
import {
  journalCentBalances,
  journalCentDrift,
  ROUNDING_RESIDUAL_ACCOUNTS,
  signedBalance,
  signedJournalCents,
} from "../src/sim/ledger";
import type { AccountId } from "../src/sim/types";
import {
  addUnits,
  asUnits,
  materialUnits,
  scaleUnits,
  subUnits,
  unitsToCents,
  type Units,
} from "../src/sim/money";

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

  it("matches labor and VOH efficiency to standard on actual minus card × good kits (1667 / 7 min)", () => {
    const industry = withLaborMinutes(withLaborRate(1667), 7);
    const month = simulateMonth(21, "schedule-true", industry);
    const card = standardCostCard(industry, industry.kits[0].id);
    const appliedVoh = scaleUnits(card.variableOhUnits, month.actuals.goodKits);
    // Standard on actual pay minus card × 1,801 good kits → $1,165.02 after incurred-only conversion and close cross-foot ($0.02 each).
    expect(variance(month, "laborEfficiency")).toBe(116_498);
    expect(variance(month, "variableOhEfficiency")).toBe(
      unitsToCents(subUnits(month.actuals.vohStandardOnActualUnits, appliedVoh)) +
        conversionVohSpendingRoundingSignedCents(month.ledger),
    );
    expectVisiblePnlAddsUp(month);
  });

  it("matches hand-computed variances for 1667 labor rate and overtime payroll", () => {
    const industry = withLaborMinutes(withLaborRate(1667), 7);
    const month = simulateMonth(21, "scrap-overtime", {
      ...industry,
      standards: { ...industry.standards, overtimeRateCentsPerHour: 3002 },
    });
    const card = standardCostCard(industry, industry.kits[0].id);
    const goodKits = 1806;
    expect(month.actuals.goodKits).toBe(goodKits);
    expect(appliedDriverUnitsFromConversions(month, "trooper", "laborApplied")).toBe(
      scaleUnits(card.laborUnits, goodKits),
    );
    expect(appliedDriverUnitsFromConversions(month, "trooper", "variableOhApplied")).toBe(
      scaleUnits(card.variableOhUnits, goodKits),
    );
    expect(appliedDriverUnitsFromConversions(month, "trooper", "fixedOhAbsorbed")).toBe(
      scaleUnits(card.fixedOhUnits, goodKits),
    );
    // 7 min × $16.67/hr on actual minutes for 1,806 good kits vs trooper card labor × 1,806 → $359.62 efficiency (2c conversion rounding on incurred).
    expect(variance(month, "laborEfficiency")).toBe(35_962);
    // OT payroll actual dollars minus standard on actual → $608.54 rate.
    expect(variance(month, "laborRate")).toBe(60_854);
    // VOH spending $0.06 and efficiency $172.59 at this OT mix.
    expect(variance(month, "variableOhSpending")).toBe(6);
    expect(variance(month, "variableOhEfficiency")).toBe(17_259);
    expectVisiblePnlAddsUp(month);
  });

  it("matches hand-computed variances when captains are produced", () => {
    const month = simulateMonth(21, "schedule-true", undefined, {
      autoEventDefaults: true,
      packagingResponseOverride: "outsource-pack",
      secondKitResponseOverride: "long-runs",
    });
    expect(month.ledger.journals.some((j) => j.memo === "Apply conversion captain")).toBe(true);
    const trooperCard = standardCostCard(month.industry, "trooper");
    const captainCard = standardCostCard(month.industry, "captain");
    const trooperGood = 1576;
    const captainGood = 144;
    expect(appliedDriverUnitsFromConversions(month, "trooper", "laborApplied")).toBe(
      scaleUnits(trooperCard.laborUnits, trooperGood),
    );
    expect(appliedDriverUnitsFromConversions(month, "captain", "laborApplied")).toBe(
      scaleUnits(captainCard.laborUnits, captainGood),
    );
    expect(appliedDriverUnitsFromConversions(month, "trooper", "variableOhApplied")).toBe(
      scaleUnits(trooperCard.variableOhUnits, trooperGood),
    );
    expect(appliedDriverUnitsFromConversions(month, "captain", "variableOhApplied")).toBe(
      scaleUnits(captainCard.variableOhUnits, captainGood),
    );
    expect(appliedDriverUnitsFromConversions(month, "trooper", "fixedOhAbsorbed")).toBe(
      scaleUnits(trooperCard.fixedOhUnits, trooperGood),
    );
    expect(appliedDriverUnitsFromConversions(month, "captain", "fixedOhAbsorbed")).toBe(
      scaleUnits(captainCard.fixedOhUnits, captainGood),
    );
    // Labor efficiency $2,004.00; labor rate $28.00; VOH spending $0; VOH efficiency $801.60 — seed 21, 1,576 trooper + 144 captain good kits.
    expect(variance(month, "laborEfficiency")).toBe(200_400);
    expect(variance(month, "laborRate")).toBe(2_800);
    expect(variance(month, "variableOhSpending")).toBe(0);
    expect(variance(month, "variableOhEfficiency")).toBe(80_160);
  });

  it("matches hand-computed variances when rework completes kits", () => {
    const month = simulateMonth(21, "schedule-true", undefined, {
      autoEventDefaults: true,
      packagingResponseOverride: "outsource-pack",
      secondKitResponseOverride: "decline-premium",
      qualityReturnsResponseOverride: "rework-loop",
    });
    expect(month.actuals.reworkKits).toBeGreaterThan(0);
    // Floor good 1,744 trooper kits; labor efficiency $1,864.00; labor rate $46.67; VOH efficiency $745.60.
    expect(month.actuals.goodKits).toBe(1744);
    expect(variance(month, "laborEfficiency")).toBe(186_400);
    expect(variance(month, "laborRate")).toBe(4_667);
    expect(variance(month, "variableOhSpending")).toBe(0);
    expect(variance(month, "variableOhEfficiency")).toBe(74_560);
  });

  it("keeps Apply conversion tight at card × qty with incurred-only cent plugs for 1667", () => {
    const industry = withLaborMinutes(withLaborRate(1667), 7);
    const month = simulateMonth(21, "schedule-true", industry);
    const card = standardCostCard(industry, industry.kits[0].id);
    const conversions = month.ledger.journals.filter((journal) => journal.memo.startsWith("Apply conversion"));
    for (const journal of conversions) {
      expect(journalCentDrift(journal)).toBe(0);
      for (const account of ["laborApplied", "variableOhApplied", "fixedOhAbsorbed"] as const) {
        expect(journal.lines.filter((line) => line.account === account)).toHaveLength(1);
      }
      for (const line of journal.lines) {
        if (!ROUNDING_RESIDUAL_ACCOUNTS.includes(line.account)) {
          continue;
        }
        expect(
          ["laborEfficiencyVariance", "variableOhSpendingVariance", "fixedOhControl"],
          journal.memo,
        ).toContain(line.account);
      }
    }
    expect(
      month.ledger.journals.some((journal) =>
        journal.memo.startsWith("Apply conversion trooper") &&
        journal.lines.some((line) => line.account === "laborEfficiencyVariance"),
      ),
    ).toBe(true);
    let laborApplied = asUnits(0);
    for (const journal of conversions) {
      const line = journal.lines.find((item) => item.account === "laborApplied");
      laborApplied = addUnits(laborApplied, line?.creditUnits ?? asUnits(0));
    }
    expect(laborApplied).toBe(scaleUnits(card.laborUnits, month.actuals.goodKits));
    expect(
      month.ledger.journals.some(
        (journal) =>
          journal.memo === "Labor applied cent foot" ||
          journal.memo === "Variable overhead applied cent foot",
      ),
    ).toBe(false);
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
      .filter((line) => line.account === "laborEfficiencyVariance");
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

function appliedDriverUnitsFromConversions(
  month: ReturnType<typeof simulateMonth>,
  kitId: string,
  account: AccountId,
): Units {
  let total = asUnits(0);
  for (const journal of month.ledger.journals) {
    if (!journal.memo.startsWith(`Apply conversion ${kitId}`)) {
      continue;
    }
    const line = journal.lines.find((item) => item.account === account);
    if (line) {
      total = addUnits(total, line.creditUnits);
    }
  }
  return total;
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
