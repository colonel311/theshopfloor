import { presentCrewAtMold, presentCrewAtPack } from "./absenteeism";
import type { PendingCrewPlan, PendingOvertimePlan, SimState, StrategyId, WeekPlan } from "./types";
import { log } from "./actors";
import { assertFloorTweaksAllowed } from "./scene";
import { assertWeekPlanEditable } from "./weekPlan";
import {
  clampMoraleScore,
  OVERTIME_MORALE_TUNING,
  overtimeCommitMoraleHit,
} from "./overtimeMorale";

const PACE_MIN = 0.7;
const PACE_MAX = 1.4;
export const DEFAULT_OVERTIME_MINUTES_PER_WEEK = 60;
export { OVERTIME_MORALE_TUNING, overtimeCommitMoraleHit } from "./overtimeMorale";

export function emptyPendingOvertimePlan(): PendingOvertimePlan {
  return { weeks: 0, minutesPerWeek: DEFAULT_OVERTIME_MINUTES_PER_WEEK };
}

export function emptyPendingCrewPlan(): PendingCrewPlan {
  return { atMold: null };
}

export function crewAssignmentComplete(state: SimState): boolean {
  const atMold = state.pendingCrew.atMold;
  if (atMold === null) {
    return false;
  }
  return atMold >= 1 && atMold <= state.crew.headcount - 1;
}

export function stagedAtMold(state: SimState): number | null {
  return state.pendingCrew.atMold;
}

export function setPendingCrewAtMold(state: SimState, atMold: number): SimState {
  assertWeekPlanEditable(state);
  const headcount = state.crew.headcount;
  const target = Math.floor(atMold);
  if (target < 1 || target > headcount - 1) {
    return { ...state, pendingCrew: emptyPendingCrewPlan() };
  }
  return {
    ...state,
    pendingCrew: {
      atMold: target,
    },
  };
}

/** Applies staged crew split once at Run week; clears pending either way. */
export function commitPendingCrewAtRunWeek(state: SimState): SimState {
  assertWeekPlanEditable(state);
  const pending = state.pendingCrew.atMold;
  if (pending === null) {
    return state;
  }
  const atMold = pending;
  const atPack = state.crew.headcount - atMold;
  return {
    ...state,
    crew: {
      ...state.crew,
      assigned: true,
      atMold,
      atPack,
      availability: crewAvailability(atMold, atPack, state.crew.headcount),
    },
    pendingCrew: emptyPendingCrewPlan(),
  };
}

export function unassignedCrew(headcount: number): SimState["crew"] {
  return {
    headcount,
    assigned: false,
    atMold: 0,
    atPack: 0,
    morale: OVERTIME_MORALE_TUNING.moraleStart,
    availability: 0,
  };
}

export function defaultCrew(headcount: number): SimState["crew"] {
  const atMold = Math.max(2, headcount - 1);
  const atPack = headcount - atMold;
  return {
    headcount,
    assigned: true,
    atMold,
    atPack,
    morale: OVERTIME_MORALE_TUNING.moraleStart,
    availability: crewAvailability(atMold, atPack, headcount),
  };
}

export function strategyHeadlessAtMold(strategy: StrategyId, headcount: number): number {
  if (strategy === "scrap-overtime") {
    return Math.max(1, headcount - 2);
  }
  return Math.max(1, headcount - 1);
}

export function draftPendingCrewFromCommitted(state: SimState): PendingCrewPlan {
  if (!state.crew.assigned) {
    return emptyPendingCrewPlan();
  }
  return { atMold: state.crew.atMold };
}

export function effectiveCrewAvailability(state: SimState): number {
  if (!state.crew.assigned) {
    return 0;
  }
  const atMold = presentCrewAtMold(state);
  const atPack = presentCrewAtPack(state);
  return crewAvailability(atMold, atPack, state.crew.headcount);
}

export function crewAvailability(atMold: number, atPack: number, headcount: number): number {
  if (headcount <= 0) {
    return 0;
  }
  const moldNeed = Math.max(1, Math.ceil(headcount * 0.55));
  const packNeed = Math.max(1, Math.floor(headcount * 0.45));
  const moldFactor = Math.min(1, atMold / moldNeed);
  const packFactor = Math.min(1, atPack / packNeed);
  return Math.min(1, moldFactor * packFactor);
}

export function defaultWeekPlan(state: SimState): WeekPlan {
  const due = state.weekDue;
  const finished = state.inventory.finishedKits;
  const scheduleTrue = Math.max(0, due - finished);
  return {
    makeTarget: scheduleTrue,
    overtimeMinutes: 0,
    pace: 1,
    scrapBias: 0,
    materialRefillGrams: 0,
    batchKits: 9999,
    runOrder: "trooper-first",
  };
}

export function applyWeekPlan(state: SimState, patch: Partial<WeekPlan>): SimState {
  assertWeekPlanEditable(state);
  const base = state.weekPlan;
  const lockedOt = state.overtimeCommittedWeeksRemaining > 0;
  const overtimeMinutes = lockedOt
    ? base.overtimeMinutes
    : patch.overtimeMinutes !== undefined
      ? clamp(patch.overtimeMinutes, 0, 240)
      : base.overtimeMinutes;
  const next: WeekPlan = {
    makeTarget: patch.makeTarget ?? base.makeTarget,
    overtimeMinutes,
    pace: clamp(patch.pace ?? base.pace, PACE_MIN, PACE_MAX),
    scrapBias: clamp(patch.scrapBias ?? base.scrapBias, -0.05, 0.25),
    materialRefillGrams: Math.max(0, patch.materialRefillGrams ?? base.materialRefillGrams),
    batchKits: Math.max(1, patch.batchKits ?? base.batchKits),
    runOrder: patch.runOrder ?? base.runOrder,
  };
  return {
    ...state,
    weekPlan: next,
    playerOverridesMakeTarget:
      patch.makeTarget !== undefined ? true : state.playerOverridesMakeTarget,
    playerOverridesOvertime:
      patch.overtimeMinutes !== undefined && !lockedOt
        ? true
        : state.playerOverridesOvertime,
    playerOverridesRefill:
      patch.materialRefillGrams !== undefined ? true : state.playerOverridesRefill,
  };
}

export function weeklyOvertimeMinutes(state: SimState): number {
  if (state.overtimeCommittedWeeksRemaining > 0) {
    return state.overtimeCommittedMinutesPerWeek;
  }
  return state.weekPlan.overtimeMinutes;
}

export function setPendingOvertimeWeeks(
  state: SimState,
  weeks: number,
  minutesPerWeek = DEFAULT_OVERTIME_MINUTES_PER_WEEK,
): SimState {
  assertWeekPlanEditable(state);
  const w = Math.max(0, Math.floor(weeks));
  const minutes = clamp(minutesPerWeek, 1, 240);
  return {
    ...state,
    pendingOvertime:
      w > 0
        ? { weeks: w, minutesPerWeek: minutes }
        : emptyPendingOvertimePlan(),
  };
}

/** Applies staged overtime once at Run week; clears pending either way. */
export function commitPendingOvertimeAtRunWeek(state: SimState): SimState {
  assertWeekPlanEditable(state);
  const pending = state.pendingOvertime;
  let next: SimState = { ...state, pendingOvertime: emptyPendingOvertimePlan() };
  if (pending.weeks > 0) {
    next = commitOvertimeWeeks(state, pending.weeks, pending.minutesPerWeek);
    next = { ...next, pendingOvertime: emptyPendingOvertimePlan() };
  }
  return next;
}

export function commitOvertimeWeeks(
  state: SimState,
  weeks: number,
  minutesPerWeek = DEFAULT_OVERTIME_MINUTES_PER_WEEK,
): SimState {
  assertWeekPlanEditable(state);
  const addWeeks = Math.max(1, Math.floor(weeks));
  const minutes = clamp(minutesPerWeek, 1, 240);
  if (minutes > 0 && !state.starvation.overtimeAllowed) {
    return log(
      state,
      "finance",
      "overtime-commit-denied",
      state.actors.find((item) => item.id === "finance")?.lastDecisionId ?? null,
      "Overtime block commit denied by cash guardrail",
    );
  }
  if (minutes > 0 && state.starvation.systemsBlocked) {
    return log(
      state,
      "finance",
      "systems-blocked",
      state.actors.find((item) => item.id === "finance")?.lastDecisionId ?? null,
      "System investments held by cash guardrail",
    );
  }
  const committedMinutes =
    state.overtimeCommittedWeeksRemaining > 0
      ? state.overtimeCommittedMinutesPerWeek
      : minutes;
  const moraleDelta = overtimeCommitMoraleHit(
    state.consecutiveOvertimeCommits,
    addWeeks,
  );
  const repeatLabel =
    state.consecutiveOvertimeCommits <= 0 ? "planned flat" : "repeat ramp";
  let next: SimState = {
    ...state,
    overtimeCommittedWeeksRemaining: state.overtimeCommittedWeeksRemaining + addWeeks,
    overtimeCommittedMinutesPerWeek: committedMinutes,
    weekPlan: { ...state.weekPlan, overtimeMinutes: committedMinutes },
    playerOverridesOvertime: true,
    consecutiveOvertimeCommits: state.consecutiveOvertimeCommits + 1,
  };
  const morale = clampMoraleScore(next.crew.morale + moraleDelta);
  next = {
    ...next,
    crew: { ...next.crew, morale },
  };
  const detail = `Committed ${addWeeks} week(s) overtime at ${committedMinutes}m per week; ${repeatLabel} morale ${moraleDelta} (${state.crew.morale} to ${morale})`;
  return log(next, "hr", "morale-overtime-commit", lastHrCause(next), detail);
}

export function processWeekEndOvertime(state: SimState): SimState {
  const hadOvertime = weeklyOvertimeMinutes(state) > 0;
  let next: SimState = state;
  if (state.overtimeCommittedWeeksRemaining > 0) {
    const weeksLeft = state.overtimeCommittedWeeksRemaining - 1;
    next = {
      ...next,
      overtimeCommittedWeeksRemaining: weeksLeft,
    };
    if (weeksLeft === 0) {
      next = {
        ...next,
        weekPlan: { ...next.weekPlan, overtimeMinutes: 0 },
        playerOverridesOvertime: false,
      };
    }
  }
  if (hadOvertime) {
    return {
      ...next,
      consecutiveOvertimeWeeks: next.consecutiveOvertimeWeeks + 1,
    };
  }
  return applyMoraleRecoveryWeek(next);
}

function applyMoraleRecoveryWeek(state: SimState): SimState {
  const morale = clampMoraleScore(
    state.crew.morale + OVERTIME_MORALE_TUNING.recoveryPerOtFreeWeek,
  );
  const next: SimState = {
    ...state,
    consecutiveOvertimeCommits: 0,
    consecutiveOvertimeWeeks: 0,
    crew: { ...state.crew, morale },
  };
  return log(
    next,
    "hr",
    "morale-recovery",
    lastHrCause(next),
    `Normal week without overtime; morale ${state.crew.morale} to ${morale}`,
  );
}

function lastHrCause(state: SimState): string | null {
  return state.actors.find((item) => item.id === "hr")?.lastDecisionId ?? null;
}

export function shiftCrewToMold(state: SimState, delta: number): SimState {
  const atMold = clamp(state.crew.atMold + delta, 1, state.crew.headcount - 1);
  const atPack = state.crew.headcount - atMold;
  const crewChanged = !state.crew.assigned || atMold !== state.crew.atMold;
  return {
    ...state,
    crew: {
      ...state.crew,
      assigned: true,
      atMold,
      atPack,
      availability: crewAvailability(atMold, atPack, state.crew.headcount),
    },
    pendingCrew: crewChanged ? emptyPendingCrewPlan() : state.pendingCrew,
  };
}

export function setMachinePace(state: SimState, pace: number): SimState {
  assertFloorTweaksAllowed(state);
  const p = clamp(pace, PACE_MIN, PACE_MAX);
  return { ...state, weekPlan: { ...state.weekPlan, pace: p } };
}

export function setScrapBias(state: SimState, bias: number): SimState {
  assertFloorTweaksAllowed(state);
  const scrapBias = clamp(bias, -0.05, 0.25);
  return { ...state, weekPlan: { ...state.weekPlan, scrapBias } };
}

export function setMaintenanceDefer(state: SimState, defer: boolean): SimState {
  assertFloorTweaksAllowed(state);
  return { ...state, playerMaintenanceDefer: defer };
}

export function paceSnapshot(state: SimState): {
  readonly expectedMade: number;
  readonly actualMade: number;
  readonly aheadKits: number;
  readonly paceRatio: number;
} {
  const days = state.industry.calendar.daysPerWeek;
  const day = state.clock.dayIndex + 1;
  const target =
    state.weekPlan.makeTarget === "capacity"
      ? state.weekDue
      : typeof state.weekPlan.makeTarget === "number"
        ? state.weekPlan.makeTarget
        : state.weekDue;
  const expectedMade = Math.floor((target * day) / days);
  const actualMade = state.weekMade;
  const paceRatio = target > 0 ? actualMade / Math.max(1, expectedMade) : 1;
  return {
    expectedMade,
    actualMade,
    aheadKits: actualMade - expectedMade,
    paceRatio,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}