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
import { signedBalance } from "../src/sim/ledger";
import { laborUnits, unitsToCents } from "../src/sim/money";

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
          unitsToCents(month.actuals.shippedKits * card.totalUnits),
        );
        expectVisiblePnlAddsUp(month);
      }
    }
  });

  it("keeps kit-cost rounding in labor efficiency", () => {
    const industry = withLaborMinutes(withLaborRate(1667), 7);
    const month = simulateMonth(21, "schedule-true", industry);
    const card = standardCostCard(industry, industry.kits[0].id);
    const applied = month.actuals.goodKits * card.laborUnits;
    const exact = laborUnits(month.actuals.goodKits * card.laborMinutes, 1667);
    expect(applied).not.toBe(exact);
    const standardOnActual = month.actuals.laborAtStandardRateUnits;
    expect(variance(month, "laborEfficiency")).toBe(unitsToCents(standardOnActual - applied));
    expectVisiblePnlAddsUp(month);
  });

  it("routes each rounding piece to the variance it came from", () => {
    const material = {
      ...withGrams(201),
      materials: [{ ...miniaturesIndustry.materials[0], standardPriceCentsPerKg: 333 }],
    };
    const materialMonth = simulateMonth(21, "schedule-true", material);
    expect(accountsForMemo(materialMonth, "Raw inventory receipt rounding")).toContain("materialPriceVariance");
    expect(accountsForMemo(materialMonth, "Raw inventory issue rounding")).toContain("materialUsageVariance");
    expect(accountsForMemo(materialMonth, "WIP material rounding")).toContain("materialUsageVariance");

    const payrollIndustry = withLaborRate(2001);
    const payrollMonth = simulateMonth(21, "scrap-overtime", {
      ...payrollIndustry,
      standards: { ...payrollIndustry.standards, overtimeRateCentsPerHour: 3002 },
    });
    expect(accountsForMemo(payrollMonth, "Pay payroll")).toContain("laborRateVariance");

    const vohMonth = simulateMonth(21, "scrap-overtime", withVariableOh(801));
    expect(
      vohMonth.ledger.journals.some(
        (journal) =>
          journal.memo === "Variable overhead incurred" &&
          journal.lines.length > 2 &&
          journal.lines.some((line) => line.account === "variableOhSpendingVariance"),
      ),
    ).toBe(true);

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
    expect(balances(month.ledger).finishedInventory).toBe(month.inventory.finishedKits * card.totalUnits);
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
  expect(bals.finishedInventory, label).toBe(month.inventory.finishedKits * card.totalUnits);
  expect(inventoryLedgerCents(month.ledger), label).toBe(close.inventory.closingInventoryCents);
  expect(unitsToCents(bals.cash + bals.receivables + bals.rawInventory + bals.wipInventory + bals.finishedInventory), label).toBeGreaterThan(0);
  expect(close.pnl.operatingProfitCents, label).toBe(
    unitsToCents(signedBalance("retainedEarnings", bals.retainedEarnings)),
  );
  expect(close.cashFlow.closingCashCents, label).toBe(month.cashCents);
  expect(close.bridge.cashFromOperationsCents, label).toBe(close.cashFlow.changeCents);

  const inv = close.inventory;
  expect(inv.openingResinGrams + inv.receivedGrams - inv.issuedGrams, label).toBe(inv.closingResinGrams);
  expect(inv.openingWipKits + inv.startedKits - inv.completedKits - inv.scrappedKits, label).toBe(
    inv.closingWipKits,
  );
  expect(inv.openingFinishedKits + inv.completedKits - inv.shippedKits, label).toBe(inv.closingFinishedKits);

  const assets = bals.cash + bals.receivables + bals.rawInventory + bals.wipInventory + bals.finishedInventory;
  const liabilities =
    signedBalance("payables", bals.payables) + signedBalance("accruedPayroll", bals.accruedPayroll);
  const equity =
    signedBalance("equity", bals.equity) + signedBalance("retainedEarnings", bals.retainedEarnings);
  expect(assets, label).toBe(liabilities + equity);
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

function accountsForMemo(month: ReturnType<typeof simulateMonth>, memo: string): string[] {
  return month.ledger.journals
    .filter((journal) => journal.memo === memo)
    .flatMap((journal) => journal.lines.map((line) => line.account));
}

function expectVisiblePnlAddsUp(month: ReturnType<typeof simulateMonth>): void {
  const pnl = month.monthClose?.pnl;
  expect(pnl).toBeDefined();
  if (!pnl) {
    return;
  }
  const card = standardCostCard(month.industry, month.industry.kits[0].id);
  expect(pnl.cogsStandardCents).toBe(unitsToCents(month.actuals.shippedKits * card.totalUnits));
  const visibleVariances = pnl.variances.reduce((sum, line) => sum + line.amountCents, 0);
  expect(pnl.revenueCents - pnl.cogsStandardCents - visibleVariances).toBe(pnl.grossMarginCents);
  expect(pnl.grossMarginCents - pnl.operatingExpenseCents).toBe(pnl.operatingProfitCents);
}
