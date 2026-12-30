import {
  distributorCaptainShipShare,
  distributorSecondKitEvent,
  type SecondKitResponseId,
} from "../data/events";
import { log } from "./actors";
import { setPendingCrewAtMold } from "./player";
import { assertWeekPlanEditable } from "./weekPlan";
import type { SimState } from "./types";

export type { SecondKitResponseId };

export const TROOPER_KIT_ID = "trooper";
export const CAPTAIN_KIT_ID = "captain";

export function secondKitArrived(state: SimState): boolean {
  return state.secondKit.arrived;
}

export function captainLineActive(state: SimState): boolean {
  return (
    state.secondKit.arrived &&
    state.secondKit.response !== null &&
    state.secondKit.response !== "decline-premium"
  );
}

export function kitCountForChangeover(state: SimState): number {
  return captainLineActive(state) ? 2 : 1;
}

export function captainShipTarget(state: SimState, dueKits: number): number {
  if (!captainLineActive(state)) {
    return 0;
  }
  return Math.min(dueKits, Math.round(dueKits * distributorCaptainShipShare));
}

export function adjustedShipDue(state: SimState, dueKits: number): number {
  if (state.secondKit.response === "decline-premium" && state.secondKit.arrived) {
    return Math.max(0, Math.floor(dueKits * 0.9));
  }
  return dueKits;
}

export function defaultBatchKits(response: SecondKitResponseId): number {
  if (response === "long-runs") {
    return 80;
  }
  if (response === "short-batches") {
    return 15;
  }
  return 9999;
}

export function defaultSecondKitResponse(strategy: SimState["strategy"]): SecondKitResponseId {
  if (strategy === "greedy-build-ahead") {
    return "long-runs";
  }
  if (strategy === "scrap-overtime") {
    return "short-batches";
  }
  return "decline-premium";
}

export function setSecondKitResponse(state: SimState, responseId: SecondKitResponseId): SimState {
  assertWeekPlanEditable(state);
  const prior = state.secondKit.response;
  const batchKits = responseId === "decline-premium" ? 9999 : defaultBatchKits(responseId);
  const runOrder = responseId === "short-batches" ? ("alternate" as const) : ("trooper-first" as const);
  let next: SimState = {
    ...state,
    secondKit: {
      ...state.secondKit,
      response: responseId,
      hintSeen: true,
    },
    weekPlan: {
      ...state.weekPlan,
      batchKits,
      runOrder,
    },
  };
  next = { ...next, productionRun: initRunPlan(next) };
  if (responseId === "long-runs") {
    next = setPendingCrewAtMold(next, Math.min(next.crew.headcount - 1, next.crew.atMold + 1));
  }
  const def = distributorSecondKitEvent.responses.find((item) => item.id === responseId);
  const detail = def?.summary ?? responseId;
  const cause = state.actors.find((a) => a.id === "sales")?.lastDecisionId ?? null;
  if (prior === null) {
    next = log(next, "sales", "event-response", cause, detail);
  } else if (prior !== responseId) {
    next = log(
      next,
      "sales",
      "event-response-switch",
      cause,
      `Switched from ${prior} to ${responseId}: ${detail}`,
    );
  }
  return next;
}

export function shouldShowSecondKitPanel(state: SimState): boolean {
  return state.secondKit.arrived;
}

export interface RunPlan {
  readonly kitId: string;
  readonly nextKitId: string;
  readonly batchRemaining: number;
}

export function initRunPlan(state: SimState): RunPlan {
  const first =
    state.weekPlan.runOrder === "captain-first" && captainLineActive(state)
      ? CAPTAIN_KIT_ID
      : TROOPER_KIT_ID;
  const second =
    state.weekPlan.runOrder === "alternate" && captainLineActive(state)
      ? first === TROOPER_KIT_ID
        ? CAPTAIN_KIT_ID
        : TROOPER_KIT_ID
      : first === TROOPER_KIT_ID && captainLineActive(state)
        ? CAPTAIN_KIT_ID
        : TROOPER_KIT_ID;
  return {
    kitId: captainLineActive(state) ? first : TROOPER_KIT_ID,
    nextKitId: second,
    batchRemaining: captainLineActive(state) ? state.weekPlan.batchKits : 9999,
  };
}

/** After a production day, update batch counter and maybe switch planned kit. */
export function advanceRunPlan(state: SimState, run: RunPlan, moldedGood: number): RunPlan {
  if (!captainLineActive(state) || moldedGood <= 0) {
    return run;
  }
  let batchRemaining = Math.max(0, run.batchRemaining - moldedGood);
  let kitId = run.kitId;
  let nextKitId = run.nextKitId;
  if (batchRemaining <= 0) {
    kitId = run.nextKitId;
    nextKitId =
      state.weekPlan.runOrder === "alternate"
        ? kitId === TROOPER_KIT_ID
          ? CAPTAIN_KIT_ID
          : TROOPER_KIT_ID
        : kitId === TROOPER_KIT_ID
          ? CAPTAIN_KIT_ID
          : TROOPER_KIT_ID;
    batchRemaining = state.weekPlan.batchKits;
  }
  return { kitId, nextKitId, batchRemaining };
}