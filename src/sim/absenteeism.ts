import { OVERTIME_MORALE_TUNING, clampMoraleScore } from "./overtimeMorale";
import { nextFloat } from "./rng";
import type { SimState } from "./types";

export interface CrewAbsentToday {
  readonly mold: number;
  readonly pack: number;
}

export const ABSENTEEISM_TUNING = {
  /** Max per-person call-out chance at morale floor (morale 0). */
  maxDailyCallOutRate: 0.12,
  /** Exponent — keeps baseline morale (~100) near zero absences for golden month. */
  moraleExponent: 3,
} as const;

export function emptyCrewAbsentToday(): CrewAbsentToday {
  return { mold: 0, pack: 0 };
}

function callOutRate(morale: number): number {
  const baseline = OVERTIME_MORALE_TUNING.moraleStart;
  if (morale >= baseline) {
    return 0;
  }
  const span = baseline - OVERTIME_MORALE_TUNING.moraleMin;
  if (span <= 0) {
    return 0;
  }
  const normalized = (baseline - clampMoraleScore(morale)) / span;
  return ABSENTEEISM_TUNING.maxDailyCallOutRate * normalized ** ABSENTEEISM_TUNING.moraleExponent;
}

function rollStationAbsent(
  headcount: number,
  rate: number,
  rng: SimState["rng"],
): { readonly absent: number; readonly rng: SimState["rng"] } {
  let nextRng = rng;
  let absent = 0;
  for (let i = 0; i < headcount; i += 1) {
    const draw = nextFloat(nextRng);
    nextRng = draw.rng;
    if (draw.value < rate) {
      absent += 1;
    }
  }
  return { absent, rng: nextRng };
}

/** Seeded daily call-outs; unpaid (fewer hands only). */
export function rollCrewAbsenteeism(state: SimState): SimState {
  if (!state.crew.assigned || typeof state.rng?.state !== "number") {
    return { ...state, crewAbsentToday: emptyCrewAbsentToday() };
  }
  const rate = callOutRate(state.crew.morale);
  if (rate <= 0) {
    return { ...state, crewAbsentToday: emptyCrewAbsentToday() };
  }
  let rng = state.rng;
  const moldRoll = rollStationAbsent(state.crew.atMold, rate, rng);
  rng = moldRoll.rng;
  const packRoll = rollStationAbsent(state.crew.atPack, rate, rng);
  rng = packRoll.rng;
  return {
    ...state,
    rng,
    crewAbsentToday: { mold: moldRoll.absent, pack: packRoll.absent },
  };
}

export function presentCrewAtMold(state: SimState): number {
  return Math.max(0, state.crew.atMold - state.crewAbsentToday.mold);
}

export function presentCrewAtPack(state: SimState): number {
  return Math.max(0, state.crew.atPack - state.crewAbsentToday.pack);
}