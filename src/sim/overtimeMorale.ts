export const OVERTIME_MORALE_TUNING = {
  moraleMin: 0,
  moraleMax: 100,
  moraleStart: 100,
  plannedFlatHit: 5,
  recoveryPerOtFreeWeek: 10,
  repeatLinear: 3,
  repeatQuadratic: 2,
  multiWeekBlockWeightPerExtraWeek: 0.5,
} as const;

/**
 * Morale change (negative) when committing an overtime block.
 * @param consecutiveOvertimeCommits prior commit count in the current stretch (0 = fresh)
 * @param addWeeks weeks added in this commit event
 */
export function overtimeCommitMoraleHit(
  consecutiveOvertimeCommits: number,
  addWeeks: number,
): number {
  const t = OVERTIME_MORALE_TUNING;
  const weeks = Math.max(1, Math.floor(addWeeks));
  if (consecutiveOvertimeCommits <= 0) {
    return -t.plannedFlatHit;
  }
  const frequencyPenalty =
    t.repeatLinear + t.repeatQuadratic * consecutiveOvertimeCommits ** 2;
  const blockWeight = 1 + t.multiWeekBlockWeightPerExtraWeek * (weeks - 1);
  return -Math.round(frequencyPenalty * blockWeight);
}

export function clampMoraleScore(value: number): number {
  const t = OVERTIME_MORALE_TUNING;
  return Math.min(t.moraleMax, Math.max(t.moraleMin, Math.round(value)));
}