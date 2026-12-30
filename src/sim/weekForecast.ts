import { outsourcePackFeeCentsPerKit } from "../data/events";
import {
  inlinePackScrapAdder,
  moldCapacityMultiplier,
  packLaborEnforced,
  packLaborMinutesPerKit,
  packLaborMinutesPool,
} from "./events";
import { patchKitQty, totalFinishedKits, totalWipKits } from "./kitInventory";
import {
  kitById,
  purchasePriceCentsPerKg,
  resinGramsPerKit,
  standardCostCard,
} from "./costing";
import {
  commitPendingCrewAtRunWeek,
  commitPendingOvertimeAtRunWeek,
  crewAvailability,
  effectiveCrewAvailability,
} from "./player";
import { qualityReturnsActive } from "./qualityReturns";
import { changeoverMinutes } from "./schedule";
import {
  adjustedShipDue,
  advanceRunPlan,
  captainShipTarget,
  CAPTAIN_KIT_ID,
  kitCountForChangeover,
  TROOPER_KIT_ID,
} from "./secondKit";
import { deriveStarvation } from "./starvation";
import type { SimState } from "./types";

export type WeekForecastBottleneck =
  | "mold"
  | "pack"
  | "resin"
  | "crew-unassigned"
  | "cash"
  | "none";

export interface WeekForecastDay {
  readonly day: number;
  readonly made: number;
  readonly packed: number;
  readonly shipped: number;
  readonly limitedBy: WeekForecastBottleneck;
}

export interface WeekForecast {
  readonly dueKits: number;
  readonly projectedMade: number;
  readonly projectedShipped: number;
  readonly projectedShortfall: number;
  readonly bottleneck: WeekForecastBottleneck;
  readonly perDay: WeekForecastDay[];
  readonly projectedOtMinutes: number;
  readonly projectedOutsourceFeeCents: number;
  readonly projectedScrapKits: number;
  readonly notes: string[];
}

interface ForecastScratch {
  readonly state: SimState;
  perDay: WeekForecastDay[];
  projectedOtMinutes: number;
  projectedOutsourceFeeCents: number;
  projectedScrapKits: number;
  bottleneckVotes: Record<WeekForecastBottleneck, number>;
  notes: string[];
}

export function forecastWeek(state: SimState): WeekForecast {
  const dueKits = state.weekDue;
  if (!state.crew.assigned && state.pendingCrew.atMold === null) {
    return {
      dueKits,
      projectedMade: 0,
      projectedShipped: 0,
      projectedShortfall: dueKits,
      bottleneck: "crew-unassigned",
      perDay: emptyPerDay(state),
      projectedOtMinutes: 0,
      projectedOutsourceFeeCents: 0,
      projectedScrapKits: 0,
      notes: ["Assign mold and pack crew before running the week."],
    };
  }

  let scratch = buildForecastScratch(state);
  const daysPerWeek = scratch.state.industry.calendar.daysPerWeek;
  for (let dayIndex = 0; dayIndex < daysPerWeek; dayIndex += 1) {
    let sim = {
      ...scratch.state,
      clock: { ...scratch.state.clock, dayIndex },
    };
    if (dayIndex === 0 && !sim.weekResinOrderPlaced) {
      sim = placeResinOrderForecast(sim);
      sim = { ...sim, weekResinOrderPlaced: true };
    }
    scratch = { ...scratch, state: sim };
    scratch = receiveDeliveriesForecast(scratch);
    scratch = produceForecastDay(scratch);
    if (dayIndex === daysPerWeek - 1) {
      scratch = shipForecastDay(scratch);
    }
    sim = {
      ...scratch.state,
      starvation: deriveStarvation(scratch.state.industry, scratch.state.cashCents),
    };
    if (dayIndex < daysPerWeek - 1) {
      sim = {
        ...sim,
        clock: {
          ...sim.clock,
          dayNumber: sim.clock.dayNumber + 1,
        },
      };
    }
    scratch = { ...scratch, state: sim };
  }

  const projectedMade = scratch.state.weekMade;
  const projectedShipped = scratch.state.weekShipped;
  const projectedShortfall = Math.max(0, dueKits - projectedShipped);
  const bottleneck = pickBottleneck(scratch.bottleneckVotes, scratch.notes);

  return {
    dueKits,
    projectedMade,
    projectedShipped,
    projectedShortfall,
    bottleneck,
    perDay: scratch.perDay,
    projectedOtMinutes: scratch.projectedOtMinutes,
    projectedOutsourceFeeCents: scratch.projectedOutsourceFeeCents,
    projectedScrapKits: scratch.projectedScrapKits,
    notes: scratch.notes,
  };
}

function emptyPerDay(state: SimState): WeekForecastDay[] {
  const days = state.industry.calendar.daysPerWeek;
  return Array.from({ length: days }, (_, day) => ({
    day,
    made: 0,
    packed: 0,
    shipped: 0,
    limitedBy: "crew-unassigned" as const,
  }));
}

function buildForecastScratch(state: SimState): ForecastScratch {
  let sim = structuredClone(state);
  if (sim.pendingCrew.atMold !== null) {
    sim = commitPendingCrewAtRunWeek(sim);
  }
  if (sim.pendingOvertime.weeks > 0) {
    sim = commitPendingOvertimeAtRunWeek(sim);
  }
  const otPlanned = weeklyOtIntent(sim);
  const otDenied =
    otPlanned > 0 &&
    (!sim.starvation.overtimeAllowed ||
      sim.log.some((entry) => entry.kind === "overtime-commit-denied"));
  const notes: string[] = [];
  if (otDenied) {
    notes.push("Cash guardrail blocks overtime this week.");
  }
  return {
    state: { ...sim, weekMade: 0, weekShipped: 0, weekResinOrderPlaced: false },
    perDay: [],
    projectedOtMinutes: 0,
    projectedOutsourceFeeCents: 0,
    projectedScrapKits: 0,
    bottleneckVotes: { mold: 0, pack: 0, resin: 0, cash: 0, none: 0, "crew-unassigned": 0 },
    notes,
  };
}

function weeklyOtIntent(state: SimState): number {
  if (state.pendingOvertime.weeks > 0) {
    return state.pendingOvertime.minutesPerWeek;
  }
  if (state.overtimeCommittedWeeksRemaining > 0) {
    return state.overtimeCommittedMinutesPerWeek;
  }
  return state.weekPlan.overtimeMinutes;
}

function dedicatedPackBenchPressure(state: SimState): boolean {
  return (
    state.packaging.response === "dedicated-pack" &&
    state.clock.weekIndex >= 2 &&
    state.crew.atPack <= 1
  );
}

function pickBottleneck(
  votes: Record<WeekForecastBottleneck, number>,
  notes: string[],
): WeekForecastBottleneck {
  if (notes.some((n) => n.includes("Cash guardrail"))) {
    return "cash";
  }
  let best: WeekForecastBottleneck = "none";
  let bestScore = 0;
  for (const key of ["pack", "mold", "resin", "cash"] as const) {
    if (votes[key] > bestScore) {
      best = key;
      bestScore = votes[key];
    }
  }
  return bestScore > 0 ? best : "none";
}

function voteBottleneck(scratch: ForecastScratch, key: WeekForecastBottleneck, weight = 1): ForecastScratch {
  if (key === "crew-unassigned" || key === "none") {
    return scratch;
  }
  return {
    ...scratch,
    bottleneckVotes: {
      ...scratch.bottleneckVotes,
      [key]: scratch.bottleneckVotes[key] + weight,
    },
  };
}

function inboundGrams(state: SimState): number {
  return state.inbound.reduce((sum, item) => sum + item.gramsFilled, 0);
}

function moldCapForAvailability(state: SimState, availability: number): number {
  const regularMachine = Math.floor(
    state.industry.calendar.regularMinutesPerDay * availability,
  );
  const overtimeMinutes = dailyOvertimeMinutesForecast(state);
  const changeover = changeoverMinutes(
    kitCountForChangeover(state),
    state.machine.currentKitId,
    state.productionRun.kitId,
    state.industry.changeoverMinutes,
  );
  const downtime = maintenanceDowntimeMinutes(state);
  const machineAvailable = Math.max(0, regularMachine + overtimeMinutes - changeover - downtime);
  const cycle = Math.max(1, Math.round(state.industry.cycleMinutes / state.weekPlan.pace));
  return Math.floor((machineAvailable / cycle) * moldCapacityMultiplier(state));
}

function dailyMoldStartsCap(state: SimState, remainingGood: number, scrapRate: number): {
  readonly capacity: number;
  readonly resinCap: number;
  readonly moldCap: number;
  readonly limitedBy: WeekForecastBottleneck;
} {
  const availability = effectiveCrewAvailability(state);
  const regularMachine = Math.floor(
    state.industry.calendar.regularMinutesPerDay * availability,
  );
  const overtimeMinutes = dailyOvertimeMinutesForecast(state);
  const changeover = changeoverMinutes(
    kitCountForChangeover(state),
    state.machine.currentKitId,
    state.productionRun.kitId,
    state.industry.changeoverMinutes,
  );
  const downtime = maintenanceDowntimeMinutes(state);
  const machineAvailable = Math.max(0, regularMachine + overtimeMinutes - changeover - downtime);
  const cycle = Math.max(1, Math.round(state.industry.cycleMinutes / state.weekPlan.pace));
  const moldCap = Math.floor((machineAvailable / cycle) * moldCapacityMultiplier(state));
  const kit = kitById(state.industry, state.productionRun.kitId);
  const gramsEach = resinGramsPerKit(kit);
  const resinCap = gramsEach > 0 ? Math.floor(state.inventory.resinGrams / gramsEach) : 0;
  const remainingStarts =
    state.weekPlan.makeTarget === "capacity"
      ? moldCap
      : Math.ceil(remainingGood / Math.max(0.05, 1 - scrapRate));
  const capacity = Math.max(0, Math.min(moldCap, remainingStarts, resinCap));
  let limitedBy: WeekForecastBottleneck = "none";
  if (capacity === 0 && resinCap === 0) {
    limitedBy = "resin";
  } else if (capacity < moldCap && resinCap <= moldCap) {
    limitedBy = resinCap < moldCap ? "resin" : "mold";
  } else if (capacity < moldCap) {
    limitedBy = "mold";
  }
  if (weeklyOtIntent(state) > 0 && overtimeMinutes === 0 && moldCap < remainingStarts) {
    limitedBy = "cash";
  }
  return { capacity, resinCap, moldCap, limitedBy };
}

function maintenanceDowntimeMinutes(state: SimState): number {
  const deferred = state.playerMaintenanceDefer || state.starvation.maintenanceDeferred;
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

function scrapRateFor(state: SimState): number {
  return Math.min(
    0.6,
    state.industry.baseScrapRate +
      inlinePackScrapAdder(state) +
      (qualityReturnsActive(state) ? 0 : state.weekPlan.scrapBias) +
      state.starvation.scrapAdder +
      Math.max(0, state.weekPlan.pace - 1) * state.industry.paceScrapPerTenth * 10,
  );
}

function placeResinOrderForecast(state: SimState): SimState {
  const fillRate = state.starvation.deliveryFillRate;
  const planKit = state.productionRun.kitId;
  const card = standardCostCard(state.industry, planKit);
  const plannedKits =
    state.weekPlan.makeTarget === "capacity"
      ? forecastDailyCapacity(state) * state.industry.calendar.daysPerWeek
      : state.weekPlan.makeTarget;
  const leadCoverKits = Math.ceil(forecastDailyCapacity(state) * state.industry.supplierLeadDays);
  const needGrams =
    Math.ceil((plannedKits + leadCoverKits) * card.resinGrams * 1.08) +
    state.industry.safetyResinGrams +
    state.weekPlan.materialRefillGrams -
    state.inventory.resinGrams -
    inboundGrams(state);
  if (needGrams <= 0) {
    return state;
  }
  const delivery = {
    id: `fd${state.clock.dayNumber}`,
    arriveDay: state.clock.dayNumber + state.industry.supplierLeadDays,
    gramsOrdered: needGrams,
    gramsFilled: Math.floor(needGrams * fillRate),
    priceCentsPerKg: purchasePriceCentsPerKg(state.industry.materials[0]),
  };
  return { ...state, inbound: [...state.inbound, delivery] };
}

function dailyOvertimeMinutesForecast(state: SimState): number {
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
  if (state.playerOverridesOvertime || state.overtimeCommittedWeeksRemaining > 0) {
    return Math.floor(weekly / state.industry.calendar.daysPerWeek);
  }
  return weekly;
}

function forecastDailyCapacity(state: SimState): number {
  const regularMachine = Math.floor(
    state.industry.calendar.regularMinutesPerDay * effectiveCrewAvailability(state),
  );
  const cycle = Math.max(1, Math.round(state.industry.cycleMinutes / state.weekPlan.pace));
  return Math.floor((regularMachine / cycle) * moldCapacityMultiplier(state));
}

function receiveDeliveriesForecast(scratch: ForecastScratch): ForecastScratch {
  const state = scratch.state;
  const due = state.inbound.filter((item) => item.arriveDay === state.clock.dayNumber);
  if (due.length === 0) {
    return scratch;
  }
  let next = state;
  for (const delivery of due) {
    if (delivery.gramsFilled <= 0) {
      continue;
    }
    next = {
      ...next,
      inventory: {
        ...next.inventory,
        resinGrams: next.inventory.resinGrams + delivery.gramsFilled,
      },
    };
  }
  return {
    ...scratch,
    state: {
      ...next,
      inbound: next.inbound.filter((item) => item.arriveDay !== state.clock.dayNumber),
    },
  };
}

function produceForecastDay(scratch: ForecastScratch): ForecastScratch {
  let state = scratch.state;
  const run = state.productionRun;
  const scrapRate = scrapRateFor(state);
  const remainingGood =
    state.weekPlan.makeTarget === "capacity"
      ? Number.MAX_SAFE_INTEGER / 4
      : Math.max(0, state.weekPlan.makeTarget - state.weekMade);
  const caps = dailyMoldStartsCap(state, remainingGood, scrapRate);
  const starts = caps.capacity;
  const scrap = Math.round(starts * scrapRate);
  const good = Math.max(0, starts - scrap);

  const otDay = dailyOvertimeMinutesForecast(state);
  let nextScratch = scratch;
  if (otDay > 0) {
    nextScratch = {
      ...nextScratch,
      projectedOtMinutes: nextScratch.projectedOtMinutes + otDay,
    };
  }
  if (caps.limitedBy !== "none") {
    nextScratch = voteBottleneck(nextScratch, caps.limitedBy, starts > 0 ? 1 : 2);
  }
  const idealAtMold = Math.max(1, state.crew.headcount - 1);
  const idealAvail = crewAvailability(idealAtMold, 1, state.crew.headcount);
  const idealMoldCap = moldCapForAvailability(state, idealAvail);
  if (caps.moldCap < idealMoldCap - 1) {
    nextScratch = voteBottleneck(nextScratch, "mold", 3);
  }

  const kit = kitById(state.industry, run.kitId);
  const gramsEach = resinGramsPerKit(kit);
  const issuedGrams = starts * gramsEach;
  let kitsInv = state.inventory.kits;
  kitsInv = patchKitQty(kitsInv, kit.id, { wip: (kitsInv[kit.id]?.wip ?? 0) + good });

  let packMinutesLeft = Number.MAX_SAFE_INTEGER;
  if (packLaborEnforced(state)) {
    packMinutesLeft = packLaborMinutesPool(state);
  }
  const packOrder = [...state.industry.kits].sort((a, b) => {
    const aw = kitsInv[a.id]?.wip ?? 0;
    const bw = kitsInv[b.id]?.wip ?? 0;
    return bw - aw;
  });
  let packed = 0;
  let packLimited = false;
  for (const packKit of packOrder) {
    const wipHere = kitsInv[packKit.id]?.wip ?? 0;
    if (wipHere <= 0 || packMinutesLeft <= 0) {
      continue;
    }
    const perKitMin = packLaborMinutesPerKit(state, packKit);
    const cap =
      perKitMin <= 0 ? wipHere : Math.min(wipHere, Math.floor(packMinutesLeft / perKitMin));
    if (cap <= 0) {
      packLimited = true;
      continue;
    }
    packMinutesLeft -= cap * Math.max(1, perKitMin);
    kitsInv = patchKitQty(kitsInv, packKit.id, {
      wip: wipHere - cap,
      finished: (kitsInv[packKit.id]?.finished ?? 0) + cap,
    });
    packed += cap;
  }
  const wipLeft = totalWipKits(kitsInv);
  if (
    packLaborEnforced(state) &&
    wipLeft > 0 &&
    (packMinutesLeft <= 0 || packed < good)
  ) {
    packLimited = true;
  }
  if (packLimited) {
    nextScratch = voteBottleneck(nextScratch, "pack", Math.max(1, wipLeft + 2));
  }
  if (dedicatedPackBenchPressure(state)) {
    nextScratch = voteBottleneck(nextScratch, "pack", 6);
  }

  let outsourceFee = 0;
  if (state.packaging.response === "outsource-pack" && packed > 0) {
    outsourceFee = packed * outsourcePackFeeCentsPerKit;
  }

  const nextRun = advanceRunPlan(state, run, good);
  const maintenanceDeferred = state.playerMaintenanceDefer || state.starvation.maintenanceDeferred;
  const wearDelta = maintenanceDeferred ? 2 : 0;
  state = {
    ...state,
    inventory: {
      resinGrams: state.inventory.resinGrams - issuedGrams,
      wipKits: totalWipKits(kitsInv),
      finishedKits: totalFinishedKits(kitsInv),
      kits: kitsInv,
    },
    machine: { ...state.machine, wear: state.machine.wear + wearDelta, currentKitId: kit.id },
    productionRun: nextRun,
    weekMade: state.weekMade + packed,
  };

  const dayIndex = state.clock.dayIndex;
  const limitedBy: WeekForecastBottleneck = packLimited
    ? "pack"
    : caps.limitedBy === "none" && starts === 0
      ? "none"
      : caps.limitedBy;

  return {
    ...nextScratch,
    state,
    projectedScrapKits: nextScratch.projectedScrapKits + scrap,
    projectedOutsourceFeeCents: nextScratch.projectedOutsourceFeeCents + outsourceFee,
    perDay: [
      ...nextScratch.perDay,
      {
        day: dayIndex,
        made: good,
        packed,
        shipped: 0,
        limitedBy,
      },
    ],
  };
}

function shipForecastDay(scratch: ForecastScratch): ForecastScratch {
  const state = scratch.state;
  const remainingDue = adjustedShipDue(state, state.weekDue - state.weekShipped);
  if (remainingDue <= 0) {
    return scratch;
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
    return scratch;
  }
  for (const row of [
    { kitId: TROOPER_KIT_ID, qty: shipTrooper },
    { kitId: CAPTAIN_KIT_ID, qty: shipCaptain },
  ]) {
    if (row.qty <= 0) {
      continue;
    }
    kitsInv = patchKitQty(kitsInv, row.kitId, {
      finished: Math.max(0, (kitsInv[row.kitId]?.finished ?? 0) - row.qty),
    });
  }
  const nextState: SimState = {
    ...state,
    inventory: {
      ...state.inventory,
      finishedKits: totalFinishedKits(kitsInv),
      kits: kitsInv,
    },
    weekShipped: state.weekShipped + shipped,
  };
  const lastDay = scratch.perDay[scratch.perDay.length - 1];
  const perDay =
    lastDay === undefined
      ? scratch.perDay
      : [...scratch.perDay.slice(0, -1), { ...lastDay, shipped }];
  return { ...scratch, state: nextState, perDay };
}

/** Apply staged crew on a copy for planning-time forecast (exported for tests). */
export function forecastCrewFromPending(state: SimState): SimState["crew"] {
  const atMold = state.pendingCrew.atMold;
  if (atMold === null) {
    return state.crew;
  }
  const atPack = state.crew.headcount - atMold;
  return {
    ...state.crew,
    assigned: true,
    atMold,
    atPack,
    availability: crewAvailability(atMold, atPack, state.crew.headcount),
  };
}