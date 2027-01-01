import {
  qualityReturnRateFromShip,
  qualityReturnsBaseReworkShare,
  qualityReturnsCrisisEvent,
  qualityReturnsRateMultiplier,
  qualityReworkCapacityPerDay,
  qualityReworkMinutesPerKit,
  type QualityReturnsResponseId,
} from "../data/events";
import { log } from "./actors";
import { kitById, standardCostCard } from "./costing";
import { patchKitQty, totalReturnKits, totalReworkKits, type KitInventory } from "./kitInventory";
import { credit, debit, post } from "./ledger";
import { addUnits, asCents, centsToUnits, laborUnits, scaleUnits, subCents, type Cents } from "./money";
import { setPendingCrewAtMold } from "./player";
import { assertWeekPlanEditable } from "./weekPlan";
import { TROOPER_KIT_ID } from "./secondKit";
import type { SimState } from "./types";

export type { QualityReturnsResponseId };

export function qualityReturnsActive(state: SimState): boolean {
  return state.qualityReturns.arrived && state.qualityReturns.response !== null;
}

export function qualityReturnsArrived(state: SimState): boolean {
  return state.qualityReturns.arrived;
}

/** Rework share for returns queue; scrap share is 1 - this. Player scrapBias shifts toward scrap. */
export function reworkShareFromPlan(state: SimState): number {
  const response = state.qualityReturns.response;
  if (!response) {
    return 0.5;
  }
  const base = qualityReturnsBaseReworkShare[response];
  const shifted = base - state.weekPlan.scrapBias;
  return Math.min(0.95, Math.max(0.05, shifted));
}

export function returnRateFromShip(state: SimState): number {
  const response = state.qualityReturns.response;
  if (!response) {
    return 0;
  }
  return qualityReturnRateFromShip * qualityReturnsRateMultiplier[response];
}

export function defaultQualityReturnsResponse(strategy: SimState["strategy"]): QualityReturnsResponseId {
  if (strategy === "scrap-overtime") {
    return "scrap-fast";
  }
  if (strategy === "greedy-build-ahead") {
    return "slow-inspect";
  }
  return "rework-loop";
}

export function setQualityReturnsResponse(
  state: SimState,
  responseId: QualityReturnsResponseId,
): SimState {
  assertWeekPlanEditable(state);
  const prior = state.qualityReturns.response;
  let next: SimState = {
    ...state,
    qualityReturns: {
      ...state.qualityReturns,
      response: responseId,
      hintSeen: true,
    },
  };
  if (responseId === "rework-loop") {
    next = setPendingCrewAtMold(next, Math.max(1, next.crew.atMold - 1));
  }
  const def = qualityReturnsCrisisEvent.responses.find((item) => item.id === responseId);
  const detail = def?.summary ?? responseId;
  const cause = state.actors.find((a) => a.id === "customers")?.lastDecisionId ?? null;
  if (prior === null) {
    next = log(next, "customers", "event-response", cause, detail);
  } else if (prior !== responseId) {
    next = log(
      next,
      "customers",
      "event-response-switch",
      cause,
      `Switched from ${prior} to ${responseId}: ${detail}`,
    );
  }
  return next;
}

export function shouldShowQualityReturnsPanel(state: SimState): boolean {
  return state.qualityReturns.arrived;
}

/** After ship day: schedule trooper returns arriving next production day. */
export function scheduleReturnsFromShipment(state: SimState, shippedTroopers: number): SimState {
  if (!qualityReturnsActive(state) || shippedTroopers <= 0) {
    return state;
  }
  const arrivals = Math.round(shippedTroopers * returnRateFromShip(state));
  if (arrivals <= 0) {
    return state;
  }
  return {
    ...state,
    qualityReturns: {
      ...state.qualityReturns,
      pendingReturnArrivals: state.qualityReturns.pendingReturnArrivals + arrivals,
    },
  };
}

export function flushPendingReturnArrivals(state: SimState): SimState {
  return receivePendingReturns(state);
}

function reduceReceivables(state: SimState, amountCents: Cents): SimState {
  let remaining = amountCents;
  const receivables = state.receivables.map((invoice) => {
    if (remaining <= asCents(0)) {
      return invoice;
    }
    const take =
      remaining <= invoice.remainingCents ? remaining : invoice.remainingCents;
    remaining = subCents(remaining, take);
    return { ...invoice, remainingCents: subCents(invoice.remainingCents, take) };
  });
  return { ...state, receivables };
}

function receivePendingReturns(state: SimState): SimState {
  const pending = state.qualityReturns.pendingReturnArrivals;
  if (pending <= 0) {
    return state;
  }
  const kitId = TROOPER_KIT_ID;
  const trooper = kitById(state.industry, kitId);
  const card = standardCostCard(state.industry, kitId);
  const sellCents = asCents(pending * trooper.sellPriceCents);
  const sellUnits = centsToUnits(sellCents);
  const standardUnits = scaleUnits(card.totalUnits, pending);
  const day = state.clock.dayNumber;
  const kitsInv = patchKitQty(state.inventory.kits, kitId, {
    returns: (state.inventory.kits[kitId]?.returns ?? 0) + pending,
  });
  let ledger = post(state.ledger, day, "Customer sales return", "quality-return", [
    debit("salesReturns", sellUnits),
    credit("receivables", sellUnits),
    debit("returnedGoodsInventory", standardUnits),
    credit("cogs", standardUnits),
  ]);
  let next: SimState = {
    ...state,
    qualityReturns: { ...state.qualityReturns, pendingReturnArrivals: 0 },
    inventory: { ...state.inventory, kits: kitsInv },
    ledger,
    actuals: {
      ...state.actuals,
      returnKits: state.actuals.returnKits + pending,
    },
  };
  next = reduceReceivables(next, sellCents);
  next = log(
    next,
    "floor",
    "quality-return",
    next.actors.find((a) => a.id === "customers")?.lastDecisionId ?? null,
    `${pending} kits returned to QC`,
  );
  return next;
}

function routeReturnsQueue(state: SimState): SimState {
  const kitId = TROOPER_KIT_ID;
  const queued = state.inventory.kits[kitId]?.returns ?? 0;
  if (!qualityReturnsActive(state) || queued <= 0) {
    return state;
  }
  const reworkShare = reworkShareFromPlan(state);
  const toRework = Math.min(queued, Math.round(queued * reworkShare));
  const toScrap = queued - toRework;
  let next = state;
  if (toScrap > 0) {
    next = scrapReturns(next, kitId, toScrap);
  }
  if (toRework > 0) {
    const kitsInv = patchKitQty(next.inventory.kits, kitId, {
      returns: (next.inventory.kits[kitId]?.returns ?? 0) - toRework,
      rework: (next.inventory.kits[kitId]?.rework ?? 0) + toRework,
    });
    next = {
      ...next,
      inventory: { ...next.inventory, kits: kitsInv },
    };
    next = log(
      next,
      "floor",
      "quality-route-rework",
      lastCustomerCause(next),
      `Routed ${toRework} kits to rework`,
    );
  }
  return next;
}

function scrapReturns(state: SimState, kitId: string, qty: number): SimState {
  const card = standardCostCard(state.industry, kitId);
  const standardUnits = scaleUnits(card.totalUnits, qty);
  const day = state.clock.dayNumber;
  const kitsInv = patchKitQty(state.inventory.kits, kitId, {
    returns: Math.max(0, (state.inventory.kits[kitId]?.returns ?? 0) - qty),
  });
  const ledger = post(state.ledger, day, "Scrap returned kits", "quality-scrap", [
    debit("qualityScrapLoss", standardUnits),
    credit("returnedGoodsInventory", standardUnits),
  ]);
  let next: SimState = {
    ...state,
    inventory: { ...state.inventory, kits: kitsInv },
    ledger,
    actuals: {
      ...state.actuals,
      scrapKits: state.actuals.scrapKits + qty,
      qcScrapKits: state.actuals.qcScrapKits + qty,
    },
  };
  next = log(
    next,
    "floor",
    "quality-route-scrap",
    lastCustomerCause(next),
    `Scrapped ${qty} returned kits`,
  );
  return next;
}

function processReworkLoop(state: SimState): SimState {
  const kitId = TROOPER_KIT_ID;
  const inRework = state.inventory.kits[kitId]?.rework ?? 0;
  if (!qualityReturnsActive(state) || inRework <= 0) {
    return state;
  }
  const capacity = qualityReworkCapacityPerDay;
  const completed = Math.min(inRework, capacity);
  if (completed <= 0) {
    return state;
  }
  const card = standardCostCard(state.industry, kitId);
  const reworkMinutes = completed * qualityReworkMinutesPerKit;
  const payroll = laborUnits(reworkMinutes, state.industry.standards.laborRateCentsPerHour);
  const standardUnits = scaleUnits(card.totalUnits, completed);
  const day = state.clock.dayNumber;
  let ledger = state.ledger;
  if (payroll > 0) {
    ledger = post(ledger, day, "Rework labor incurred", "quality-rework", [
      debit("laborEfficiencyVariance", payroll),
      credit("accruedPayroll", payroll),
    ]);
  }
  ledger = post(ledger, day, "Rework to finished goods", "quality-rework", [
    debit("finishedInventory", standardUnits),
    credit("returnedGoodsInventory", standardUnits),
  ]);
  const packedLabor = scaleUnits(card.laborUnits, completed);
  const packedVoh = scaleUnits(card.variableOhUnits, completed);
  const packedFoh = scaleUnits(card.fixedOhUnits, completed);
  ledger = post(ledger, day, `Apply conversion ${kitId}`, "quality-rework", [
    credit("laborApplied", packedLabor),
    debit("laborEfficiencyVariance", packedLabor),
    credit("variableOhApplied", packedVoh),
    debit("variableOhSpendingVariance", packedVoh),
    credit("fixedOhAbsorbed", packedFoh),
    debit("fixedOhVolumeVariance", packedFoh),
  ]);
  const kitsInv = patchKitQty(state.inventory.kits, kitId, {
    rework: inRework - completed,
    finished: (state.inventory.kits[kitId]?.finished ?? 0) + completed,
  });
  let next: SimState = {
    ...state,
    inventory: {
      ...state.inventory,
      finishedKits: state.inventory.finishedKits + completed,
      kits: kitsInv,
    },
    accruedPayrollUnits: addUnits(state.accruedPayrollUnits, payroll),
    ledger,
    actuals: {
      ...state.actuals,
      reworkKits: state.actuals.reworkKits + completed,
      laborMinutesRework: state.actuals.laborMinutesRework + reworkMinutes,
      goodKits: state.actuals.goodKits + completed,
    },
  };
  next = log(
    next,
    "floor",
    "quality-rework-complete",
    lastCustomerCause(next),
    `Reworked ${completed} kits to finished`,
  );
  return next;
}

export function processQualityDay(state: SimState): SimState {
  if (!qualityReturnsArrived(state)) {
    return state;
  }
  let next = receivePendingReturns(state);
  next = routeReturnsQueue(next);
  next = processReworkLoop(next);
  return next;
}

export function routingSnapshot(kitsInv: KitInventory): {
  readonly returnsQueue: number;
  readonly reworkLoop: number;
} {
  return {
    returnsQueue: totalReturnKits(kitsInv),
    reworkLoop: totalReworkKits(kitsInv),
  };
}

function lastCustomerCause(state: SimState): string | null {
  return state.actors.find((item) => item.id === "customers")?.lastDecisionId ?? null;
}