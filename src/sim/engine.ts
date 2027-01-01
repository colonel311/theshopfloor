import { miniaturesIndustry, type ActorId, type IndustryDef } from "../data/miniatures";
import { log, runWeeklyActors } from "./actors";
import {
  inlinePackMoldLaborMultiplierFor,
  inlinePackScrapAdder,
  moldCapacityMultiplier,
  packLaborEnforced,
  packLaborMinutesPerKit,
  packLaborMinutesPool,
  postOutsourcePackFee,
  processWeekStartEvents,
  type SimCreateOptions,
} from "./events";
import { kitInventoryFromLegacy, patchKitQty, totalFinishedKits, totalWipKits } from "./kitInventory";
import {
  processQualityDay,
  qualityReturnsActive,
  scheduleReturnsFromShipment,
} from "./qualityReturns";
import {
  adjustedShipDue,
  advanceRunPlan,
  captainShipTarget,
  CAPTAIN_KIT_ID,
  initRunPlan,
  kitCountForChangeover,
  TROOPER_KIT_ID,
} from "./secondKit";
import {
  accumulateStandardLabor,
  kitById,
  laborMinutesPerKit,
  purchasePriceCentsPerKg,
  rawInventoryUnits,
  resinGramsPerKit,
  standardCostCard,
} from "./costing";
import {
  balances,
  credit,
  debit,
  emptyLedger,
  centPreservingLegs,
  assertRoundingResidualAccount,
  journalCentBalances,
  journalCentDrift,
  post,
  signedJournalCents,
} from "./ledger";
import {
  addCents,
  addUnits,
  asCents,
  asUnits,
  centsToUnits,
  laborUnits,
  materialUnits,
  scaleUnits,
  negateUnits,
  subCents,
  subUnits,
  unitsToCents,
  type Units,
} from "./money";
import { createRng, nextFloat } from "./rng";
import {
  crewAvailability,
  draftPendingCrewFromCommitted,
  effectiveCrewAvailability,
  strategyHeadlessAtMold,
  unassignedCrew,
  commitPendingCrewAtRunWeek,
  commitPendingOvertimeAtRunWeek,
  emptyPendingCrewPlan,
  emptyPendingOvertimePlan,
  processWeekEndOvertime,
  weeklyOvertimeMinutes,
} from "./player";
import { changeoverMinutes, closeWeek, weekDue } from "./schedule";
import { deriveStarvation } from "./starvation";
import {
  assertLedgerTies,
  bridgeFromLedger,
  cashFlowFromLedger,
  inventoryLedgerCents,
  inventoryRollforwardFromLedger,
  pnlFromLedger,
} from "./statements";
import { buildDayTimeline, type ProduceDayTimelineInputs } from "./dayTimeline";
import type {
  AccountId,
  Invoice,
  JournalLine,
  PeriodActuals,
  ProductionLimiter,
  SimDayDiagnostic,
  SimState,
  StrategyId,
  WeekPlan,
} from "./types";

const ACTORS: readonly ActorId[] = [
  "sales",
  "purchasing",
  "finance",
  "maintenance",
  "hr",
  "customers",
  "suppliers",
  "board",
];

export function createSim(
  seed = 1,
  strategy: StrategyId = "schedule-true",
  industry: IndustryDef = miniaturesIndustry,
  options: SimCreateOptions = {},
): SimState {
  if (industry.starting.wipKits !== 0) {
    throw new Error("Opening WIP is not modeled");
  }
  const card = standardCostCard(industry, industry.kits[0].id);
  const resinUnits = rawInventoryUnits(industry, industry.starting.resinGrams);
  const finishedUnits = scaleUnits(card.totalUnits, industry.starting.finishedKits);
  const cashUnits = centsToUnits(asCents(industry.starting.cashCents));
  const equity = addUnits(addUnits(cashUnits, resinUnits), finishedUnits);
  let ledger = emptyLedger();
  ledger = post(ledger, 0, "Opening balances", "open", [
    debit("cash", cashUnits),
    debit("rawInventory", resinUnits),
    debit("finishedInventory", finishedUnits),
    credit("equity", equity),
  ]);

  const schedule = [...industry.monthScheduleKits];
  const due = weekDue(schedule[0] ?? 0, 0);
  const openingInventory = inventoryLedgerCents(ledger);

  const state: SimState = {
    industry,
    seed,
    randomness: "rolled",
    dayDiagnostics: [],
    lastDayTimeline: null,
    rng: createRng(seed),
    clock: { monthIndex: 0, weekIndex: 0, dayIndex: 0, dayNumber: 1 },
    strategy,
    weekPlan: planFor(strategy, due, industry.starting.finishedKits),
    schedule,
    backlog: 0,
    weekMade: 0,
    weekShipped: 0,
    weekDue: due,
    inventory: {
      resinGrams: industry.starting.resinGrams,
      wipKits: 0,
      finishedKits: industry.starting.finishedKits,
      kits: kitInventoryFromLegacy(
        industry,
        0,
        industry.starting.finishedKits,
        industry.kits[0].id,
      ),
    },
    crew: unassignedCrew(industry.crewHeadcount),
    applyHeadlessStrategyCrew: options.applyHeadlessStrategyCrew ?? false,
    machine: { wear: 0, currentKitId: industry.kits[0].id },
    cashCents: asCents(industry.starting.cashCents),
    receivables: [],
    payables: [],
    accruedPayrollUnits: asUnits(0),
    inbound: [],
    actors: ACTORS.map((id) => ({ id, lastDecisionId: null })),
    log: [],
    nextEvent: 1,
    starvation: deriveStarvation(industry, industry.starting.cashCents),
    ledger,
    actuals: emptyActuals(),
    opening: {
      cashCents: asCents(industry.starting.cashCents),
      receivablesCents: asCents(0),
      payablesCents: asCents(0),
      accruedPayrollUnits: asUnits(0),
      inventoryCents: openingInventory,
      resinGrams: industry.starting.resinGrams,
      wipKits: 0,
      finishedKits: industry.starting.finishedKits,
    },
    weekResults: [],
    monthClose: null,
    finished: false,
    playerOverridesMakeTarget: false,
    playerOverridesOvertime: false,
    playerOverridesRefill: false,
    playerMaintenanceDefer: false,
    overtimeCommittedWeeksRemaining: 0,
    overtimeCommittedMinutesPerWeek: 0,
    pendingOvertime: emptyPendingOvertimePlan(),
    pendingCrew: emptyPendingCrewPlan(),
    consecutiveOvertimeCommits: 0,
    consecutiveOvertimeWeeks: 0,
    weekResinOrderPlaced: false,
    weekScrapAtStart: 0,
    packaging: { arrived: false, response: null, hintSeen: false },
    secondKit: { arrived: false, response: null, hintSeen: false },
    qualityReturns: {
      arrived: false,
      response: null,
      hintSeen: false,
      pendingReturnArrivals: 0,
    },
    productionRun: {
      kitId: industry.kits[0].id,
      nextKitId: industry.kits[0].id,
      batchRemaining: 9999,
    },
    autoEventDefaults: options.autoEventDefaults ?? false,
    packagingResponseOverride: options.packagingResponseOverride ?? null,
    secondKitResponseOverride: options.secondKitResponseOverride ?? null,
    qualityReturnsResponseOverride: options.qualityReturnsResponseOverride ?? null,
  };
  return startWeek(state);
}

export function simulateMonth(
  seed = 1,
  strategy: StrategyId = "schedule-true",
  industry: IndustryDef = miniaturesIndustry,
  options: SimCreateOptions = {},
): SimState {
  let state = createSim(seed, strategy, industry, {
    ...options,
    applyHeadlessStrategyCrew: options.applyHeadlessStrategyCrew ?? true,
  });
  const days = industry.calendar.weeksPerMonth * industry.calendar.daysPerWeek;
  for (let i = 0; i < days; i += 1) {
    state = advanceDay(state);
  }
  return state;
}

export function advanceDay(state: SimState): SimState {
  if (state.finished) {
    return state;
  }
  let next = state;
  if (next.clock.dayIndex === 0) {
    next = commitPendingCrewAtRunWeek(next);
    if (next.pendingOvertime.weeks > 0) {
      next = commitPendingOvertimeAtRunWeek(next);
    }
  }
  if (next.clock.dayIndex === 0 && !next.weekResinOrderPlaced) {
    next = placeResinOrder(next, next.starvation.deliveryFillRate);
    next = { ...next, weekResinOrderPlaced: true };
  }
  next = receiveDeliveries(next);
  next = processQualityDay(next);
  next = produceDay(next);
  next = collectReceivables(next);
  if (next.clock.dayIndex === next.industry.calendar.daysPerWeek - 1) {
    next = shipDay(next);
    next = payWeek(next);
    next = finishWeek(next);
  }
  const lastDay =
    next.clock.weekIndex === next.industry.calendar.weeksPerMonth - 1 &&
    next.clock.dayIndex === next.industry.calendar.daysPerWeek - 1;
  if (lastDay) {
    return closeMonth(next);
  }
  next = { ...next, starvation: deriveStarvation(next.industry, next.cashCents) };
  return startNextDay(next);
}

export function planFor(strategy: StrategyId, dueKits: number, finishedKits: number): WeekPlan {
  const refill = 0;
  if (strategy === "greedy-build-ahead") {
    return {
      makeTarget: "capacity",
      overtimeMinutes: 0,
      pace: 1,
      scrapBias: 0,
      materialRefillGrams: refill,
      batchKits: 9999,
      runOrder: "trooper-first",
    };
  }
  if (strategy === "scrap-overtime") {
    return {
      makeTarget: Math.max(0, dueKits - finishedKits),
      overtimeMinutes: 120,
      pace: 1.2,
      scrapBias: 0.12,
      materialRefillGrams: refill,
      batchKits: 9999,
      runOrder: "trooper-first",
    };
  }
  return {
    makeTarget: Math.max(0, dueKits - finishedKits),
    overtimeMinutes: 0,
    pace: 1,
    scrapBias: 0,
    materialRefillGrams: refill,
    batchKits: 9999,
    runOrder: "trooper-first",
  };
}

function resolvePendingCrewForWeekStart(state: SimState): import("./types").PendingCrewPlan {
  let pending = draftPendingCrewFromCommitted(state);
  if (
    state.applyHeadlessStrategyCrew &&
    state.clock.weekIndex === 0 &&
    !state.crew.assigned &&
    pending.atMold === null
  ) {
    return {
      atMold: strategyHeadlessAtMold(state.strategy, state.crew.headcount),
    };
  }
  return pending;
}

function startWeek(state: SimState): SimState {
  const due = weekDue(state.schedule[state.clock.weekIndex] ?? 0, state.backlog);
  const autoPlan = planFor(state.strategy, due, state.inventory.finishedKits);
  const committedOt = state.overtimeCommittedWeeksRemaining > 0;
  const weekPlan: WeekPlan = {
    ...autoPlan,
    makeTarget: autoPlan.makeTarget,
    overtimeMinutes: committedOt
      ? state.overtimeCommittedMinutesPerWeek
      : state.playerOverridesOvertime
        ? state.weekPlan.overtimeMinutes
        : autoPlan.overtimeMinutes,
    materialRefillGrams: state.playerOverridesRefill
      ? state.weekPlan.materialRefillGrams
      : autoPlan.materialRefillGrams,
  };
  const planned: SimState = {
    ...state,
    weekDue: due,
    weekMade: 0,
    weekShipped: 0,
    pendingOvertime: emptyPendingOvertimePlan(),
    pendingCrew: resolvePendingCrewForWeekStart(state),
    weekPlan,
    weekScrapAtStart: state.actuals.scrapKits,
    crew: {
      ...state.crew,
      availability: state.crew.assigned
        ? crewAvailability(state.crew.atMold, state.crew.atPack, state.crew.headcount)
        : 0,
    },
  };
  const turned = runWeeklyActors(planned);
  const withEvents = processWeekStartEvents({ ...turned.state, weekResinOrderPlaced: false });
  const run = initRunPlan(withEvents);
  return {
    ...withEvents,
    productionRun: run,
    machine: { ...withEvents.machine, currentKitId: run.kitId },
  };
}

function startNextDay(state: SimState): SimState {
  const dayIndex = state.clock.dayIndex + 1;
  const weekRollover = dayIndex >= state.industry.calendar.daysPerWeek;
  const clock = weekRollover
    ? {
        monthIndex: state.clock.monthIndex,
        weekIndex: state.clock.weekIndex + 1,
        dayIndex: 0,
        dayNumber: state.clock.dayNumber + 1,
      }
    : {
        ...state.clock,
        dayIndex,
        dayNumber: state.clock.dayNumber + 1,
      };
  const next = { ...state, clock };
  return weekRollover ? startWeek(next) : next;
}

function placeResinOrder(state: SimState, fillRate: number): SimState {
  const planKit = state.productionRun.kitId;
  const card = standardCostCard(state.industry, planKit);
  const plannedKits =
    state.weekPlan.makeTarget === "capacity"
      ? dailyCapacity(state) * state.industry.calendar.daysPerWeek
      : state.weekPlan.makeTarget;
  const leadCoverKits = Math.ceil(
    (dailyCapacity(state) * state.industry.supplierLeadDays),
  );
  const needGrams =
    Math.ceil((plannedKits + leadCoverKits) * card.resinGrams * 1.08) +
    state.industry.safetyResinGrams +
    state.weekPlan.materialRefillGrams -
    state.inventory.resinGrams -
    inboundGrams(state);
  if (needGrams <= 0) {
    return state;
  }
  const gramsOrdered = needGrams;
  const gramsFilled = Math.floor(gramsOrdered * fillRate);
  const delivery = {
    id: `d${state.clock.dayNumber}`,
    arriveDay: state.clock.dayNumber + state.industry.supplierLeadDays,
    gramsOrdered,
    gramsFilled,
    priceCentsPerKg: purchasePriceCentsPerKg(state.industry.materials[0]),
  };
  const cause = state.actors.find((actor) => actor.id === "purchasing")?.lastDecisionId ?? null;
  const logged = log(
    state,
    "floor",
    fillRate < 1 ? "short-delivery-scheduled" : "delivery-scheduled",
    cause,
    `Resin delivery ${gramsFilled}g of ${gramsOrdered}g on day ${delivery.arriveDay}`,
  );
  return { ...logged, inbound: [...logged.inbound, delivery] };
}

function receiveDeliveries(state: SimState): SimState {
  const due = state.inbound.filter((item) => item.arriveDay === state.clock.dayNumber);
  if (due.length === 0) {
    return state;
  }
  let next = state;
  for (const delivery of due) {
    if (delivery.gramsFilled <= 0) {
      next = log(next, "floor", "short-delivery", lastCause(next, "finance"), "Resin delivery arrived empty");
      continue;
    }
    const actualCents = asCents(Math.round((delivery.gramsFilled * delivery.priceCentsPerKg) / 1000));
    const actualUnits = centsToUnits(actualCents);
    const stdTxnUnits = materialUnits(
      delivery.gramsFilled,
      next.industry.materials[0].standardPriceCentsPerKg,
    );
    const invoice: Invoice = {
      id: `ap${delivery.id}`,
      dueDay: next.clock.dayNumber + next.industry.terms.supplierDays,
      amountCents: asCents(actualCents),
      remainingCents: asCents(actualCents),
    };
    const cause = lastCause(next, "suppliers");
    const nextGrams = next.inventory.resinGrams + delivery.gramsFilled;
    const priceVar = subUnits(actualUnits, stdTxnUnits);
    let ledger = post(next.ledger, next.clock.dayNumber, "Resin receipt", cause ?? delivery.id, [
      debit("rawInventory", stdTxnUnits),
      debit("materialPriceVariance", priceVar),
      credit("payables", actualUnits),
    ]);
    ledger = trueUpRawInventory(
      ledger,
      next.clock.dayNumber,
      next.industry,
      nextGrams,
      "materialPriceVariance",
      "Raw inventory receipt rounding",
    );
    next = {
      ...next,
      inventory: { ...next.inventory, resinGrams: nextGrams },
      payables: [...next.payables, invoice],
      actuals: {
        ...next.actuals,
        resinReceivedGrams: next.actuals.resinReceivedGrams + delivery.gramsFilled,
        resinPurchaseCents: addCents(next.actuals.resinPurchaseCents, actualCents),
        resinStandardReceiptUnits: asUnits(next.actuals.resinStandardReceiptUnits + stdTxnUnits),
      },
      ledger,
    };
    next = log(
      next,
      "floor",
      delivery.gramsFilled < delivery.gramsOrdered ? "short-delivery" : "delivery-received",
      cause,
      `Received ${delivery.gramsFilled}g resin`,
    );
  }
  return {
    ...next,
    inbound: next.inbound.filter((item) => item.arriveDay !== state.clock.dayNumber),
  };
}

function produceDay(state: SimState): SimState {
  const run = state.productionRun;
  const kit = kitById(state.industry, run.kitId);
  const gramsEach = resinGramsPerKit(kit);
  const laborEach = Math.round(
    laborMinutesPerKit(kit) * inlinePackMoldLaborMultiplierFor(state),
  );
  const changeover = changeoverMinutes(
    kitCountForChangeover(state),
    state.machine.currentKitId,
    kit.id,
    state.industry.changeoverMinutes,
  );
  const overtimeMinutes = dailyOvertimeMinutes(state);
  if (weeklyOvertimeMinutes(state) > 0 && !state.starvation.overtimeAllowed) {
    state = log(
      state,
      "floor",
      "overtime-denied",
      lastCause(state, "finance"),
      "Overtime denied by cash guardrail",
    );
  }
  const regularMachine = Math.floor(
    state.industry.calendar.regularMinutesPerDay * effectiveCrewAvailability(state),
  );
  const downtime = maintenanceDowntimeMinutes(state);
  const machineAvailable = Math.max(0, regularMachine + overtimeMinutes - changeover - downtime);
  const cycle = Math.max(1, Math.round(state.industry.cycleMinutes / state.weekPlan.pace));
  const capacity = Math.floor((machineAvailable / cycle) * moldCapacityMultiplier(state));
  const remainingGood =
    state.weekPlan.makeTarget === "capacity"
      ? capacity
      : Math.max(0, state.weekPlan.makeTarget - state.weekMade);
  const scrapRate = Math.min(
    0.6,
    state.industry.baseScrapRate +
      inlinePackScrapAdder(state) +
      (qualityReturnsActive(state) ? 0 : state.weekPlan.scrapBias) +
      state.starvation.scrapAdder +
      Math.max(0, state.weekPlan.pace - 1) * state.industry.paceScrapPerTenth * 10,
  );
  const remainingStarts =
    state.weekPlan.makeTarget === "capacity"
      ? capacity
      : Math.ceil(remainingGood / Math.max(0.05, 1 - scrapRate));
  const maxByResin = Math.floor(state.inventory.resinGrams / gramsEach);
  const starts = Math.max(0, Math.min(capacity, remainingStarts, maxByResin));
  let rng = state.rng;
  let good = 0;
  let scrap = 0;
  if (state.randomness === "expected") {
    scrap = Math.round(starts * scrapRate);
    good = Math.max(0, starts - scrap);
  } else {
    for (let i = 0; i < starts; i += 1) {
      const roll = nextFloat(rng);
      rng = roll.rng;
      if (roll.value < scrapRate) {
        scrap += 1;
      } else {
        good += 1;
      }
    }
  }

  const issuedGrams = starts * gramsEach;
  const scrapGrams = scrap * gramsEach;
  const runMachineMinutes = starts * cycle + changeover;
  const regularRun = Math.min(runMachineMinutes, regularMachine);
  const overtimeRun = Math.max(0, runMachineMinutes - regularMachine);
  const idleMachine = Math.max(0, regularMachine - regularRun);
  const laborRegular = Math.round((regularRun * laborEach) / Math.max(1, state.industry.cycleMinutes));
  const laborOvertime = Math.round((overtimeRun * laborEach) / Math.max(1, state.industry.cycleMinutes));
  const laborIdle = Math.round((idleMachine * laborEach) / Math.max(1, state.industry.cycleMinutes));
  const laborChangeover = Math.round((changeover * laborEach) / Math.max(1, state.industry.cycleMinutes));

  const regularPay = laborUnits(laborRegular, state.industry.standards.laborRateCentsPerHour);
  const overtimePay = laborUnits(laborOvertime, state.industry.standards.overtimeRateCentsPerHour);
  const idlePay = laborUnits(laborIdle, state.industry.standards.laborRateCentsPerHour);
  const changeoverPay = laborUnits(laborChangeover, state.industry.standards.laborRateCentsPerHour);
  const payroll = addUnits(addUnits(addUnits(regularPay, overtimePay), idlePay), changeoverPay);
  const laborMinutes = laborRegular + laborOvertime + laborIdle + laborChangeover;
  const vohUnits = laborUnits(laborMinutes, state.industry.standards.variableOhCentsPerLaborHour);
  const vohCashCents = unitsToCents(vohUnits);
  const vohCashUnits = centsToUnits(vohCashCents);
  const standardLabor = accumulateStandardLabor(state.industry, state.actuals, laborMinutes);

  const remainingGrams = state.inventory.resinGrams - issuedGrams;
  const issuedMaterialUnits = materialUnits(
    issuedGrams,
    state.industry.materials[0].standardPriceCentsPerKg,
  );
  const scrapMaterialUnits = materialUnits(
    scrapGrams,
    state.industry.materials[0].standardPriceCentsPerKg,
  );
  let ledger = state.ledger;
  const day = state.clock.dayNumber;
  if (issuedGrams > 0) {
    ledger = post(ledger, day, "Issue resin", "produce", [
      debit("wipInventory", issuedMaterialUnits),
      credit("rawInventory", issuedMaterialUnits),
    ]);
    ledger = trueUpRawInventory(
      ledger,
      day,
      state.industry,
      remainingGrams,
      "materialUsageVariance",
      "Raw inventory issue rounding",
    );
  }
  if (scrapMaterialUnits > 0) {
    ledger = post(ledger, day, "Scrap resin", "scrap", [
      debit("materialUsageVariance", scrapMaterialUnits),
      credit("wipInventory", scrapMaterialUnits),
    ]);
  }
  if (payroll > 0) {
    ledger = post(ledger, day, "Labor incurred", "labor", [
      debit("laborEfficiencyVariance", payroll),
      credit("accruedPayroll", payroll),
    ]);
  }
  if (vohUnits > 0) {
    ledger = post(ledger, day, "Variable overhead incurred", "voh", [
      debit("variableOhSpendingVariance", vohUnits),
      credit("cash", vohCashUnits),
      debit("variableOhSpendingVariance", subUnits(vohCashUnits, vohUnits)),
    ]);
  }
  const moldedGood = good;
  let kitsInv = state.inventory.kits;
  kitsInv = patchKitQty(kitsInv, kit.id, { wip: (kitsInv[kit.id]?.wip ?? 0) + moldedGood });

  const wipMaterialTarget = wipInventoryUnitsForKits(state.industry, kitsInv);
  const wipMaterialNow = balances(ledger).wipInventory;
  const wipDelta = subUnits(wipMaterialTarget, wipMaterialNow);
  if (wipDelta !== asUnits(0)) {
    ledger = post(ledger, day, "WIP material rounding", "round", [
      debit("wipInventory", wipDelta),
      credit("materialUsageVariance", wipDelta),
    ]);
  }

  let packed = 0;
  let packMinutesLeft = Number.MAX_SAFE_INTEGER;
  const packPool = packLaborEnforced(state) ? packLaborMinutesPool(state) : Number.MAX_SAFE_INTEGER;
  if (packLaborEnforced(state)) {
    packMinutesLeft = packPool;
  }
  let packMinutesNeeded = 0;
  for (const packKit of state.industry.kits) {
    const wipHere = kitsInv[packKit.id]?.wip ?? 0;
    if (wipHere > 0) {
      packMinutesNeeded += wipHere * packLaborMinutesPerKit(state, packKit);
    }
  }

  const packOrder = [...state.industry.kits].sort((a, b) => {
    const aw = kitsInv[a.id]?.wip ?? 0;
    const bw = kitsInv[b.id]?.wip ?? 0;
    return bw - aw;
  });

  for (const packKit of packOrder) {
    const wipHere = kitsInv[packKit.id]?.wip ?? 0;
    if (wipHere <= 0 || packMinutesLeft <= 0) {
      continue;
    }
    const packCard = standardCostCard(state.industry, packKit.id);
    const perKitMin = packLaborMinutesPerKit(state, packKit);
    const cap =
      perKitMin <= 0 ? wipHere : Math.min(wipHere, Math.floor(packMinutesLeft / perKitMin));
    if (cap <= 0) {
      continue;
    }
    packMinutesLeft -= cap * Math.max(1, perKitMin);
    const packedLabor = scaleUnits(packCard.laborUnits, cap);
    const packedVoh = scaleUnits(packCard.variableOhUnits, cap);
    const packedFoh = scaleUnits(packCard.fixedOhUnits, cap);
    const packedTotal = scaleUnits(packCard.totalUnits, cap);
    ledger = post(
      ledger,
      day,
      `Apply conversion ${packKit.id}`,
      "complete",
      conversionJournalLines(packedLabor, packedVoh, packedFoh),
    );
    ledger = post(ledger, day, `Complete FG ${packKit.id}`, "complete", [
      debit("finishedInventory", packedTotal),
      credit("wipInventory", packedTotal),
    ]);
    kitsInv = patchKitQty(kitsInv, packKit.id, {
      wip: wipHere - cap,
      finished: (kitsInv[packKit.id]?.finished ?? 0) + cap,
    });
    packed += cap;
  }

  const wipMaterialAfterPack = wipInventoryUnitsForKits(state.industry, kitsInv);
  const wipLedgerAfterPack = balances(ledger).wipInventory;
  const wipTail = subUnits(wipMaterialAfterPack, wipLedgerAfterPack);
  if (wipTail !== asUnits(0)) {
    ledger = post(ledger, day, "WIP material after pack", "round", [
      debit("wipInventory", wipTail),
      credit("materialUsageVariance", wipTail),
    ]);
  }

  const wipAfter = totalWipKits(kitsInv);
  const finishedTotal = totalFinishedKits(kitsInv);
  const queue = wipAfter + packed;

  const maintenanceDeferred =
    state.playerMaintenanceDefer || state.starvation.maintenanceDeferred;
  const wearDelta = maintenanceDeferred ? 2 : 0;
  const nextRun = advanceRunPlan(state, run, moldedGood);
  let next: SimState = {
    ...state,
    rng,
    inventory: {
      resinGrams: state.inventory.resinGrams - issuedGrams,
      wipKits: wipAfter,
      finishedKits: finishedTotal,
      kits: kitsInv,
    },
    cashCents: subCents(state.cashCents, vohCashCents),
    accruedPayrollUnits: addUnits(state.accruedPayrollUnits, payroll),
    machine: { ...state.machine, wear: state.machine.wear + wearDelta, currentKitId: kit.id },
    productionRun: nextRun,
    weekMade: state.weekMade + packed,
    ledger,
    actuals: {
      ...state.actuals,
      resinIssuedGrams: state.actuals.resinIssuedGrams + issuedGrams,
      resinScrappedGrams: state.actuals.resinScrappedGrams + scrapGrams,
      goodKits: state.actuals.goodKits + packed,
      scrapKits: state.actuals.scrapKits + scrap,
      laborMinutesRegular: state.actuals.laborMinutesRegular + laborRegular,
      laborMinutesOvertime: state.actuals.laborMinutesOvertime + laborOvertime,
      laborMinutesIdle: state.actuals.laborMinutesIdle + laborIdle,
      laborMinutesChangeover: state.actuals.laborMinutesChangeover + laborChangeover,
      laborAtStandardRateUnits: standardLabor.laborAtStandardRateUnits,
      vohStandardOnActualUnits: standardLabor.vohStandardOnActualUnits,
      machineMinutes: state.actuals.machineMinutes + runMachineMinutes,
      variableOhUnits: addUnits(state.actuals.variableOhUnits, vohUnits),
    },
  };
  if (scrap > 0) {
    next = log(next, "floor", "scrap", lastCause(next, "maintenance"), `Scrapped ${scrap} kits`);
  }
  if (changeover > 0) {
    next = log(
      next,
      "floor",
      "changeover",
      lastCause(next, "sales"),
      `Changeover ${changeover}m to ${kit.id}`,
    );
  }
  if (wipAfter > 0 && packed < queue) {
    next = log(
      next,
      "floor",
      "pack-backlog",
      lastCause(next, "customers"),
      `${wipAfter} kits waiting at pack`,
    );
  }
  next = postOutsourcePackFee(next, packed);

  const resinLimited =
    starts > 0 &&
    starts === maxByResin &&
    maxByResin < Math.min(capacity, remainingStarts);
  const bind = Math.min(capacity, remainingStarts, maxByResin);
  const targetLimited =
    state.weekPlan.makeTarget !== "capacity" && starts < bind && bind === remainingStarts;
  const packLimited =
    packLaborEnforced(state) && packMinutesNeeded > packPool;

  const timelineInputs: ProduceDayTimelineInputs = {
    changeover,
    downtime,
    cycle,
    regularMachine,
    overtimeMinutesAllowed: overtimeMinutes,
    overtimeRun,
    starts,
    moldedGood: good,
    scrap,
    packed,
    gramsEach,
    startResinGrams: state.inventory.resinGrams,
    packPool,
    packMinutesNeeded,
    wipAfter,
    capacity,
    maxByResin,
    remainingStarts,
    initialWipKits: state.inventory.wipKits,
    resinLimited,
    targetLimited,
    packLimited,
  };
  const dayTimeline = buildDayTimeline(
    dayTimelineContext(state),
    state.clock.dayIndex,
    timelineInputs,
  );
  next = { ...next, lastDayTimeline: dayTimeline };

  if (state.randomness === "expected") {
    const limitedBy = productionLimiter(state, {
      starts,
      capacity,
      maxByResin,
      remainingStarts,
      overtimeMinutes,
      wipAfter,
      moldedGood: good,
      packed,
      queue,
      packMinutesNeeded,
      packPool,
    });
    const entry: SimDayDiagnostic = {
      dayIndex: state.clock.dayIndex,
      moldedGood: good,
      packed,
      shipped: 0,
      scrapKits: scrap,
      limitedBy,
    };
    next = { ...next, dayDiagnostics: [...state.dayDiagnostics, entry] };
  }
  return next;
}

function productionLimiter(
  state: SimState,
  ctx: {
    readonly starts: number;
    readonly capacity: number;
    readonly maxByResin: number;
    readonly remainingStarts: number;
    readonly overtimeMinutes: number;
    readonly wipAfter: number;
    readonly moldedGood: number;
    readonly packed: number;
    readonly queue: number;
    readonly packMinutesNeeded: number;
    readonly packPool: number;
  },
): ProductionLimiter {
  if (!state.crew.assigned) {
    return "crew-unassigned";
  }
  const otWanted = weeklyOvertimeMinutes(state) > 0;
  const otBlocked = otWanted && !state.starvation.overtimeAllowed && ctx.overtimeMinutes === 0;
  const bind = Math.min(ctx.capacity, ctx.remainingStarts, ctx.maxByResin);
  if (otBlocked) {
    return "cash";
  }
  if (packLaborEnforced(state) && ctx.packMinutesNeeded > ctx.packPool) {
    return "pack";
  }
  if (ctx.wipAfter > 0 && ctx.packed < ctx.queue) {
    return "pack";
  }
  if (ctx.starts === 0 && ctx.maxByResin === 0) {
    return "resin";
  }
  if (ctx.starts > 0 && ctx.starts === bind) {
    if (bind === ctx.maxByResin && ctx.maxByResin < ctx.capacity) {
      return "resin";
    }
    if (bind === ctx.capacity && ctx.capacity < ctx.remainingStarts) {
      return "mold";
    }
  }
  return "none";
}

function shipDay(state: SimState): SimState {
  const remainingDue = adjustedShipDue(state, state.weekDue - state.weekShipped);
  if (remainingDue <= 0) {
    return state;
  }
  const captainDue = captainShipTarget(state, remainingDue);
  const trooperDue = remainingDue - captainDue;
  let kitsInv = state.inventory.kits;
  const shipCaptain = Math.min(kitsInv.captain?.finished ?? 0, captainDue);
  const shipTrooper = Math.min(
    kitsInv.trooper?.finished ?? 0,
    trooperDue + Math.max(0, captainDue - shipCaptain),
  );
  const shipped = shipCaptain + shipTrooper;
  if (shipped <= 0) {
    return state;
  }

  let revenue = asCents(0);
  let cogs = asUnits(0);
  const day = state.clock.dayNumber;

  const shipLines: Array<{ kitId: string; qty: number }> = [
    { kitId: TROOPER_KIT_ID, qty: shipTrooper },
    { kitId: CAPTAIN_KIT_ID, qty: shipCaptain },
  ];
  for (const row of shipLines) {
    if (row.qty <= 0) {
      continue;
    }
    const def = kitById(state.industry, row.kitId);
    const card = standardCostCard(state.industry, row.kitId);
    const rev = asCents(row.qty * def.sellPriceCents);
    revenue = addCents(revenue, rev);
    cogs = addUnits(cogs, scaleUnits(card.totalUnits, row.qty));
    kitsInv = patchKitQty(kitsInv, row.kitId, {
      finished: (kitsInv[row.kitId]?.finished ?? 0) - row.qty,
    });
  }

  const revenueUnits = centsToUnits(revenue);
  const priorCogsUnits = shippedCogsUnits(state.ledger);
  const cogsCents = unitsToCents(asUnits(priorCogsUnits + cogs)) - unitsToCents(asUnits(priorCogsUnits));
  let ledger = post(state.ledger, day, "Ship and sell", "ship", [
    debit("receivables", revenueUnits),
    credit("revenue", revenueUnits),
    ...centPreservingLegs("cogs", cogs, cogsCents),
    ...centPreservingLegs("finishedInventory", -cogs, -cogsCents),
  ]);

  const invoice: Invoice = {
    id: `ar${state.clock.dayNumber}`,
    dueDay: state.clock.dayNumber + state.industry.terms.customerDays,
    amountCents: revenue,
    remainingCents: revenue,
  };
  let next: SimState = {
    ...state,
    inventory: {
      ...state.inventory,
      finishedKits: totalFinishedKits(kitsInv),
      kits: kitsInv,
    },
    receivables: [...state.receivables, invoice],
    weekShipped: state.weekShipped + shipped,
    actuals: {
      ...state.actuals,
      shippedKits: state.actuals.shippedKits + shipped,
      revenueCents: addCents(state.actuals.revenueCents, revenue),
    },
    ledger,
  };
  next = log(next, "floor", "ship", lastCause(next, "sales"), `Shipped ${shipped} kits`);
  next = scheduleReturnsFromShipment(next, shipTrooper);
  if (state.randomness === "expected" && shipped > 0 && state.dayDiagnostics.length > 0) {
    const last = state.dayDiagnostics[state.dayDiagnostics.length - 1];
    if (last.dayIndex === state.clock.dayIndex) {
      const updated: SimDayDiagnostic = { ...last, shipped };
      next = {
        ...next,
        dayDiagnostics: [...state.dayDiagnostics.slice(0, -1), updated],
      };
    }
  }
  return next;
}

function collectReceivables(state: SimState): SimState {
  let cash = state.cashCents;
  let collected = asCents(0);
  const receivables = state.receivables.map((invoice) => {
    if (invoice.dueDay > state.clock.dayNumber || invoice.remainingCents <= 0) {
      return invoice;
    }
    cash = addCents(cash, invoice.remainingCents);
    collected = addCents(collected, invoice.remainingCents);
    return { ...invoice, remainingCents: asCents(0) };
  });
  if (collected === asCents(0)) {
    return state;
  }
  return {
    ...state,
    cashCents: cash,
    receivables,
    actuals: { ...state.actuals, collectionsCents: addCents(state.actuals.collectionsCents, collected) },
    ledger: post(state.ledger, state.clock.dayNumber, "Collect receivables", lastCause(state, "customers") ?? "collect", [
      debit("cash", centsToUnits(collected)),
      credit("receivables", centsToUnits(collected)),
    ]),
  };
}

function payWeek(state: SimState): SimState {
  let next = payPayroll(state);
  next = payFixedOverhead(next);
  next = paySuppliers(next);
  return next;
}

function payPayroll(state: SimState): SimState {
  if (state.accruedPayrollUnits <= 0) {
    return state;
  }
  const accruedUnits = state.accruedPayrollUnits;
  const cashCents = unitsToCents(accruedUnits);
  const cashUnits = centsToUnits(cashCents);
  return {
    ...state,
    cashCents: subCents(state.cashCents, cashCents),
    accruedPayrollUnits: asUnits(0),
    actuals: { ...state.actuals, payrollCents: addCents(state.actuals.payrollCents, cashCents) },
    ledger: post(state.ledger, state.clock.dayNumber, "Pay payroll", "payroll", [
      debit("accruedPayroll", accruedUnits),
      credit("cash", cashUnits),
      debit("laborRateVariance", subUnits(cashUnits, accruedUnits)),
    ]),
  };
}

function payFixedOverhead(state: SimState): SimState {
  const weeks = state.industry.calendar.weeksPerMonth;
  const preventive = Math.round(state.industry.standards.monthlyPreventiveOhCents / weeks);
  const base = Math.round(
    (state.industry.standards.monthlyFixedOhCents - state.industry.standards.monthlyPreventiveOhCents) /
      weeks,
  );
  const maintenanceDeferred =
    state.playerMaintenanceDefer || state.starvation.maintenanceDeferred;
  const pm = maintenanceDeferred ? 0 : preventive;
  const amount = asCents(base + pm);
  let next: SimState = {
    ...state,
    cashCents: subCents(state.cashCents, amount),
    machine: {
      ...state.machine,
      wear: maintenanceDeferred ? state.machine.wear : Math.max(0, state.machine.wear - 1),
    },
    actuals: {
      ...state.actuals,
      fixedOhCents: addCents(state.actuals.fixedOhCents, amount),
      preventiveOhCents: addCents(state.actuals.preventiveOhCents, asCents(pm)),
      fixedOhPaidCents: addCents(state.actuals.fixedOhPaidCents, amount),
    },
    ledger: post(state.ledger, state.clock.dayNumber, "Pay fixed overhead", lastCause(state, "maintenance") ?? "foh", [
      debit("fixedOhControl", centsToUnits(amount)),
      credit("cash", centsToUnits(amount)),
    ]),
  };
  if (maintenanceDeferred) {
    next = log(next, "floor", "maintenance-deferred", lastCause(next, "maintenance"), "Machine wear rose");
  }
  return next;
}

function paySuppliers(state: SimState): SimState {
  const financeTight = state.starvation.level !== "healthy";
  let cash = state.cashCents;
  let paid = asCents(0);
  let held = false;
  const payables = state.payables.map((invoice) => {
    if (invoice.remainingCents <= 0) {
      return invoice;
    }
    const due = invoice.dueDay <= state.clock.dayNumber;
    if (!due) {
      return invoice;
    }
    if (financeTight && cash - invoice.remainingCents < state.industry.starvation.leanCashCents) {
      held = true;
      return invoice;
    }
    cash = subCents(cash, invoice.remainingCents);
    paid = addCents(paid, invoice.remainingCents);
    return { ...invoice, remainingCents: asCents(0) };
  });
  if (paid === asCents(0)) {
    if (held) {
      return log(state, "finance", "hold-payment", lastCause(state, "finance"), "Supplier payment held");
    }
    return state;
  }
  return {
    ...state,
    cashCents: cash,
    payables,
    actuals: { ...state.actuals, supplierPaymentsCents: addCents(state.actuals.supplierPaymentsCents, paid) },
    ledger: post(state.ledger, state.clock.dayNumber, "Pay suppliers", lastCause(state, "finance") ?? "ap", [
      debit("payables", centsToUnits(paid)),
      credit("cash", centsToUnits(paid)),
    ]),
  };
}

function finishWeek(state: SimState): SimState {
  const result = closeWeek({
    weekIndex: state.clock.weekIndex,
    scheduleKits: state.schedule[state.clock.weekIndex] ?? 0,
    backlogIn: state.backlog,
    finishedBeforeShip: state.inventory.finishedKits + state.weekShipped,
    madeKits: state.weekMade,
  });
  const recorded = {
    ...result,
    shippedKits: state.weekShipped,
    scrapKits: Math.max(0, state.actuals.scrapKits - state.weekScrapAtStart),
    backlogOut: state.weekDue - state.weekShipped,
    bankedKits: state.inventory.finishedKits,
  };
  const closed = {
    ...state,
    backlog: recorded.backlogOut,
    weekResults: [...state.weekResults, recorded],
  };
  return processWeekEndOvertime(closed);
}

function closeMonth(state: SimState): SimState {
  let next = processQualityDay(state);
  const rent = asCents(state.industry.standards.monthlyRentCents);
  next = {
    ...next,
    cashCents: subCents(next.cashCents, rent),
    ledger: post(next.ledger, next.clock.dayNumber, "Pay rent", "rent", [
      debit("rentExpense", centsToUnits(rent)),
      credit("cash", centsToUnits(rent)),
    ]),
  };
  next = postCloseAdjustments(next);
  const pnl = pnlFromLedger(next);
  const cashFlow = cashFlowFromLedger(next);
  const bridge = bridgeFromLedger(next, pnl);
  next = closeVariancesToCogs(next);
  next = closeNominalToRetained(next);

  const closed: SimState = {
    ...next,
    starvation: deriveStarvation(next.industry, next.cashCents),
    monthClose: {
      pnl,
      cashFlow,
      bridge,
      inventory: inventoryRollforwardFromLedger(next),
      variancesClosed: true,
    },
    finished: true,
  };
  assertLedgerTies(closed);
  if (
    closed.monthClose &&
    signedJournalCents("retainedEarnings", journalCentBalances(closed.ledger).retainedEarnings) !==
      pnl.operatingProfitCents
  ) {
    throw new Error(
      "Displayed profit does not equal retained earnings",
    );
  }
  if (
    closed.monthClose &&
    closed.monthClose.bridge.cashFromOperationsCents !== closed.monthClose.cashFlow.changeCents
  ) {
    throw new Error("Profit-to-cash bridge does not match the change in cash");
  }
  return closed;
}

const CONVERSION_RESIDUAL: readonly {
  applied: AccountId;
  variance: AccountId;
}[] = [
  { applied: "laborApplied", variance: "laborEfficiencyVariance" },
  { applied: "variableOhApplied", variance: "variableOhSpendingVariance" },
  { applied: "fixedOhAbsorbed", variance: "fixedOhVolumeVariance" },
];

function conversionJournalLines(packedLabor: Units, packedVoh: Units, packedFoh: Units): JournalLine[] {
  const lines: JournalLine[] = [
    debit("wipInventory", addUnits(addUnits(packedLabor, packedVoh), packedFoh)),
    credit("laborApplied", packedLabor),
    credit("variableOhApplied", packedVoh),
    credit("fixedOhAbsorbed", packedFoh),
  ];
  return bookConversionRoundingResidual(lines);
}

function bookConversionRoundingResidual(lines: JournalLine[]): JournalLine[] {
  const drift = conversionCentDrift(lines);
  if (drift === 0) {
    return lines;
  }
  for (const candidate of conversionResidualCandidates(lines, drift)) {
    const moved = moveAppliedUnitsToVariance(lines, candidate.applied, candidate.variance);
    if (moved) {
      return moved;
    }
  }
  throw new Error(`Apply conversion cent drift ${drift} has no variance residual`);
}

function conversionResidualCandidates(
  lines: readonly JournalLine[],
  drift: number,
): Array<{ applied: AccountId; variance: AccountId; remainder: number }> {
  const scored = CONVERSION_RESIDUAL.flatMap((spec) => {
    const line = lines.find((item) => item.account === spec.applied);
    const units = line?.creditUnits ?? 0;
    const remainder = units % 100;
    if (units < 2 || remainder === 0) {
      return [];
    }
    return [{ ...spec, remainder }];
  });
  const preferred = scored.filter((item) => (drift > 0 ? item.remainder < 50 : item.remainder >= 50));
  const pool = preferred.length > 0 ? preferred : scored;
  return [...pool].sort((left, right) => right.remainder - left.remainder);
}

function moveAppliedUnitsToVariance(
  lines: readonly JournalLine[],
  applied: AccountId,
  variance: AccountId,
): JournalLine[] | null {
  const index = lines.findIndex((line) => line.account === applied);
  if (index < 0) {
    return null;
  }
  const appliedUnits = lines[index]!.creditUnits;
  const limit = Math.min(appliedUnits - 1, 99);
  let fallback: JournalLine[] | null = null;
  for (let moved = 1; moved <= limit; moved += 1) {
    const trial = lines.map((line, lineIndex) =>
      lineIndex === index ? credit(applied, asUnits(appliedUnits - moved)) : line,
    );
    assertRoundingResidualAccount(variance);
    trial.push(credit(variance, asUnits(moved)));
    if (conversionCentDrift(trial) !== 0) {
      continue;
    }
    if (unitsToCents(asUnits(moved)) === 1) {
      return trial;
    }
    if (!fallback) {
      fallback = trial;
    }
  }
  return fallback;
}

function conversionCentDrift(lines: readonly JournalLine[]): number {
  return journalCentDrift({ id: "", day: 0, memo: "", causeId: "", lines: [...lines] });
}

function shippedCogsUnits(ledger: SimState["ledger"]): number {
  let units = 0;
  for (const journal of ledger.journals) {
    if (journal.memo !== "Ship and sell") {
      continue;
    }
    for (const line of journal.lines) {
      if (line.account === "cogs") {
        units += line.debitUnits - line.creditUnits;
      }
    }
  }
  return units;
}

function conversionResidualUnits(state: SimState, account: AccountId): Units {
  let units = 0;
  for (const journal of state.ledger.journals) {
    if (!journal.memo.startsWith("Apply conversion")) {
      continue;
    }
    for (const line of journal.lines) {
      if (line.account === account) {
        units += line.debitUnits - line.creditUnits;
      }
    }
  }
  return asUnits(units);
}

function postCloseAdjustments(state: SimState): SimState {
  const bals = balances(state.ledger);
  const appliedLabor = negateUnits(bals.laborApplied);
  const appliedVoh = negateUnits(bals.variableOhApplied);
  const conversionLaborResidual = conversionResidualUnits(state, "laborEfficiencyVariance");
  const laborRate = laborRateForClose(
    bals.laborEfficiencyVariance,
    state.actuals.laborAtStandardRateUnits,
    conversionLaborResidual,
  );
  const vohSpend = subUnits(bals.variableOhSpendingVariance, state.actuals.vohStandardOnActualUnits);

  let ledger = state.ledger;
  const day = state.clock.dayNumber;
  const openCents = journalCentBalances(ledger);
  ledger = post(ledger, day, "Clear labor applied", "close", [
    ...centPreservingLegs("laborApplied", appliedLabor, -(openCents.laborApplied ?? 0)),
    ...centPreservingLegs("laborEfficiencyVariance", -appliedLabor, openCents.laborApplied ?? 0),
  ]);
  const afterLabor = journalCentBalances(ledger);
  ledger = post(ledger, day, "Clear variable overhead applied", "close", [
    ...centPreservingLegs("variableOhApplied", appliedVoh, -(afterLabor.variableOhApplied ?? 0)),
    ...centPreservingLegs(
      "variableOhSpendingVariance",
      -appliedVoh,
      afterLabor.variableOhApplied ?? 0,
    ),
  ]);
  if (laborRate !== asUnits(0)) {
    ledger = post(ledger, day, "Recognize labor rate variance", "close", [
      debit("laborRateVariance", laborRate),
      credit("laborEfficiencyVariance", laborRate),
    ]);
  }
  const vohAfterClear = balances(ledger).variableOhSpendingVariance;
  const vohSplit = subUnits(vohAfterClear, vohSpend);
  ledger = post(ledger, day, "Split variable overhead variances", "close", [
    debit("variableOhEfficiencyVariance", vohSplit),
    credit("variableOhSpendingVariance", vohSplit),
  ]);

  const fohCents = journalCentBalances(ledger);
  const absorbed = negateUnits(balances(ledger).fixedOhAbsorbed);
  const absorbedCents = -(fohCents.fixedOhAbsorbed ?? 0);
  const actualFoh = balances(ledger).fixedOhControl;
  const actualFohCents = fohCents.fixedOhControl ?? 0;
  const budgetCents = state.industry.standards.monthlyFixedOhCents;
  const budgetUnits = centsToUnits(asCents(budgetCents));
  const spending = subUnits(actualFoh, budgetUnits);
  const spendingCents = actualFohCents - budgetCents;
  const volume = subUnits(budgetUnits, absorbed);
  const volumeCents = budgetCents - absorbedCents;
  ledger = post(ledger, day, "Close fixed overhead", "close", [
    ...centPreservingLegs("fixedOhAbsorbed", absorbed, absorbedCents),
    ...centPreservingLegs("fixedOhSpendingVariance", spending, spendingCents),
    ...centPreservingLegs("fixedOhVolumeVariance", volume, volumeCents),
    ...centPreservingLegs("fixedOhControl", -actualFoh, -actualFohCents),
  ]);

  ledger = alignLaborEfficiencyStatement(state, ledger);

  return { ...state, ledger };
}

function laborRateForClose(
  efficiencyBalance: Units,
  standardOnActual: Units,
  conversionResidual: Units,
): Units {
  const gross = subUnits(efficiencyBalance, standardOnActual);
  if (conversionResidual !== asUnits(0) && gross === negateUnits(conversionResidual)) {
    return asUnits(0);
  }
  return gross;
}

function laborEfficiencyStatementTargetCents(state: SimState): number {
  const kitId = state.industry.kits[0]!.id;
  const card = standardCostCard(state.industry, kitId);
  const cardApplied = scaleUnits(card.laborUnits, state.actuals.goodKits);
  return unitsToCents(subUnits(state.actuals.laborAtStandardRateUnits, cardApplied));
}

/** After applied/rate close, P&L labor efficiency uses card-scaled applied (one-shot cent round). */
function alignLaborEfficiencyStatement(
  state: SimState,
  ledger: SimState["ledger"],
): SimState["ledger"] {
  const targetSigned = laborEfficiencyStatementTargetCents(state);
  const currentJournal = journalCentBalances(ledger).laborEfficiencyVariance ?? 0;
  const currentSigned = signedJournalCents("laborEfficiencyVariance", currentJournal);
  const deltaSigned = targetSigned - currentSigned;
  if (deltaSigned === 0) {
    return ledger;
  }
  return post(ledger, state.clock.dayNumber, "Labor efficiency statement true-up", "close", [
    ...centPreservingLegs("laborEfficiencyVariance", deltaSigned * 100, deltaSigned),
    ...centPreservingLegs("laborRateVariance", -deltaSigned * 100, -deltaSigned),
  ]);
}

function closeVariancesToCogs(state: SimState): SimState {
  const lines: ReturnType<typeof credit>[] = [];
  let totalUnits = 0;
  let totalCents = 0;
  const accounts = [
    "materialPriceVariance",
    "materialUsageVariance",
    "laborRateVariance",
    "laborEfficiencyVariance",
    "variableOhSpendingVariance",
    "variableOhEfficiencyVariance",
    "fixedOhSpendingVariance",
    "fixedOhVolumeVariance",
  ] as const;
  const bals = balances(state.ledger);
  const cents = journalCentBalances(state.ledger);
  for (const account of accounts) {
    const unitAmount = bals[account];
    const centAmount = cents[account] ?? 0;
    if (unitAmount === asUnits(0) && centAmount === 0) {
      continue;
    }
    totalUnits += unitAmount;
    totalCents += centAmount;
    lines.push(...centPreservingLegs(account, -unitAmount, -centAmount));
  }
  if (lines.length === 0) {
    return state;
  }
  lines.push(...centPreservingLegs("cogs", totalUnits, totalCents));
  return {
    ...state,
    ledger: post(state.ledger, state.clock.dayNumber, "Close variances to COGS", "close", lines),
  };
}

function closeNominalToRetained(state: SimState): SimState {
  const bals = balances(state.ledger);
  const cents = journalCentBalances(state.ledger);
  const accounts = [
    "revenue",
    "salesReturns",
    "cogs",
    "qualityScrapLoss",
    "rentExpense",
    "otherOperatingExpense",
  ] as const;
  const lines: ReturnType<typeof credit>[] = [];
  let profitUnits = 0;
  let profitCents = 0;
  for (const account of accounts) {
    const unitAmount = bals[account];
    const centAmount = cents[account] ?? 0;
    if (unitAmount === asUnits(0) && centAmount === 0) {
      continue;
    }
    profitUnits -= unitAmount;
    profitCents -= centAmount;
    lines.push(...centPreservingLegs(account, -unitAmount, -centAmount));
  }
  if (lines.length === 0) {
    return state;
  }
  lines.push(...centPreservingLegs("retainedEarnings", -profitUnits, -profitCents));
  return {
    ...state,
    ledger: post(state.ledger, state.clock.dayNumber, "Close profit to retained earnings", "close", lines),
  };
}

function wipInventoryUnitsForKits(
  industry: IndustryDef,
  kitsInv: SimState["inventory"]["kits"],
): Units {
  let total = asUnits(0);
  for (const kitDef of industry.kits) {
    const wip = kitsInv[kitDef.id]?.wip ?? 0;
    if (wip > 0) {
      const card = standardCostCard(industry, kitDef.id);
      total = addUnits(total, scaleUnits(card.materialUnits, wip));
    }
  }
  return total;
}

function trueUpRawInventory(
  ledger: SimState["ledger"],
  day: number,
  industry: SimState["industry"],
  grams: number,
  varianceAccount: "materialPriceVariance" | "materialUsageVariance",
  memo: string,
): SimState["ledger"] {
  const target = rawInventoryUnits(industry, grams);
  const current = balances(ledger).rawInventory;
  const delta = subUnits(target, current);
  if (delta === asUnits(0)) {
    return ledger;
  }
  return post(ledger, day, memo, "round", [
    debit("rawInventory", delta),
    credit(varianceAccount, delta),
  ]);
}

export function dailyOvertimeMinutes(state: SimState): number {
  if (!state.starvation.overtimeAllowed) {
    return 0;
  }
  const weekly =
    state.overtimeCommittedWeeksRemaining > 0
      ? state.overtimeCommittedMinutesPerWeek
      : state.weekPlan.overtimeMinutes;
  if (weekly <= 0) {
    return 0;
  }
  if (
    state.playerOverridesOvertime ||
    state.overtimeCommittedWeeksRemaining > 0
  ) {
    return Math.floor(weekly / state.industry.calendar.daysPerWeek);
  }
  return weekly;
}

function maintenanceDowntimeMinutes(state: SimState): number {
  const deferred =
    state.playerMaintenanceDefer || state.starvation.maintenanceDeferred;
  if (deferred) {
    return 20 + Math.min(30, state.machine.wear * 3);
  }
  if (state.machine.wear > 6) {
    return 35;
  }
  if (state.machine.wear > 3) {
    return 12;
  }
  return 0;
}

export function dailyCapacity(state: SimState): number {
  const regularMachine = Math.floor(
    state.industry.calendar.regularMinutesPerDay * effectiveCrewAvailability(state),
  );
  const cycle = Math.max(1, Math.round(state.industry.cycleMinutes / state.weekPlan.pace));
  return Math.floor((regularMachine / cycle) * moldCapacityMultiplier(state));
}

function inboundGrams(state: SimState): number {
  return state.inbound.reduce((sum, item) => sum + item.gramsFilled, 0);
}

function dayTimelineContext(state: SimState): import("./dayTimeline").DayTimelineBuildContext {
  const kit = kitById(state.industry, state.productionRun.kitId);
  return {
    crewAssigned: state.crew.assigned,
    packLaborEnforced: packLaborEnforced(state),
    packMinutesPerKit: packLaborMinutesPerKit(state, kit),
  };
}

function lastCause(state: SimState, actor: ActorId): string | null {
  return state.actors.find((item) => item.id === actor)?.lastDecisionId ?? null;
}

function emptyActuals(): PeriodActuals {
  return {
    resinReceivedGrams: 0,
    resinPurchaseCents: asCents(0),
    resinStandardReceiptUnits: asUnits(0),
    resinIssuedGrams: 0,
    resinScrappedGrams: 0,
    goodKits: 0,
    scrapKits: 0,
    returnKits: 0,
    qcScrapKits: 0,
    reworkKits: 0,
    shippedKits: 0,
    laborMinutesRegular: 0,
    laborMinutesRework: 0,
    laborMinutesOvertime: 0,
    laborMinutesIdle: 0,
    laborMinutesChangeover: 0,
    laborAtStandardRateUnits: asUnits(0),
    vohStandardOnActualUnits: asUnits(0),
    machineMinutes: 0,
    variableOhUnits: asUnits(0),
    fixedOhCents: asCents(0),
    preventiveOhCents: asCents(0),
    revenueCents: asCents(0),
    collectionsCents: asCents(0),
    supplierPaymentsCents: asCents(0),
    payrollCents: asCents(0),
    fixedOhPaidCents: asCents(0),
    packagingFeeCents: asCents(0),
  };
}
