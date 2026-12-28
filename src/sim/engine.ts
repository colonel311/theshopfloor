import { miniaturesIndustry, type ActorId, type IndustryDef } from "../data/miniatures";
import { log, runWeeklyActors } from "./actors";
import {
  buildPnl,
  computeVariances,
  inventoryValueCents,
  laborMinutesPerKit,
  resinGramsPerKit,
  standardCostCard,
} from "./costing";
import { balances, credit, debit, emptyLedger, post, signedBalance } from "./ledger";
import { createRng, nextFloat } from "./rng";
import { changeoverMinutes, closeWeek, weekDue } from "./schedule";
import { deriveStarvation } from "./starvation";
import type {
  Invoice,
  PeriodActuals,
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
): SimState {
  const card = standardCostCard(industry, industry.kits[0].id);
  const resinCents = Math.round(
    (industry.starting.resinGrams * industry.materials[0].standardPriceCentsPerKg) / 1000,
  );
  const finishedCents = industry.starting.finishedKits * card.totalCents;
  const wipCents = industry.starting.wipKits * card.totalCents;
  const equity = industry.starting.cashCents + resinCents + finishedCents + wipCents;
  let ledger = emptyLedger();
  ledger = post(ledger, 0, "Opening balances", "open", [
    debit("cash", industry.starting.cashCents),
    debit("rawInventory", resinCents),
    debit("finishedInventory", finishedCents),
    debit("wipInventory", wipCents),
    credit("equity", equity),
  ]);

  const schedule = [...industry.monthScheduleKits];
  const due = weekDue(schedule[0] ?? 0, 0);
  const openingInventory = inventoryValueCents(
    industry,
    industry.starting.resinGrams,
    industry.starting.wipKits,
    industry.starting.finishedKits,
  );

  const state: SimState = {
    industry,
    seed,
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
      wipKits: industry.starting.wipKits,
      finishedKits: industry.starting.finishedKits,
    },
    crew: { headcount: industry.crewHeadcount, morale: 5, availability: 1 },
    machine: { wear: 0, currentKitId: industry.kits[0].id },
    cashCents: industry.starting.cashCents,
    receivables: [],
    payables: [],
    accruedPayrollCents: 0,
    inbound: [],
    actors: ACTORS.map((id) => ({ id, lastDecisionId: null })),
    log: [],
    nextEvent: 1,
    starvation: deriveStarvation(industry, industry.starting.cashCents),
    ledger,
    actuals: emptyActuals(),
    opening: {
      cashCents: industry.starting.cashCents,
      receivablesCents: 0,
      payablesCents: 0,
      accruedPayrollCents: 0,
      inventoryCents: openingInventory,
      resinGrams: industry.starting.resinGrams,
      wipKits: industry.starting.wipKits,
      finishedKits: industry.starting.finishedKits,
    },
    weekResults: [],
    monthClose: null,
    finished: false,
  };
  return startWeek(state);
}

export function simulateMonth(
  seed = 1,
  strategy: StrategyId = "schedule-true",
  industry: IndustryDef = miniaturesIndustry,
): SimState {
  let state = createSim(seed, strategy, industry);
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
  let next = receiveDeliveries(state);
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
  return startNextDay(next);
}

export function planFor(strategy: StrategyId, dueKits: number, finishedKits: number): WeekPlan {
  if (strategy === "greedy-build-ahead") {
    return { makeTarget: "capacity", overtimeMinutes: 0, pace: 1, scrapBias: 0 };
  }
  if (strategy === "scrap-overtime") {
    return {
      makeTarget: Math.max(0, dueKits - finishedKits),
      overtimeMinutes: 120,
      pace: 1.2,
      scrapBias: 0.12,
    };
  }
  return {
    makeTarget: Math.max(0, dueKits - finishedKits),
    overtimeMinutes: 0,
    pace: 1,
    scrapBias: 0,
  };
}

function startWeek(state: SimState): SimState {
  const due = weekDue(state.schedule[state.clock.weekIndex] ?? 0, state.backlog);
  const planned: SimState = {
    ...state,
    weekDue: due,
    weekMade: 0,
    weekShipped: 0,
    weekPlan: planFor(state.strategy, due, state.inventory.finishedKits),
  };
  const turned = runWeeklyActors(planned);
  return placeResinOrder(turned.state, turned.starvation.deliveryFillRate);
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
  const card = standardCostCard(state.industry, state.machine.currentKitId);
  const plannedKits =
    state.weekPlan.makeTarget === "capacity"
      ? dailyCapacity(state) * state.industry.calendar.daysPerWeek
      : state.weekPlan.makeTarget;
  const leadCoverKits = Math.ceil(
    (dailyCapacity(state) * state.industry.supplierLeadDays),
  );
  const needGrams =
    Math.ceil((plannedKits + leadCoverKits) * card.resinGrams * 1.08) +
    state.industry.safetyResinGrams -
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
    priceCentsPerKg: state.industry.materials[0].standardPriceCentsPerKg,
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
    const kg = delivery.gramsFilled / 1000;
    const actualCents = Math.round(kg * delivery.priceCentsPerKg);
    const stdCents = Math.round(kg * next.industry.materials[0].standardPriceCentsPerKg);
    const priceVar = actualCents - stdCents;
    const invoice: Invoice = {
      id: `ap${delivery.id}`,
      dueDay: next.clock.dayNumber + next.industry.terms.supplierDays,
      amountCents: actualCents,
      remainingCents: actualCents,
    };
    const cause = lastCause(next, "suppliers");
    next = {
      ...next,
      inventory: { ...next.inventory, resinGrams: next.inventory.resinGrams + delivery.gramsFilled },
      payables: [...next.payables, invoice],
      actuals: {
        ...next.actuals,
        resinReceivedGrams: next.actuals.resinReceivedGrams + delivery.gramsFilled,
        resinPurchaseCents: next.actuals.resinPurchaseCents + actualCents,
        resinStandardReceiptCents: next.actuals.resinStandardReceiptCents + stdCents,
      },
      ledger: post(next.ledger, next.clock.dayNumber, "Resin receipt", cause ?? delivery.id, [
        debit("rawInventory", stdCents),
        debit("materialPriceVariance", priceVar),
        credit("payables", actualCents),
      ]),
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
  const kit = state.industry.kits[0];
  const card = standardCostCard(state.industry, kit.id);
  const gramsEach = resinGramsPerKit(kit);
  const laborEach = laborMinutesPerKit(kit);
  const changeover = changeoverMinutes(
    state.industry.kits.length,
    state.machine.currentKitId,
    kit.id,
    state.industry.changeoverMinutes,
  );
  const overtimeMinutes =
    state.starvation.overtimeAllowed && state.weekPlan.overtimeMinutes > 0
      ? state.weekPlan.overtimeMinutes
      : 0;
  if (state.weekPlan.overtimeMinutes > 0 && !state.starvation.overtimeAllowed) {
    state = log(
      state,
      "floor",
      "overtime-denied",
      lastCause(state, "finance"),
      "Overtime denied by cash guardrail",
    );
  }
  const regularMachine = Math.floor(
    state.industry.calendar.regularMinutesPerDay * state.crew.availability,
  );
  const machineAvailable = Math.max(0, regularMachine + overtimeMinutes - changeover);
  const cycle = Math.max(1, Math.round(state.industry.cycleMinutes / state.weekPlan.pace));
  const capacity = Math.floor(machineAvailable / cycle);
  const remainingGood =
    state.weekPlan.makeTarget === "capacity"
      ? capacity
      : Math.max(0, state.weekPlan.makeTarget - state.weekMade);
  const scrapRate = Math.min(
    0.6,
    state.industry.baseScrapRate +
      state.weekPlan.scrapBias +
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
  for (let i = 0; i < starts; i += 1) {
    const roll = nextFloat(rng);
    rng = roll.rng;
    if (roll.value < scrapRate) {
      scrap += 1;
    } else {
      good += 1;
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

  const regularPay = Math.round((laborRegular * state.industry.standards.laborRateCentsPerHour) / 60);
  const overtimePay = Math.round(
    (laborOvertime * state.industry.standards.overtimeRateCentsPerHour) / 60,
  );
  const idlePay = Math.round((laborIdle * state.industry.standards.laborRateCentsPerHour) / 60);
  const changeoverPay = Math.round(
    (laborChangeover * state.industry.standards.laborRateCentsPerHour) / 60,
  );
  const payroll = regularPay + overtimePay + idlePay + changeoverPay;
  const vohCents = Math.round(
    ((laborRegular + laborOvertime + laborIdle + laborChangeover) *
      state.industry.standards.variableOhCentsPerLaborHour) /
      60,
  );

  const issueCents = Math.round(
    (issuedGrams * state.industry.materials[0].standardPriceCentsPerKg) / 1000,
  );
  const scrapMaterialCents = Math.round(
    (scrapGrams * state.industry.materials[0].standardPriceCentsPerKg) / 1000,
  );
  const completeLabor = good * card.laborCents;
  const completeVoh = good * card.variableOhCents;
  const completeFoh = good * card.fixedOhCents;
  const completeTotal = good * card.totalCents;

  let ledger = state.ledger;
  const day = state.clock.dayNumber;
  if (issuedGrams > 0) {
    ledger = post(ledger, day, "Issue resin", "produce", [
      debit("wipInventory", issueCents),
      credit("rawInventory", issueCents),
    ]);
  }
  if (scrapMaterialCents > 0) {
    ledger = post(ledger, day, "Scrap resin", "scrap", [
      debit("materialUsageVariance", scrapMaterialCents),
      credit("wipInventory", scrapMaterialCents),
    ]);
  }
  if (payroll > 0) {
    ledger = post(ledger, day, "Labor incurred", "labor", [
      debit("laborEfficiencyVariance", payroll),
      credit("accruedPayroll", payroll),
    ]);
  }
  if (vohCents > 0) {
    ledger = post(ledger, day, "Variable overhead incurred", "voh", [
      debit("variableOhSpendingVariance", vohCents),
      credit("cash", vohCents),
    ]);
  }
  if (good > 0) {
    ledger = post(ledger, day, "Apply conversion and complete", "complete", [
      debit("wipInventory", completeLabor + completeVoh + completeFoh),
      credit("laborApplied", completeLabor),
      credit("variableOhApplied", completeVoh),
      credit("fixedOhAbsorbed", completeFoh),
    ]);
    ledger = post(ledger, day, "Complete to finished goods", "complete", [
      debit("finishedInventory", completeTotal),
      credit("wipInventory", completeTotal),
    ]);
  }

  const wearDelta = state.starvation.maintenanceDeferred ? 2 : 0;
  let next: SimState = {
    ...state,
    rng,
    inventory: {
      resinGrams: state.inventory.resinGrams - issuedGrams,
      wipKits: 0,
      finishedKits: state.inventory.finishedKits + good,
    },
    cashCents: state.cashCents - vohCents,
    accruedPayrollCents: state.accruedPayrollCents + payroll,
    machine: { ...state.machine, wear: state.machine.wear + wearDelta, currentKitId: kit.id },
    weekMade: state.weekMade + good,
    ledger,
    actuals: {
      ...state.actuals,
      resinIssuedGrams: state.actuals.resinIssuedGrams + issuedGrams,
      resinScrappedGrams: state.actuals.resinScrappedGrams + scrapGrams,
      goodKits: state.actuals.goodKits + good,
      scrapKits: state.actuals.scrapKits + scrap,
      laborMinutesRegular: state.actuals.laborMinutesRegular + laborRegular,
      laborMinutesOvertime: state.actuals.laborMinutesOvertime + laborOvertime,
      laborMinutesIdle: state.actuals.laborMinutesIdle + laborIdle,
      laborMinutesChangeover: state.actuals.laborMinutesChangeover + laborChangeover,
      machineMinutes: state.actuals.machineMinutes + runMachineMinutes,
      variableOhCents: state.actuals.variableOhCents + vohCents,
    },
  };
  if (scrap > 0) {
    next = log(next, "floor", "scrap", lastCause(next, "maintenance"), `Scrapped ${scrap} kits`);
  }
  return next;
}

function shipDay(state: SimState): SimState {
  const remainingDue = state.weekDue - state.weekShipped;
  const shipped = Math.min(state.inventory.finishedKits, remainingDue);
  if (shipped <= 0) {
    return state;
  }
  const kit = state.industry.kits[0];
  const card = standardCostCard(state.industry, kit.id);
  const revenue = shipped * kit.sellPriceCents;
  const cogs = shipped * card.totalCents;
  const invoice: Invoice = {
    id: `ar${state.clock.dayNumber}`,
    dueDay: state.clock.dayNumber + state.industry.terms.customerDays,
    amountCents: revenue,
    remainingCents: revenue,
  };
  let next: SimState = {
    ...state,
    inventory: { ...state.inventory, finishedKits: state.inventory.finishedKits - shipped },
    receivables: [...state.receivables, invoice],
    weekShipped: state.weekShipped + shipped,
    actuals: {
      ...state.actuals,
      shippedKits: state.actuals.shippedKits + shipped,
      revenueCents: state.actuals.revenueCents + revenue,
    },
    ledger: post(state.ledger, state.clock.dayNumber, "Ship and sell", "ship", [
      debit("receivables", revenue),
      credit("revenue", revenue),
      debit("cogs", cogs),
      credit("finishedInventory", cogs),
    ]),
  };
  next = log(next, "floor", "ship", lastCause(next, "sales"), `Shipped ${shipped} kits`);
  return next;
}

function collectReceivables(state: SimState): SimState {
  let cash = state.cashCents;
  let collected = 0;
  const receivables = state.receivables.map((invoice) => {
    if (invoice.dueDay > state.clock.dayNumber || invoice.remainingCents <= 0) {
      return invoice;
    }
    cash += invoice.remainingCents;
    collected += invoice.remainingCents;
    return { ...invoice, remainingCents: 0 };
  });
  if (collected === 0) {
    return state;
  }
  return {
    ...state,
    cashCents: cash,
    receivables,
    actuals: { ...state.actuals, collectionsCents: state.actuals.collectionsCents + collected },
    ledger: post(state.ledger, state.clock.dayNumber, "Collect receivables", lastCause(state, "customers") ?? "collect", [
      debit("cash", collected),
      credit("receivables", collected),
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
  if (state.accruedPayrollCents <= 0) {
    return state;
  }
  const amount = state.accruedPayrollCents;
  return {
    ...state,
    cashCents: state.cashCents - amount,
    accruedPayrollCents: 0,
    actuals: { ...state.actuals, payrollCents: state.actuals.payrollCents + amount },
    ledger: post(state.ledger, state.clock.dayNumber, "Pay payroll", "payroll", [
      debit("accruedPayroll", amount),
      credit("cash", amount),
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
  const pm = state.starvation.maintenanceDeferred ? 0 : preventive;
  const amount = base + pm;
  let next: SimState = {
    ...state,
    cashCents: state.cashCents - amount,
    machine: {
      ...state.machine,
      wear: state.starvation.maintenanceDeferred ? state.machine.wear : Math.max(0, state.machine.wear - 1),
    },
    actuals: {
      ...state.actuals,
      fixedOhCents: state.actuals.fixedOhCents + amount,
      preventiveOhCents: state.actuals.preventiveOhCents + pm,
      fixedOhPaidCents: state.actuals.fixedOhPaidCents + amount,
    },
    ledger: post(state.ledger, state.clock.dayNumber, "Pay fixed overhead", lastCause(state, "maintenance") ?? "foh", [
      debit("fixedOhControl", amount),
      credit("cash", amount),
    ]),
  };
  if (state.starvation.maintenanceDeferred) {
    next = log(next, "floor", "maintenance-deferred", lastCause(next, "maintenance"), "Machine wear rose");
  }
  return next;
}

function paySuppliers(state: SimState): SimState {
  const financeTight = state.starvation.level !== "healthy";
  let cash = state.cashCents;
  let paid = 0;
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
    cash -= invoice.remainingCents;
    paid += invoice.remainingCents;
    return { ...invoice, remainingCents: 0 };
  });
  if (paid === 0) {
    if (held) {
      return log(state, "finance", "hold-payment", lastCause(state, "finance"), "Supplier payment held");
    }
    return state;
  }
  return {
    ...state,
    cashCents: cash,
    payables,
    actuals: { ...state.actuals, supplierPaymentsCents: state.actuals.supplierPaymentsCents + paid },
    ledger: post(state.ledger, state.clock.dayNumber, "Pay suppliers", lastCause(state, "finance") ?? "ap", [
      debit("payables", paid),
      credit("cash", paid),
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
    backlogOut: state.weekDue - state.weekShipped,
    bankedKits: state.inventory.finishedKits,
  };
  return {
    ...state,
    backlog: recorded.backlogOut,
    weekResults: [...state.weekResults, recorded],
  };
}

function closeMonth(state: SimState): SimState {
  const rent = state.industry.standards.monthlyRentCents;
  let next: SimState = {
    ...state,
    cashCents: state.cashCents - rent,
    ledger: post(state.ledger, state.clock.dayNumber, "Pay rent", "rent", [
      debit("rentExpense", rent),
      credit("cash", rent),
    ]),
  };
  next = postCloseAdjustments(next);
  const variances = computeVariances(next.industry, next.actuals);
  const pnl = buildPnl(next.industry, next.actuals, variances);
  next = closeVariancesToCogs(next, variances);
  next = closeNominalToRetained(next);

  const closingInventory = inventoryValueCents(
    next.industry,
    next.inventory.resinGrams,
    next.inventory.wipKits,
    next.inventory.finishedKits,
  );
  const receivablesCents = remaining(next.receivables);
  const payablesCents = remaining(next.payables);
  const cashFlow = {
    openingCashCents: next.opening.cashCents,
    collectionsCents: next.actuals.collectionsCents,
    supplierPaymentsCents: next.actuals.supplierPaymentsCents,
    payrollCents: next.actuals.payrollCents,
    overheadCents: next.actuals.variableOhCents + next.actuals.fixedOhPaidCents + rent,
    closingCashCents: next.cashCents,
    changeCents: next.cashCents - next.opening.cashCents,
  };
  const bridge = {
    operatingProfitCents: pnl.operatingProfitCents,
    receivablesIncreaseCents: receivablesCents - next.opening.receivablesCents,
    inventoryIncreaseCents: closingInventory - next.opening.inventoryCents,
    payablesIncreaseCents: payablesCents - next.opening.payablesCents,
    accruedPayrollIncreaseCents: next.accruedPayrollCents - next.opening.accruedPayrollCents,
    cashFromOperationsCents:
      pnl.operatingProfitCents -
      (receivablesCents - next.opening.receivablesCents) -
      (closingInventory - next.opening.inventoryCents) +
      (payablesCents - next.opening.payablesCents) +
      (next.accruedPayrollCents - next.opening.accruedPayrollCents),
  };
  const inventory = {
    openingResinGrams: next.opening.resinGrams,
    receivedGrams: next.actuals.resinReceivedGrams,
    issuedGrams: next.actuals.resinIssuedGrams,
    closingResinGrams: next.inventory.resinGrams,
    openingWipKits: next.opening.wipKits,
    startedKits: next.actuals.goodKits + next.actuals.scrapKits,
    completedKits: next.actuals.goodKits,
    scrappedKits: next.actuals.scrapKits,
    closingWipKits: next.inventory.wipKits,
    openingFinishedKits: next.opening.finishedKits,
    shippedKits: next.actuals.shippedKits,
    closingFinishedKits: next.inventory.finishedKits,
    openingInventoryCents: next.opening.inventoryCents,
    closingInventoryCents: closingInventory,
  };

  return {
    ...next,
    starvation: deriveStarvation(next.industry, next.cashCents),
    monthClose: {
      pnl,
      cashFlow,
      bridge,
      inventory,
      variancesClosed: true,
    },
    finished: true,
  };
}

function postCloseAdjustments(state: SimState): SimState {
  const card = standardCostCard(state.industry, state.industry.kits[0].id);
  const variances = computeVariances(state.industry, state.actuals);
  const byId = Object.fromEntries(variances.map((line) => [line.id, line.amountCents])) as Record<
    string,
    number
  >;
  const appliedLabor = state.actuals.goodKits * card.laborCents;
  const appliedVoh = state.actuals.goodKits * card.variableOhCents;
  const bals = balances(state.ledger);
  const vohHolding = bals.variableOhSpendingVariance;

  let ledger = state.ledger;
  const day = state.clock.dayNumber;
  ledger = post(ledger, day, "Clear labor applied", "close", [
    debit("laborApplied", appliedLabor),
    credit("laborEfficiencyVariance", appliedLabor),
  ]);
  ledger = post(ledger, day, "Clear variable overhead applied", "close", [
    debit("variableOhApplied", appliedVoh),
    credit("variableOhSpendingVariance", appliedVoh),
  ]);

  const laborRate = byId.laborRate ?? 0;
  ledger = post(ledger, day, "Recognize labor rate variance", "close", [
    debit("laborRateVariance", laborRate),
    credit("laborEfficiencyVariance", laborRate),
  ]);

  const vohNet = vohHolding - appliedVoh;
  const vohSpend = byId.variableOhSpending ?? 0;
  ledger = post(ledger, day, "Recognize variable overhead variances", "close", [
    debit("variableOhSpendingVariance", vohSpend - vohNet),
    debit("variableOhEfficiencyVariance", vohNet - vohSpend),
  ]);

  const absorbed = state.actuals.goodKits * card.fixedOhCents;
  const actualFoh = state.actuals.fixedOhCents;
  const spending = byId.fixedOhSpending ?? 0;
  const volume = byId.fixedOhVolume ?? 0;
  ledger = post(ledger, day, "Close fixed overhead", "close", [
    debit("fixedOhAbsorbed", absorbed),
    debit("fixedOhSpendingVariance", spending),
    debit("fixedOhVolumeVariance", volume),
    credit("fixedOhControl", actualFoh),
  ]);

  return { ...state, ledger };
}

function closeVariancesToCogs(state: SimState, variances: ReturnType<typeof computeVariances>): SimState {
  const lines = [];
  let total = 0;
  const accountFor = {
    materialPrice: "materialPriceVariance",
    materialUsage: "materialUsageVariance",
    laborRate: "laborRateVariance",
    laborEfficiency: "laborEfficiencyVariance",
    variableOhSpending: "variableOhSpendingVariance",
    variableOhEfficiency: "variableOhEfficiencyVariance",
    fixedOhSpending: "fixedOhSpendingVariance",
    fixedOhVolume: "fixedOhVolumeVariance",
  } as const;
  const bals = balances(state.ledger);
  for (const variance of variances) {
    const account = accountFor[variance.id];
    const amount = bals[account];
    if (amount === 0) {
      continue;
    }
    total += amount;
    if (amount > 0) {
      lines.push(credit(account, amount));
    } else {
      lines.push(debit(account, -amount));
    }
  }
  if (lines.length === 0) {
    return state;
  }
  if (total > 0) {
    lines.push(debit("cogs", total));
  } else if (total < 0) {
    lines.push(credit("cogs", -total));
  }
  return {
    ...state,
    ledger: post(state.ledger, state.clock.dayNumber, "Close variances to COGS", "close", lines),
  };
}

function closeNominalToRetained(state: SimState): SimState {
  const bals = balances(state.ledger);
  const revenue = signedBalance("revenue", bals.revenue);
  const cogs = signedBalance("cogs", bals.cogs);
  const rent = signedBalance("rentExpense", bals.rentExpense);
  const other = signedBalance("otherOperatingExpense", bals.otherOperatingExpense);
  const profit = revenue - cogs - rent - other;
  const lines = [
    debit("revenue", revenue),
    credit("cogs", cogs),
    credit("rentExpense", rent),
    credit("otherOperatingExpense", other),
  ];
  if (profit >= 0) {
    lines.push(credit("retainedEarnings", profit));
  } else {
    lines.push(debit("retainedEarnings", -profit));
  }
  return {
    ...state,
    ledger: post(state.ledger, state.clock.dayNumber, "Close profit to retained earnings", "close", lines),
  };
}

function dailyCapacity(state: SimState): number {
  const regularMachine = Math.floor(
    state.industry.calendar.regularMinutesPerDay * state.crew.availability,
  );
  const cycle = Math.max(1, Math.round(state.industry.cycleMinutes / state.weekPlan.pace));
  return Math.floor(regularMachine / cycle);
}

function inboundGrams(state: SimState): number {
  return state.inbound.reduce((sum, item) => sum + item.gramsFilled, 0);
}

function remaining(invoices: readonly Invoice[]): number {
  return invoices.reduce((sum, invoice) => sum + invoice.remainingCents, 0);
}

function lastCause(state: SimState, actor: ActorId): string | null {
  return state.actors.find((item) => item.id === actor)?.lastDecisionId ?? null;
}

function emptyActuals(): PeriodActuals {
  return {
    resinReceivedGrams: 0,
    resinPurchaseCents: 0,
    resinStandardReceiptCents: 0,
    resinIssuedGrams: 0,
    resinScrappedGrams: 0,
    goodKits: 0,
    scrapKits: 0,
    shippedKits: 0,
    laborMinutesRegular: 0,
    laborMinutesOvertime: 0,
    laborMinutesIdle: 0,
    laborMinutesChangeover: 0,
    machineMinutes: 0,
    variableOhCents: 0,
    fixedOhCents: 0,
    preventiveOhCents: 0,
    revenueCents: 0,
    collectionsCents: 0,
    supplierPaymentsCents: 0,
    payrollCents: 0,
    fixedOhPaidCents: 0,
  };
}
