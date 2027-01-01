import { OVERTIME_MORALE_TUNING, clampMoraleScore } from "./overtimeMorale";

/** Patrick 2027-01-01 — small morale effects on throughput and daily recovery. */
export const MORALE_EFFECTS = {
  /** Throughput multiplier loss at morale floor (morale 0 → 1 − penalty). */
  maxThroughputPenalty: 0.05,
  baselineMorale: OVERTIME_MORALE_TUNING.moraleStart,
  /** Points recovered per day when below baseline. */
  dailyRecoveryBase: 2,
  /** Extra recovery points per adopted system habit (bounded by habit count). */
  dailyRecoveryPerHabit: 0.5,
} as const;

export const ZOOM_PROGRESSION_COSTS = {
  zoomInMoraleHit: 6,
  zoomInIdleMinutes: 45,
} as const;

/** Deterministic mold throughput scale from crew morale. */
export function moraleThroughputMultiplier(morale: number): number {
  const t = OVERTIME_MORALE_TUNING;
  const clamped = clampMoraleScore(morale);
  const span = t.moraleMax - t.moraleMin;
  if (span <= 0) {
    return 1;
  }
  const normalized = (clamped - t.moraleMin) / span;
  return 1 - MORALE_EFFECTS.maxThroughputPenalty * (1 - normalized);
}

export function dailyMoraleRecoveryDelta(morale: number, adoptedHabitCount: number): number {
  if (morale >= MORALE_EFFECTS.baselineMorale) {
    return 0;
  }
  return (
    MORALE_EFFECTS.dailyRecoveryBase + adoptedHabitCount * MORALE_EFFECTS.dailyRecoveryPerHabit
  );
}

export function applyDailyMoraleRecovery(
  state: import("./types").SimState,
  adoptedHabitCount: number,
): import("./types").SimState {
  const delta = dailyMoraleRecoveryDelta(state.crew.morale, adoptedHabitCount);
  if (delta <= 0) {
    return state;
  }
  const morale = clampMoraleScore(state.crew.morale + delta);
  return {
    ...state,
    crew: { ...state.crew, morale },
  };
}