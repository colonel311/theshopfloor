import {
  dedicatedPackBenchMinutesPerKit,
  distributorSecondKitEvent,
  inlinePackLaborMultiplier,
  inlinePackMoldCapacityMultiplier,
  inlinePackMoldLaborMultiplier,
  inlinePackScrapRateAdder,
  monthOneEvents,
  outsourcePackFeeCentsPerKit,
  qualityReturnsCrisisEvent,
  retailerPackagingEvent,
  type PackagingResponseId,
  type SecondKitResponseId,
} from "../data/events";
import type { KitDef } from "../data/miniatures";
import { kitById } from "./costing";
import { log } from "./actors";
import { credit, debit, post } from "./ledger";
import { asCents, centsToUnits } from "./money";
import { presentCrewAtMold, presentCrewAtPack } from "./absenteeism";
import { crewAvailability } from "./player";
import { assertWeekPlanEditable } from "./weekPlan";
import {
  defaultQualityReturnsResponse,
  setQualityReturnsResponse,
} from "./qualityReturns";
import {
  defaultSecondKitResponse,
  setSecondKitResponse,
  TROOPER_KIT_ID,
} from "./secondKit";
import type { SimState, StrategyId } from "./types";

export type { PackagingResponseId };

export interface SimCreateOptions {
  /** Headless month sims stage strategy crew on week 1 before the first Run week. */
  readonly applyHeadlessStrategyCrew?: boolean;
  /** Headless month sims auto-pick event responses when an event arrives. */
  readonly autoEventDefaults?: boolean;
  readonly packagingResponseOverride?: PackagingResponseId;
  readonly secondKitResponseOverride?: SecondKitResponseId;
  readonly qualityReturnsResponseOverride?: import("../data/events").QualityReturnsResponseId;
  /** Reference runs in tests: keep full journals and event log. */
  readonly disableStorageCompaction?: boolean;
}

export function packagingResponseActive(state: SimState): boolean {
  return state.packaging.response !== null;
}

/** Pack labor applies from day 1; outsource is the only zero-labor pack path. */
export function packLaborEnforced(state: SimState): boolean {
  return state.packaging.response !== "outsource-pack";
}

/** Share of the day’s labor pool that can pack kits (inline uses the whole team on the line). */
export function packLaborShare(state: SimState): number {
  if (packagingResponseActive(state) && state.packaging.response === "inline-pack") {
    return 1;
  }
  return presentCrewAtPack(state) / Math.max(1, state.crew.headcount);
}

function packLaborMinutesPoolNoAbsence(state: SimState): number {
  const atMold = state.crew.atMold;
  const atPack = state.crew.atPack;
  const avail = crewAvailability(atMold, atPack, state.crew.headcount);
  const dayMin = state.industry.calendar.regularMinutesPerDay * avail;
  if (packagingResponseActive(state) && state.packaging.response === "inline-pack") {
    return Math.floor(dayMin * state.crew.headcount);
  }
  return Math.floor(dayMin * Math.max(1, atPack));
}

export function packLaborMinutesPool(state: SimState): number {
  if (!state.crew.assigned) {
    return 0;
  }
  const atMold = state.crew.atMold;
  const atPack = state.crew.atPack;
  if (packagingResponseActive(state) && state.packaging.response === "inline-pack") {
    const assignedHands = atMold + atPack;
    const presentHands = presentCrewAtMold(state) + presentCrewAtPack(state);
    if (presentHands <= 0 || assignedHands <= 0) {
      return 0;
    }
    const mainNoAbsence = packLaborMinutesPoolNoAbsence(state);
    return Math.floor(mainNoAbsence * (presentHands / assignedHands));
  }
  const presentPack = presentCrewAtPack(state);
  if (presentPack <= 0 || atPack <= 0) {
    return 0;
  }
  const mainNoAbsence = packLaborMinutesPoolNoAbsence(state);
  return Math.floor(mainNoAbsence * (presentPack / atPack));
}

export function packLaborMinutesPerKit(state: SimState, kit: KitDef): number {
  const packStep = kit.routing.find((step) => step.stationId === "pack");
  const base = packStep?.laborMinutes ?? 0;
  if (state.packaging.response === "outsource-pack") {
    return 0;
  }
  if (packagingResponseActive(state) && state.packaging.response === "inline-pack") {
    return Math.max(1, Math.round(base * inlinePackLaborMultiplier));
  }
  if (packagingResponseActive(state) && state.packaging.response === "dedicated-pack") {
    const kitId = kit.id as "trooper" | "captain";
    const bench = dedicatedPackBenchMinutesPerKit[kitId];
    return bench !== undefined ? bench : base;
  }
  return base;
}

export function dailyPackCapacity(state: SimState): number {
  if (state.packaging.response === "outsource-pack") {
    return Number.MAX_SAFE_INTEGER;
  }
  const kit = kitById(state.industry, TROOPER_KIT_ID);
  const perKit = packLaborMinutesPerKit(state, kit);
  if (perKit <= 0) {
    return Number.MAX_SAFE_INTEGER;
  }
  const packMinutes = packLaborMinutesPool(state);
  return Math.floor(packMinutes / perKit);
}

export function defaultPackagingResponse(strategy: StrategyId): PackagingResponseId {
  if (strategy === "scrap-overtime") {
    return "dedicated-pack";
  }
  return "outsource-pack";
}

export function setPackagingResponse(
  state: SimState,
  responseId: PackagingResponseId,
): SimState {
  assertWeekPlanEditable(state);
  const prior = state.packaging.response;
  let next: SimState = {
    ...state,
    packaging: {
      ...state.packaging,
      response: responseId,
      hintSeen: true,
    },
  };
  const def = retailerPackagingEvent.responses.find((item) => item.id === responseId);
  const detail = def?.summary ?? responseId;
  if (prior === null) {
    next = log(next, "customers", "event-response", lastCustomerCause(next), detail);
  } else if (prior !== responseId) {
    next = log(
      next,
      "customers",
      "event-response-switch",
      lastCustomerCause(next),
      `Switched from ${prior} to ${responseId}: ${detail}`,
    );
  }
  return next;
}

export function postOutsourcePackFee(state: SimState, kits: number): SimState {
  if (state.packaging.response !== "outsource-pack" || kits <= 0) {
    return state;
  }
  const fee = asCents(kits * outsourcePackFeeCentsPerKit);
  const feeUnits = centsToUnits(fee);
  const invoice = {
    id: `pkg${state.clock.dayNumber}-${state.nextEvent}`,
    dueDay: state.clock.dayNumber + state.industry.terms.supplierDays,
    amountCents: fee,
    remainingCents: fee,
  };
  return {
    ...state,
    payables: [...state.payables, invoice],
    actuals: {
      ...state.actuals,
      packagingFeeCents: asCents(state.actuals.packagingFeeCents + fee),
    },
    ledger: post(
      state.ledger,
      state.clock.dayNumber,
      "Outsourced retail packaging",
      lastCustomerCause(state) ?? "pack-outsource",
      [debit("outsourcePackVariance", feeUnits), credit("payables", feeUnits)],
    ),
  };
}

/** Fire due events at week start; apply headless defaults when configured. */
export function processWeekStartEvents(state: SimState): SimState {
  const weekIndex = state.clock.weekIndex;
  let next = state;
  for (const event of monthOneEvents) {
    if (weekIndex < event.earliestWeekIndex) {
      continue;
    }
    if (event.id === retailerPackagingEvent.id && !next.packaging.arrived) {
      next = {
        ...next,
        packaging: { ...next.packaging, arrived: true },
      };
      next = log(
        next,
        event.actor,
        "event-arrival",
        next.actors.find((a) => a.id === event.actor)?.lastDecisionId ?? null,
        event.description,
      );
    }
    if (event.id === distributorSecondKitEvent.id && !next.secondKit.arrived) {
      next = {
        ...next,
        secondKit: { ...next.secondKit, arrived: true },
      };
      next = log(
        next,
        event.actor,
        "event-arrival",
        next.actors.find((a) => a.id === event.actor)?.lastDecisionId ?? null,
        event.description,
      );
    }
    if (event.id === qualityReturnsCrisisEvent.id && !next.qualityReturns.arrived) {
      next = {
        ...next,
        qualityReturns: { ...next.qualityReturns, arrived: true },
      };
      next = log(
        next,
        event.actor,
        "event-arrival",
        next.actors.find((a) => a.id === event.actor)?.lastDecisionId ?? null,
        event.description,
      );
    }
  }
  if (
    next.autoEventDefaults &&
    next.packaging.arrived &&
    next.packaging.response === null &&
    next.packagingResponseOverride
  ) {
    next = setPackagingResponse(next, next.packagingResponseOverride);
  } else if (
    next.autoEventDefaults &&
    next.packaging.arrived &&
    next.packaging.response === null
  ) {
    next = setPackagingResponse(next, defaultPackagingResponse(next.strategy));
  }
  if (
    next.autoEventDefaults &&
    next.secondKit.arrived &&
    next.secondKit.response === null &&
    next.secondKitResponseOverride
  ) {
    next = setSecondKitResponse(next, next.secondKitResponseOverride);
  } else if (
    next.autoEventDefaults &&
    next.secondKit.arrived &&
    next.secondKit.response === null
  ) {
    next = setSecondKitResponse(next, defaultSecondKitResponse(next.strategy));
  }
  if (
    next.autoEventDefaults &&
    next.qualityReturns.arrived &&
    next.qualityReturns.response === null &&
    next.qualityReturnsResponseOverride
  ) {
    next = setQualityReturnsResponse(next, next.qualityReturnsResponseOverride);
  } else if (
    next.autoEventDefaults &&
    next.qualityReturns.arrived &&
    next.qualityReturns.response === null
  ) {
    next = setQualityReturnsResponse(next, defaultQualityReturnsResponse(next.strategy));
  }
  return next;
}

export function shouldShowPackagingPanel(state: SimState): boolean {
  return state.packaging.arrived;
}

function lastCustomerCause(state: SimState): string | null {
  return state.actors.find((item) => item.id === "customers")?.lastDecisionId ?? null;
}

export function moldCapacityMultiplier(state: SimState): number {
  if (packagingResponseActive(state) && state.packaging.response === "inline-pack") {
    return inlinePackMoldCapacityMultiplier;
  }
  return 1;
}

export function inlinePackScrapAdder(state: SimState): number {
  if (packagingResponseActive(state) && state.packaging.response === "inline-pack") {
    return inlinePackScrapRateAdder;
  }
  return 0;
}

export function inlinePackMoldLaborMultiplierFor(state: SimState): number {
  if (packagingResponseActive(state) && state.packaging.response === "inline-pack") {
    return inlinePackMoldLaborMultiplier;
  }
  return 1;
}

export function packPressureRatio(state: SimState, wipKits: number): number {
  const cap = dailyPackCapacity(state);
  if (cap >= Number.MAX_SAFE_INTEGER / 2) {
    return 0;
  }
  return cap > 0 ? wipKits / cap : wipKits > 0 ? 2 : 0;
}