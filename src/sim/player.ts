import type { SimState, WeekPlan } from "./types";

const PACE_MIN = 0.7;
const PACE_MAX = 1.4;
const HEAD_MIN = 2;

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
  return { ...state, weekPlan: next, playerOverridesWeek: true };
}

export function setCrewHeadcount(state: SimState, headcount: number): SimState {
  const max = state.industry.crewHeadcount;
  const next = clamp(Math.round(headcount), HEAD_MIN, max);
  const availability = next / max;
  return {
    ...state,
    crew: { ...state.crew, headcount: next, availability },
  };
}

export function setMachinePace(state: SimState, pace: number): SimState {
  const p = clamp(pace, PACE_MIN, PACE_MAX);
  return {
    ...state,
    weekPlan: { ...state.weekPlan, pace: p },
    playerOverridesWeek: true,
  };
}

export function setScrapBias(state: SimState, bias: number): SimState {
  const scrapBias = clamp(bias, -0.05, 0.25);
  return {
    ...state,
    weekPlan: { ...state.weekPlan, scrapBias },
    playerOverridesWeek: true,
  };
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
  return {
    expectedMade,
    actualMade,
    aheadKits: actualMade - expectedMade,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}