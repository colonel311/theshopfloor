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
      { id: "outsourcePack", amountCents: 0 },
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
    // Card: 7 min × 1,667¢/hr × 100 / 60 → 19,448 labor units (194¢/kit). VOH 9,333 units (93¢). FOH 40,000 (400¢).
    // Conversion applied cents from ledger (22 journals):
    //   2× qty 1: labor 194¢, VOH 93¢  |  3× qty 2: labor 389¢, VOH 187¢  |  1× qty 33: 6,418 / 3,080
    //   1× qty 54: 10,502 / 5,040  |  1× qty 97: 18,865 / 9,053  |  1× qty 100: 19,448 / 9,333
    //   2× qty 112: 21,782 / 10,453  |  2× qty 115: 22,365 / 10,733  |  2× qty 116: 22,560 / 10,826
    //   3× qty 117: 22,754 / 10,920  |  4× qty 118: 22,949 / 11,013
    const appliedLaborLineCents = sumAppliedLineCentsFromLedger(month, "trooper", "laborApplied");
    const appliedVohLineCents = sumAppliedLineCentsFromLedger(month, "trooper", "variableOhApplied");
    expect(appliedLaborLineCents).toBe(350_260);
    expect(appliedVohLineCents).toBe(168_089);
    const laborCardCents = 350_258;
    expect(appliedLaborLineCents - laborCardCents).toBe(2);
    // Cross-foot +2¢ on summed line cents vs unitsToCents(card×qty). Clear labor plugs −2¢ on labor efficiency.
    // Two 1-kit packs post −1¢ conversion plugs each → conversion labor plug −2¢.
    // Labor plug = −2 (conversion) + −2 (clear) = −4¢.
    // Pure LE = unitsToCents(46,676,000 − 35,025,848) = 116,502¢. LE = 116,502 − 4 = 116,498¢.
    const conversionLaborPlugCents = -2;
    const clearLaborPlugCents = -2;
    const laborPlugCents = conversionLaborPlugCents + clearLaborPlugCents;
    const laborRoundedPostings = 23;
    expect(Math.abs(laborPlugCents) * 2).toBeLessThanOrEqual(laborRoundedPostings);
    expect(variance(month, "laborEfficiency")).toBe(116_502 + laborPlugCents);
    expect(variance(month, "laborEfficiency")).toBe(116_498);

    // VOH: 1,801 × 9,333 = 16,808,733 units → 168,087¢. Ledger line-cent sum 168,089¢ (+2). Clear plugs −2¢.
    const vohCardCents = 168_087;
    expect(appliedVohLineCents - vohCardCents).toBe(2);
    const vohPlugCents = -2;
    const vohRoundedPostings = 43;
    expect(Math.abs(vohPlugCents) * 2).toBeLessThanOrEqual(vohRoundedPostings);
    expect(variance(month, "variableOhSpending")).toBe(0 + vohPlugCents);
    expect(variance(month, "variableOhSpending")).toBe(-2);
    // VOH efficiency pure = unitsToCents(22,400,000 − 16,808,733) = unitsToCents(5,591,267) = 55,912.67¢ → 55,913¢. No plug.
    expect(variance(month, "variableOhEfficiency")).toBe(55_913);
    // Absorbed units: 1,801×8,000 material, 1,801×19,448 labor, 1,801×9,333 VOH, 1,801×40,000 FOH.
    // Absorbed cents: unitsToCents of those totals → 144,080 / 350,258 / 168,087 / 720,400.
    expectAbsorbedEqualsCardQty(month, "trooper", {
      packedKits: 1801,
      materialUnits: 8_000,
      laborUnits: 19_448,
      variableOhUnits: 9_333,
      fixedOhUnits: 40_000,
      materialUnitsTotal: 14_408_000,
      laborUnitsTotal: 35_025_848,
      vohUnitsTotal: 16_808_733,
      fohUnitsTotal: 72_040_000,
      materialCents: 144_080,
      laborCents: 350_258,
      laborAppliedLineCents: 350_260,
      vohCents: 168_087,
      vohAppliedLineCents: 168_089,
      fohCents: 720_400,
    });
    expectVisiblePnlAddsUp(month);
  });

  it("matches hand-computed variances for 1667 labor rate and overtime payroll", () => {
    const industry = withLaborMinutes(withLaborRate(1667), 7);
    const month = simulateMonth(21, "scrap-overtime", {
      ...industry,
      standards: { ...industry.standards, overtimeRateCentsPerHour: 3002 },
    });
    expect(month.actuals.goodKits).toBe(1806);
    const appliedLaborLineCents = sumAppliedLineCentsFromLedger(month, "trooper", "laborApplied");
    expect(appliedLaborLineCents).toBe(351_228);
    const laborCardCents = 351_231;
    expect(appliedLaborLineCents - laborCardCents).toBe(-3);
    // Five 1-kit conversions × −1¢ = conversion labor plug −5¢.
    // Cross-foot 351,228 − 351,231 = −3¢; Clear labor appendIncurred +3¢ on labor efficiency.
    // Daily Labor incurred line cents sum 448,049¢; payroll cash 448,043¢ → +6¢ (not +7¢: the extra 1¢ is cash
    // unitsToCents round-trip vs summed day cents, counted once through payroll not twice).
    // Labor plug = −5 + 3 + 6 = +4¢. Pure LE 35,958¢ → displayed 35,962¢.
    const conversionLaborPlugCents = -5;
    const clearLaborPlugCents = 3;
    const payrollLaborRoundingCents = 448_049 - month.actuals.payrollCents;
    expect(payrollLaborRoundingCents).toBe(6);
    const laborPlugCents = conversionLaborPlugCents + clearLaborPlugCents + payrollLaborRoundingCents;
    expect(laborPlugCents).toBe(4);
    const laborRoundedPostings = 22 + 20 + 4 + 1;
    expect(Math.abs(laborPlugCents) * 2).toBeLessThanOrEqual(laborRoundedPostings);
    expect(variance(month, "laborEfficiency")).toBe(35_958 + laborPlugCents);
    expect(variance(month, "laborEfficiency")).toBe(35_962);
    expect(variance(month, "laborRate")).toBe(60_854);
    // VOH applied 1,806 × 9,333 = 16,855,398 → 168,553.98¢ → 168,554¢. Line-cent sum also 168,554. Close VOH plug 0.
    // Actual VOH cash 185,819¢. Standard on actual 18,581,339 units → 185,813¢. Pure spending = 6¢. VOH plug 0.
    const vohPlugCents = 0;
    expect(Math.abs(vohPlugCents) * 2).toBeLessThanOrEqual(22 + 20 + 1);
    expect(variance(month, "variableOhSpending")).toBe(6 + vohPlugCents);
    // Pure VOH efficiency = unitsToCents(18,581,339 − 16,855,398) = unitsToCents(1,725,941) = 17,259.41¢ → 17,259¢. No plug.
    expect(variance(month, "variableOhEfficiency")).toBe(17_259);
    // 1,806×8,000=14,448,000 material (144,480¢); labor 35,123,088 (351,231¢); VOH 16,855,398 (168,554¢); FOH 72,240,000 (722,400¢).
    expectAbsorbedEqualsCardQty(month, "trooper", {
      packedKits: 1806,
      materialUnits: 8_000,
      laborUnits: 19_448,
      variableOhUnits: 9_333,
      fixedOhUnits: 40_000,
      materialUnitsTotal: 14_448_000,
      laborUnitsTotal: 35_123_088,
      vohUnitsTotal: 16_855_398,
      fohUnitsTotal: 72_240_000,
      materialCents: 144_480,
      laborCents: 351_231,
      laborAppliedLineCents: 351_228,
      vohCents: 168_554,
      fohCents: 722_400,
    });
    expectVisiblePnlAddsUp(month);
  });

  it("matches hand-computed variances when captains are produced", () => {
    const month = simulateMonth(21, "schedule-true", undefined, {
      autoEventDefaults: true,
      packagingResponseOverride: "outsource-pack",
      secondKitResponseOverride: "long-runs",
    });
    expect(month.ledger.journals.some((j) => j.memo === "Apply conversion captain")).toBe(true);
    // Trooper card at $20/hr: 12 min × 2,000 × 100 / 60 = 40,000 labor units (400¢). VOH 12 × 800 × 100 / 60 = 16,000 (160¢).
    // Captain: 15 min → 50,000 labor (500¢), VOH 20,000 (200¢). Material trooper 8,000 (80¢), captain 11,200 (112¢). FOH 40,000 (400¢).
    // Packed kits: 1,576 trooper + 144 captain = 1,720. Six rework kits return to FG without a second conversion. goodKits 1,726.
    // Labor absorbed 1,576×40,000 + 144×50,000 = 63,040,000 + 7,200,000 = 70,240,000 units = 702,400¢.
    // Standard on actual 90,280,000 units = 902,800¢ (rework 84 min posts separately).
    // Pure LE = unitsToCents(90,280,000 − 70,240,000) = 200,400¢. Whole-cent cards: conversion drift 0, close cross-foot 0. Labor plug 0.
    const laborPlugCents = 0;
    expect(Math.abs(laborPlugCents) * 2).toBeLessThanOrEqual(19 + 1);
    expect(variance(month, "laborEfficiency")).toBe(200_400 + laborPlugCents);
    // Rework labor 84 min × 2,000 / 60 = 2,800¢, sitting in rate because laborAtStandardRate excludes rework minutes.
    expect(variance(month, "laborRate")).toBe(2_800);
    // VOH absorbed 1,576×16,000 + 144×20,000 = 28,096,000 units = 280,960¢. Standard on actual 36,112,000 = 361,120¢.
    // Pure VOH efficiency = 361,120 − 280,960 = 80,160¢. VOH spending plug 0.
    const vohPlugCents = 0;
    expect(variance(month, "variableOhSpending")).toBe(0 + vohPlugCents);
    expect(variance(month, "variableOhEfficiency")).toBe(80_160);
    expectAbsorbedEqualsCardQty(month, "trooper", {
      packedKits: 1576,
      materialUnits: 8_000,
      laborUnits: 40_000,
      variableOhUnits: 16_000,
      fixedOhUnits: 40_000,
      materialUnitsTotal: 12_608_000,
      laborUnitsTotal: 63_040_000,
      vohUnitsTotal: 25_216_000,
      fohUnitsTotal: 63_040_000,
      materialCents: 126_080,
      laborCents: 630_400,
      vohCents: 252_160,
      fohCents: 630_400,
    });
    expectAbsorbedEqualsCardQty(month, "captain", {
      packedKits: 144,
      materialUnits: 11_200,
      laborUnits: 50_000,
      variableOhUnits: 20_000,
      fixedOhUnits: 40_000,
      materialUnitsTotal: 1_612_800,
      laborUnitsTotal: 7_200_000,
      vohUnitsTotal: 2_880_000,
      fohUnitsTotal: 5_760_000,
      materialCents: 16_128,
      laborCents: 72_000,
      vohCents: 28_800,
      fohCents: 57_600,
    });
  });

  it("matches hand-computed variances when rework completes kits", () => {
    const month = simulateMonth(21, "schedule-true", undefined, {
      autoEventDefaults: true,
      packagingResponseOverride: "outsource-pack",
      secondKitResponseOverride: "decline-premium",
      qualityReturnsResponseOverride: "rework-loop",
    });
    expect(month.actuals.reworkKits).toBe(10);
    // Packed 1,734 trooper kits; 10 rework kits return to FG without a second conversion. goodKits 1,744.
    // Card 12 min at $20/hr: labor 40,000 (400¢), VOH 16,000 (160¢), FOH 40,000 (400¢), material 8,000 (80¢).
    // Labor absorbed 1,734 × 40,000 = 69,360,000 units = 693,600¢.
    // Standard on actual 88,000,000 units = 880,000¢. Pure LE = 880,000 − 693,600 = 186,400¢. Labor plug 0.
    expect(month.actuals.goodKits).toBe(1744);
    const laborPlugCents = 0;
    expect(Math.abs(laborPlugCents) * 2).toBeLessThanOrEqual(19 + 1);
    expect(variance(month, "laborEfficiency")).toBe(186_400 + laborPlugCents);
    // Rework labor 140 min × 2,000 × 100 / 60 = 466,666.6… → 466,667 units → 4,666.67¢ → 4,667¢.
    expect(variance(month, "laborRate")).toBe(4_667);
    // VOH absorbed 1,734 × 16,000 = 27,744,000 = 277,440¢. Standard on actual 35,200,000 = 352,000¢.
    // Pure VOH efficiency = 352,000 − 277,440 = 74,560¢. VOH plug 0.
    expect(variance(month, "variableOhSpending")).toBe(0);
    expect(variance(month, "variableOhEfficiency")).toBe(74_560);
    // 1,734×8,000=13,872,000 material (138,720¢); labor 69,360,000 (693,600¢); VOH 27,744,000 (277,440¢); FOH 69,360,000 (693,600¢).
    expectAbsorbedEqualsCardQty(month, "trooper", {
      packedKits: 1734,
      materialUnits: 8_000,
      laborUnits: 40_000,
      variableOhUnits: 16_000,
      fixedOhUnits: 40_000,
      materialUnitsTotal: 13_872_000,
      laborUnitsTotal: 69_360_000,
      vohUnitsTotal: 27_744_000,
      fohUnitsTotal: 69_360_000,
      materialCents: 138_720,
      laborCents: 693_600,
      vohCents: 277_440,
      fohCents: 693_600,
    });
  });

  it("keeps Apply conversion tight at card × qty with incurred-only cent plugs for 1667", () => {
    const industry = withLaborMinutes(withLaborRate(1667), 7);
    const month = simulateMonth(21, "schedule-true", industry);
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
    // 1,801 × 19,448 = 35,025,848 labor units.
    expect(laborApplied).toBe(35_025_848);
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

  it("places outsource pack fees on conversion variance with ledger-tied P&L", () => {
    const month = simulateMonth(21, "schedule-true", undefined, {
      autoEventDefaults: true,
      packagingResponseOverride: "outsource-pack",
    });
    const pnl = month.monthClose?.pnl;
    expect(pnl).toBeDefined();
    if (!pnl) {
      return;
    }
    const packLines = packagingJournalLines(month);
    expect(packLines.length).toBeGreaterThan(0);

    const feeCents = journalNetCentsOnAccount(packLines, "outsourcePackVariance");
    expect(feeCents).toBeGreaterThan(0);
    expect(journalNetCentsOnAccount(packLines, "otherOperatingExpense")).toBe(0);
    for (const line of packLines) {
      expect(INVENTORY_ACCOUNTS_FOR_PACK_FEE).not.toContain(line.account);
      expect(["rentExpense", "otherOperatingExpense", "qualityScrapLoss"]).not.toContain(line.account);
    }

    expect(variance(month, "outsourcePack")).toBe(feeCents);
    expect(month.actuals.packagingFeeCents).toBe(feeCents);

    const nonCloseLines = nonClosingJournalLines(month);
    const opexLines = nonClosingLinesExcludingPackFeeJournals(month);
    const ledgerOpexCents = ledgerOperatingExpenseCents(opexLines);
    const packJournalIdSet = packagingJournalIds(month);
    const otherOpexJournalIds = new Set(
      month.ledger.journals
        .filter(
          (journal) =>
            !isPnlClosingJournal(journal) &&
            journal.lines.some((line) => line.account === "otherOperatingExpense"),
        )
        .map((journal) => journal.id),
    );
    for (const id of packJournalIdSet) {
      expect(otherOpexJournalIds.has(id)).toBe(false);
    }
    expect(pnl.operatingExpenseCents).toBe(ledgerOpexCents);

    const otherVarianceCentsFromLedger = ledgerOtherVarianceCents(nonCloseLines);
    const otherVarianceCentsFromPnl = pnl.variances
      .filter((line) => line.id !== "outsourcePack")
      .reduce((sum, line) => sum + line.amountCents, 0);
    expect(otherVarianceCentsFromLedger).toBe(otherVarianceCentsFromPnl);

    const revenueCents = ledgerRevenueNetCents(nonCloseLines);
    const cogsStandardCents = ledgerSignedCentsOnLines(nonCloseLines, "cogs");
    expect(pnl.revenueCents).toBe(revenueCents);
    expect(pnl.cogsStandardCents).toBe(cogsStandardCents);
    expect(pnl.grossMarginCents).toBe(
      revenueCents - cogsStandardCents - otherVarianceCentsFromLedger - feeCents,
    );
    expect(pnl.operatingProfitCents).toBe(
      revenueCents - cogsStandardCents - otherVarianceCentsFromLedger - feeCents - ledgerOpexCents,
    );
    expect(unitsToCents(signedBalance("retainedEarnings", balances(month.ledger).retainedEarnings))).toBe(
      pnl.operatingProfitCents,
    );

    assertTiedOut(month, "seed 21 outsource-pack");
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

const OUTSOURCE_PACK_FEE_MEMO = "Outsourced retail packaging";

const INVENTORY_ACCOUNTS_FOR_PACK_FEE = [
  "rawInventory",
  "wipInventory",
  "finishedInventory",
  "returnedGoodsInventory",
] as const satisfies readonly AccountId[];

function packagingJournalLines(month: ReturnType<typeof simulateMonth>) {
  return month.ledger.journals
    .filter((journal) => journal.memo === OUTSOURCE_PACK_FEE_MEMO)
    .flatMap((journal) => journal.lines);
}

function journalNetCentsOnAccount(
  lines: readonly { readonly account: AccountId; readonly debitUnits: Units; readonly creditUnits: Units }[],
  account: AccountId,
): number {
  return lines.reduce((sum, line) => {
    if (line.account !== account) {
      return sum;
    }
    return sum + unitsToCents(line.debitUnits) - unitsToCents(line.creditUnits);
  }, 0);
}

const OPEX_LEDGER_ACCOUNTS = [
  "rentExpense",
  "otherOperatingExpense",
  "severanceExpense",
  "qualityScrapLoss",
] as const;

const VARIANCE_LEDGER_ACCOUNTS_EX_OUTSOURCE_PACK = [
  "materialPriceVariance",
  "materialUsageVariance",
  "laborRateVariance",
  "laborEfficiencyVariance",
  "variableOhSpendingVariance",
  "variableOhEfficiencyVariance",
  "fixedOhSpendingVariance",
  "fixedOhVolumeVariance",
] as const satisfies readonly AccountId[];

/** Journals posted after `pnlFromLedger` in `closeMonth`; omit them from pre-close P&L ledger sums. */
function isPnlClosingJournal(journal: { readonly memo: string }): boolean {
  return (
    journal.memo === "Close variances to COGS" || journal.memo === "Close profit to retained earnings"
  );
}

function ledgerSignedCentsOnLines(
  lines: readonly { readonly account: AccountId; readonly debitUnits: Units; readonly creditUnits: Units }[],
  account: AccountId,
): number {
  return signedJournalCents(account, journalNetCentsOnAccount(lines, account));
}

function nonClosingJournalLines(month: ReturnType<typeof simulateMonth>) {
  return month.ledger.journals
    .filter((journal) => !isPnlClosingJournal(journal))
    .flatMap((journal) => journal.lines);
}

function packagingJournalIds(month: ReturnType<typeof simulateMonth>): Set<string> {
  return new Set(
    month.ledger.journals
      .filter((journal) => journal.memo === OUTSOURCE_PACK_FEE_MEMO)
      .map((journal) => journal.id),
  );
}

function nonClosingLinesExcludingPackFeeJournals(month: ReturnType<typeof simulateMonth>) {
  return month.ledger.journals
    .filter(
      (journal) => !isPnlClosingJournal(journal) && journal.memo !== OUTSOURCE_PACK_FEE_MEMO,
    )
    .flatMap((journal) => journal.lines);
}

function ledgerOperatingExpenseCents(
  lines: readonly { readonly account: AccountId; readonly debitUnits: Units; readonly creditUnits: Units }[],
): number {
  return OPEX_LEDGER_ACCOUNTS.reduce(
    (sum, account) => sum + ledgerSignedCentsOnLines(lines, account),
    0,
  );
}

function ledgerOtherVarianceCents(
  lines: readonly { readonly account: AccountId; readonly debitUnits: Units; readonly creditUnits: Units }[],
): number {
  return VARIANCE_LEDGER_ACCOUNTS_EX_OUTSOURCE_PACK.reduce(
    (sum, account) => sum + ledgerSignedCentsOnLines(lines, account),
    0,
  );
}

function ledgerRevenueNetCents(
  lines: readonly { readonly account: AccountId; readonly debitUnits: Units; readonly creditUnits: Units }[],
): number {
  return (
    ledgerSignedCentsOnLines(lines, "revenue") - ledgerSignedCentsOnLines(lines, "salesReturns")
  );
}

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

function sumAppliedLineCentsFromLedger(
  month: ReturnType<typeof simulateMonth>,
  kitId: string,
  account: "laborApplied" | "variableOhApplied" | "fixedOhAbsorbed",
): number {
  let cents = 0;
  for (const journal of month.ledger.journals) {
    if (!journal.memo.startsWith(`Apply conversion ${kitId}`)) {
      continue;
    }
    const line = journal.lines.find((item) => item.account === account);
    if (!line) {
      continue;
    }
    cents += unitsToCents(line.creditUnits) - unitsToCents(line.debitUnits);
  }
  return cents;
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

function expectAbsorbedEqualsCardQty(
  month: ReturnType<typeof simulateMonth>,
  kitId: string,
  expected: {
    packedKits: number;
    materialUnits: number;
    laborUnits: number;
    variableOhUnits: number;
    fixedOhUnits: number;
    materialUnitsTotal: number;
    laborUnitsTotal: number;
    vohUnitsTotal: number;
    fohUnitsTotal: number;
    materialCents: number;
    laborCents: number;
    laborAppliedLineCents?: number;
    vohCents: number;
    vohAppliedLineCents?: number;
    fohCents: number;
  },
): void {
  expect(expected.laborUnits * expected.packedKits).toBe(expected.laborUnitsTotal);
  expect(expected.variableOhUnits * expected.packedKits).toBe(expected.vohUnitsTotal);
  expect(expected.fixedOhUnits * expected.packedKits).toBe(expected.fohUnitsTotal);
  expect(expected.materialUnits * expected.packedKits).toBe(expected.materialUnitsTotal);
  expect(appliedDriverUnitsFromConversions(month, kitId, "laborApplied")).toBe(expected.laborUnitsTotal);
  expect(appliedDriverUnitsFromConversions(month, kitId, "variableOhApplied")).toBe(expected.vohUnitsTotal);
  expect(appliedDriverUnitsFromConversions(month, kitId, "fixedOhAbsorbed")).toBe(expected.fohUnitsTotal);
  expect(unitsToCents(asUnits(expected.laborUnitsTotal))).toBe(expected.laborCents);
  expect(unitsToCents(asUnits(expected.vohUnitsTotal))).toBe(expected.vohCents);
  expect(unitsToCents(asUnits(expected.fohUnitsTotal))).toBe(expected.fohCents);
  const laborLineCents = expected.laborAppliedLineCents ?? expected.laborCents;
  const vohLineCents = expected.vohAppliedLineCents ?? expected.vohCents;
  expect(sumAppliedLineCentsFromLedger(month, kitId, "laborApplied")).toBe(laborLineCents);
  expect(sumAppliedLineCentsFromLedger(month, kitId, "variableOhApplied")).toBe(vohLineCents);
  expect(sumAppliedLineCentsFromLedger(month, kitId, "fixedOhAbsorbed")).toBe(expected.fohCents);
  expect(unitsToCents(appliedDriverUnitsFromConversions(month, kitId, "laborApplied"))).toBe(
    expected.laborCents,
  );
  expect(unitsToCents(appliedDriverUnitsFromConversions(month, kitId, "variableOhApplied"))).toBe(
    expected.vohCents,
  );
  expect(unitsToCents(appliedDriverUnitsFromConversions(month, kitId, "fixedOhAbsorbed"))).toBe(
    expected.fohCents,
  );

  let conversionWip = 0;
  let finished = 0;
  for (const journal of month.ledger.journals) {
    if (journal.memo === `Apply conversion ${kitId}`) {
      conversionWip += journal.lines.find((line) => line.account === "wipInventory")?.debitUnits ?? 0;
    }
    if (journal.memo === `Complete FG ${kitId}`) {
      finished += journal.lines.find((line) => line.account === "finishedInventory")?.debitUnits ?? 0;
    }
  }
  const materialUnitsFromLedger = finished - conversionWip;
  expect(materialUnitsFromLedger).toBe(expected.materialUnitsTotal);
  expect(unitsToCents(asUnits(materialUnitsFromLedger))).toBe(expected.materialCents);
  expect(unitsToCents(asUnits(expected.materialUnitsTotal))).toBe(expected.materialCents);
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
