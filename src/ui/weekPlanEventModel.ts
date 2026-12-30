import { crewAssignmentComplete } from "../sim/player";
import { isWeekPlanLocked } from "../sim/weekPlan";
import type { SimState } from "../sim/types";

export type WeekEventKind = "packaging" | "secondKit" | "qualityReturns";

/** Mid-week label on answered event rows (week plan locked, playback visible). */
export const EVENT_SUMMARY_COMMITTED_LABEL = "Committed";

export const WEEK_EVENT_ORDER: readonly WeekEventKind[] = [
  "packaging",
  "secondKit",
  "qualityReturns",
] as const;

export function weekEventPending(state: SimState, kind: WeekEventKind): boolean {
  switch (kind) {
    case "packaging":
      return state.packaging.arrived && state.packaging.response === null;
    case "secondKit":
      return state.secondKit.arrived && state.secondKit.response === null;
    case "qualityReturns":
      return state.qualityReturns.arrived && state.qualityReturns.response === null;
  }
}

export function weekEventAnswered(state: SimState, kind: WeekEventKind): boolean {
  switch (kind) {
    case "packaging":
      return state.packaging.arrived && state.packaging.response !== null;
    case "secondKit":
      return state.secondKit.arrived && state.secondKit.response !== null;
    case "qualityReturns":
      return state.qualityReturns.arrived && state.qualityReturns.response !== null;
  }
}

export function pendingWeekEvents(state: SimState): WeekEventKind[] {
  return WEEK_EVENT_ORDER.filter((kind) => weekEventPending(state, kind));
}

export function answeredWeekEvents(state: SimState): WeekEventKind[] {
  return WEEK_EVENT_ORDER.filter((kind) => weekEventAnswered(state, kind));
}

export function runWeekBlockedByEvents(state: SimState): {
  blocked: boolean;
  reason: string;
} {
  const pending = pendingWeekEvents(state);
  if (pending.length === 0) {
    return { blocked: false, reason: "" };
  }
  return { blocked: true, reason: "Answer the event first" };
}

export function runWeekBlockedByCrew(state: SimState): {
  blocked: boolean;
  reason: string;
} {
  if (crewAssignmentComplete(state)) {
    return { blocked: false, reason: "" };
  }
  return { blocked: true, reason: "Place your crew first" };
}

/** Week-plan Run week guard; keep separate from handler body for rebase with overtime draft PRs. */
export function canRunWeek(state: SimState): boolean {
  return pendingWeekEvents(state).length === 0 && crewAssignmentComplete(state);
}

/** Single Run week gate line for the plan panel. */
export function runWeekGateReason(state: SimState): string {
  const events = runWeekBlockedByEvents(state);
  const crew = runWeekBlockedByCrew(state);
  if (events.blocked && crew.blocked) {
    return "Place your crew and answer the event";
  }
  if (events.blocked) {
    return events.reason;
  }
  if (crew.blocked) {
    return crew.reason;
  }
  return "";
}

/** True once the week is running (`clock.dayIndex > 0`); UI must not reopen event change modals. */
export function eventResponsesLockedForUi(state: SimState): boolean {
  return isWeekPlanLocked(state);
}