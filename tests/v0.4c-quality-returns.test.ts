import { describe, expect, it } from "vitest";
import {
  advanceDay,
  assertLedgerTies,
  balances,
  createSim,
  setQualityReturnsResponse,
  setScrapBias,
  simulateMonth,
  standardCostCard,
} from "../src/sim";
import { kitById } from "../src/sim/costing";
import { signedBalance } from "../src/sim/ledger";
import { debit, post, credit } from "../src/sim/ledger";
import { asCents, centsToUnits, scaleUnits, subUnits } from "../src/sim/money";
import type { QualityReturnsResponseId } from "../src/sim/qualityReturns";
import { processQualityDay, reworkShareFromPlan } from "../src/sim/qualityReturns";
import { patchKitQty } from "../src/sim/kitInventory";
import { TROOPER_KIT_ID } from "../src/sim/secondKit";

function runMonthWithQuality(
  seed: number,
  response: QualityReturnsResponseId,
  extra?: Parameters<typeof simulateMonth>[3],
) {
  return simulateMonth(seed, "schedule-true", undefined, {
    autoEventDefaults: true,
    packagingResponseOverride: "outsource-pack",
    secondKitResponseOverride: "decline-premium",
    qualityReturnsResponseOverride: response,
    ...extra,
  });
}

function daysToWeekStart(weekIndex: number): number {
  return weekIndex * 5;
}

describe("v0.4c quality returns", () => {
  it("arrives at week 4 start with the second kit", () => {
    let state = createSim(14, "schedule-true");
    for (let i = 0; i < daysToWeekStart(3); i += 1) {
      expect(state.qualityReturns.arrived).toBe(false);
      state = advanceDay(state);
    }
    expect(state.clock.weekIndex).toBe(3);
    expect(state.qualityReturns.arrived).toBe(true);
    expect(
      state.log.some((e) => e.kind === "event-arrival" && e.detail.includes("limbs")),
    ).toBe(true);
  });

  it("logs response switches when changed mid-month", () => {
    let state = createSim(8, "schedule-true");
    for (let i = 0; i < daysToWeekStart(3); i += 1) {
      state = advanceDay(state);
    }
    expect(state.clock.dayIndex).toBe(0);
    state = setQualityReturnsResponse(state, "rework-loop");
    state = setQualityReturnsResponse(state, "scrap-fast");
    expect(
      state.log.some(
        (e) => e.kind === "event-response-switch" && e.detail.includes("rework-loop"),
      ),
    ).toBe(true);
  });

  for (const response of ["rework-loop", "scrap-fast", "slow-inspect"] as const) {
    it(`runs ${response} end-to-end with ledger ties`, () => {
      const state = runMonthWithQuality(21, response);
      expect(state.monthClose).not.toBeNull();
      assertLedgerTies(state);
      expect(state.qualityReturns.response).toBe(response);
    });
  }

  it("routes returns to rework or scrap with visible queues", () => {
    const rework = runMonthWithQuality(21, "rework-loop");
    const scrap = runMonthWithQuality(21, "scrap-fast");
    expect(rework.actuals.reworkKits + rework.actuals.qcScrapKits).toBeGreaterThan(0);
    expect(rework.actuals.reworkKits).toBeGreaterThan(scrap.actuals.reworkKits);
    expect(scrap.actuals.qcScrapKits).toBeGreaterThan(rework.actuals.qcScrapKits);
    expect(
      rework.log.some((e) => e.kind === "quality-route-rework" || e.kind === "quality-route-scrap"),
    ).toBe(true);
  });

  it("shifts rework share when the floor biases rework vs scrap", () => {
    let state = runMonthWithQuality(4, "rework-loop");
    const high = reworkShareFromPlan(state);
    state = setScrapBias(state, 0.2);
    const low = reworkShareFromPlan(state);
    expect(low).toBeLessThan(high);
  });

  it("keeps golden headless month unchanged without event overrides", () => {
    const month = simulateMonth(21, "schedule-true");
    const close = month.monthClose;
    expect(close).not.toBeNull();
    expect(month.actuals.shippedKits).toBe(1800);
    expect(month.cashCents).toBe(2_376_000);
    expect(close?.pnl.operatingProfitCents).toBe(3_268_240);
    assertLedgerTies(month);
  });

  function stateWithQualityResponse(seed: number, response: QualityReturnsResponseId) {
    let state = createSim(seed, "schedule-true", undefined, { applyHeadlessStrategyCrew: true });
    for (let i = 0; i < daysToWeekStart(3); i += 1) {
      state = advanceDay(state);
    }
    state = setQualityReturnsResponse(state, response);
    return state;
  }

  it("posts sales return credits on arrival with returned goods inventory", () => {
    const qty = 50;
    let state = stateWithQualityResponse(2, "rework-loop");
    state = {
      ...state,
      qualityReturns: { ...state.qualityReturns, pendingReturnArrivals: qty },
    };
    state = processQualityDay(state);
    assertLedgerTies(state);
    const card = standardCostCard(state.industry, TROOPER_KIT_ID);
    const sellUnits = centsToUnits(asCents(qty * kitById(state.industry, TROOPER_KIT_ID).sellPriceCents));
    const returnEntry = state.ledger.journals.find((j) => j.memo === "Customer sales return");
    expect(returnEntry).toBeDefined();
    expect(signedBalance("salesReturns", balances(state.ledger).salesReturns)).toBe(sellUnits);
    const inRework = state.inventory.kits[TROOPER_KIT_ID]?.rework ?? 0;
    expect(inRework).toBeGreaterThan(0);
    expect(balances(state.ledger).returnedGoodsInventory).toBe(
      scaleUnits(card.totalUnits, inRework),
    );
  });

  it("puts scrap loss in qualityScrapLoss without further COGS credit", () => {
    const qty = 2;
    let state = stateWithQualityResponse(2, "scrap-fast");
    state = setScrapBias(state, 0.25);
    state = {
      ...state,
      qualityReturns: { ...state.qualityReturns, pendingReturnArrivals: qty },
    };
    state = processQualityDay(state);
    assertLedgerTies(state);
    const bals = balances(state.ledger);
    const card = standardCostCard(state.industry, TROOPER_KIT_ID);
    const scrapJournals = state.ledger.journals.filter((j) => j.memo === "Scrap returned kits");
    expect(scrapJournals.length).toBeGreaterThan(0);
    expect(scrapJournals.every((j) => !j.lines.some((l) => l.account === "cogs"))).toBe(true);
    expect(signedBalance("qualityScrapLoss", bals.qualityScrapLoss)).toBe(
      scaleUnits(card.totalUnits, qty),
    );
    expect(bals.returnedGoodsInventory).toBe(0);
  });

  it("nets sell price once across return arrival and a later re-ship", () => {
    const qty = 1;
    const trooper = kitById(createSim(5).industry, TROOPER_KIT_ID);
    const sellCents = asCents(qty * trooper.sellPriceCents);
    const sellUnits = centsToUnits(sellCents);
    const card = standardCostCard(createSim(5).industry, TROOPER_KIT_ID);
    const cogsUnits = scaleUnits(card.totalUnits, qty);
    let state = createSim(5, "schedule-true");
    state = {
      ...state,
      receivables: [
        {
          id: "ar-open",
          dueDay: 30,
          amountCents: sellCents,
          remainingCents: sellCents,
        },
      ],
      qualityReturns: {
        arrived: true,
        response: "rework-loop",
        hintSeen: true,
        pendingReturnArrivals: qty,
      },
    };
    const kitsAfterShip = patchKitQty(state.inventory.kits, TROOPER_KIT_ID, {
      finished: (state.inventory.kits[TROOPER_KIT_ID]?.finished ?? 0) - qty,
    });
    state = {
      ...state,
      inventory: {
        ...state.inventory,
        finishedKits: state.inventory.finishedKits - qty,
        kits: kitsAfterShip,
      },
      ledger: post(state.ledger, 1, "Ship and sell", "ship", [
        debit("receivables", sellUnits),
        credit("revenue", sellUnits),
        debit("cogs", cogsUnits),
        credit("finishedInventory", cogsUnits),
      ]),
    };
    state = processQualityDay(state);
    assertLedgerTies(state);
    state = processQualityDay(state);
    assertLedgerTies(state);
    const kitsBeforeResale = patchKitQty(state.inventory.kits, TROOPER_KIT_ID, {
      finished: (state.inventory.kits[TROOPER_KIT_ID]?.finished ?? 0) - qty,
    });
    state = {
      ...state,
      inventory: {
        ...state.inventory,
        finishedKits: state.inventory.finishedKits - qty,
        kits: kitsBeforeResale,
      },
    };
    const day = state.clock.dayNumber;
    const rev = sellUnits;
    const cogs = cogsUnits;
    const resaleCents = sellCents;
    state = {
      ...state,
      receivables: [
        {
          id: "ar-test",
          dueDay: day + 30,
          amountCents: resaleCents,
          remainingCents: resaleCents,
        },
      ],
      ledger: post(state.ledger, day, "Ship and sell", "ship", [
        debit("receivables", rev),
        credit("revenue", rev),
        debit("cogs", cogs),
        credit("finishedInventory", cogs),
      ]),
    };
    const bals = balances(state.ledger);
    const netRevenue = subUnits(
      signedBalance("revenue", bals.revenue),
      signedBalance("salesReturns", bals.salesReturns),
    );
    expect(netRevenue).toBe(sellUnits);
  });
});