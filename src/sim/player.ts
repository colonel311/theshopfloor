import type { SimState, WeekPlan } from "./types";

const PACE_MIN = 0.7;
const PACE_MAX = 1.4;

export function defaultCrew(headcount: number): SimState["crew"] {
  const atMold = Math.max(2, headcount - 1);
  const atPack = headcount - atMold;
  return {
    headcount,
    atMold,
    atPack,
    morale: 5,
    availability: crewAvailability(atMold, atPack, headcount),
  };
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
  };
}

export function applyWeekPlan(state: SimState, patch: Partial<WeekPlan>): SimState {
  const base = state.weekPlan;
  const next: WeekPlan = {
    makeTarget: patch.makeTarget ?? base.makeTarget,
    overtimeMinutes: clamp(patch.overtimeMinutes ?? base.overtimeMinutes, 0, 240),
    pace: clamp(patch.pace ?? base.pace, PACE_MIN, PACE_MAX),
    scrapBias: clamp(patch.scrapBias ?? base.scrapBias, -0.05, 0.25),
    materialRefillGrams: Math.max(0, patch.materialRefillGrams ?? base.materialRefillGrams),
  };
  return {
    ...state,
    weekPlan: next,
    playerOverridesMakeTarget:
      patch.makeTarget !== undefined ? true : state.playerOverridesMakeTarget,
    playerOverridesOvertime:
      patch.overtimeMinutes !== undefined ? true : state.playerOverridesOvertime,
    playerOverridesRefill:
      patch.materialRefillGrams !== undefined ? true : state.playerOverridesRefill,
  };
}

export function shiftCrewToMold(state: SimState, delta: number): SimState {
  const atMold = clamp(state.crew.atMold + delta, 1, state.crew.headcount - 1);
  const atPack = state.crew.headcount - atMold;
  return {
    ...state,
    crew: {
      ...state.crew,
      atMold,
      atPack,
      availability: crewAvailability(atMold, atPack, state.crew.headcount),
    },
  };
}

export function setMachinePace(state: SimState, pace: number): SimState {
  const p = clamp(pace, PACE_MIN, PACE_MAX);
  return { ...state, weekPlan: { ...state.weekPlan, pace: p } };
}

export function setScrapBias(state: SimState, bias: number): SimState {
  const scrapBias = clamp(bias, -0.05, 0.25);
  return { ...state, weekPlan: { ...state.weekPlan, scrapBias } };
}

export function setMaintenanceDefer(state: SimState, defer: boolean): SimState {
  return { ...state, playerMaintenanceDefer: defer };
}

export function setOvertimeTonight(state: SimState, on: boolean): SimState {
  return { ...state, overtimeTonight: on };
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