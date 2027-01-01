export interface ScorecardTargetRow {
  /** Minimum rolling average schedule ratio for earning the board at this tier. */
  readonly schedulePaceFactor: number;
  /** Maximum rolling average scrap / made for earn at this tier. */
  readonly maxScrapRate: number;
}

/**
 * Forge toggles (HOLD — Patrick picks). Unlock/earn logic reads this block only.
 */
export const SCORECARD_PROGRESSION_TUNING = {
  /** Closed weeks in `recentWeekMetrics` before earn check runs (rolls across months). */
  rollingWindowWeeks: 6,
  /** Of those weeks, how many must each beat current-tier targets (plus window average). */
  minWeeksAboveTarget: 4,
  /**
   * When true, rolling schedule ratio uses shipped/due.
   * When false, uses made/due capped at `overdriveCapPct` (overdrive on plan).
   */
  capRollingScheduleRatioAtShippedDue: false,
  /** Max made/due ratio counted in rolling when overdrive mode is on (default 120%). */
  overdriveCapPct: 120,
} as const;

/** @deprecated Use `SCORECARD_PROGRESSION_TUNING.rollingWindowWeeks`. */
export const SCORECARD_ROLLING_WINDOW_WEEKS = SCORECARD_PROGRESSION_TUNING.rollingWindowWeeks;

/** Per-tier earn thresholds (kaizen). Promotion bumps tier; stricter bar applies to next earn only. */
export const SCORECARD_TARGET_ROWS: readonly ScorecardTargetRow[] = [
  { schedulePaceFactor: 0.92, maxScrapRate: 0.08 },
  { schedulePaceFactor: 0.94, maxScrapRate: 0.075 },
  { schedulePaceFactor: 0.96, maxScrapRate: 0.07 },
  { schedulePaceFactor: 0.98, maxScrapRate: 0.065 },
  { schedulePaceFactor: 1.0, maxScrapRate: 0.06 },
];

export function maxScorecardTier(): number {
  return Math.max(0, SCORECARD_TARGET_ROWS.length - 1);
}

export function scorecardTargetsForTier(tier: number): ScorecardTargetRow {
  const clamped = Math.min(Math.max(0, Math.floor(tier)), maxScorecardTier());
  return SCORECARD_TARGET_ROWS[clamped]!;
}