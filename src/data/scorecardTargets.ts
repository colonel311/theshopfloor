export interface ScorecardTargetRow {
  /** Minimum rolling average shipped/due for week-board unlock at this tier. */
  readonly schedulePaceFactor: number;
  /** Maximum rolling average scrap / made for unlock at this tier. */
  readonly maxScrapRate: number;
}

/**
 * Forge toggles for rolling unlock (HOLD — Patrick picks; all unlock logic reads this block).
 */
export const SCORECARD_PROGRESSION_TUNING = {
  /** Closed weeks kept in `recentWeekMetrics` / required before unlock check runs. */
  rollingWindowWeeks: 4,
  /**
   * When true, window = N consecutive sim week closes (first month = 4 weeks → full window
   * needs the whole month). When false, Patrick may wire alternate counting without code scatter.
   */
  rollingWindowUsesGameWeekCloses: true,
  /**
   * When true, schedule rolling ratio uses shipped/due (capped at 100% by ship logic).
   * When false, uses made/due so overdrive production can lift the average above 100%.
   */
  capRollingScheduleRatioAtShippedDue: true,
} as const;

/** @deprecated Use `SCORECARD_PROGRESSION_TUNING.rollingWindowWeeks`. */
export const SCORECARD_ROLLING_WINDOW_WEEKS = SCORECARD_PROGRESSION_TUNING.rollingWindowWeeks;

/**
 * Per-tier unlock thresholds (kaizen). Tier rises only on week-board promotion (zoom out).
 */
export const SCORECARD_TARGET_ROWS: readonly ScorecardTargetRow[] = [
  // tier 0 — starting career bar (matches legacy floor tuning)
  { schedulePaceFactor: 0.92, maxScrapRate: 0.08 },
  // tier 1 — first kaizen step after promotion
  { schedulePaceFactor: 0.94, maxScrapRate: 0.075 },
  // tier 2
  { schedulePaceFactor: 0.96, maxScrapRate: 0.07 },
  // tier 3
  { schedulePaceFactor: 0.98, maxScrapRate: 0.065 },
  // tier 4 — ceiling
  { schedulePaceFactor: 1.0, maxScrapRate: 0.06 },
];

export function maxScorecardTier(): number {
  return Math.max(0, SCORECARD_TARGET_ROWS.length - 1);
}

export function scorecardTargetsForTier(tier: number): ScorecardTargetRow {
  const clamped = Math.min(Math.max(0, Math.floor(tier)), maxScorecardTier());
  return SCORECARD_TARGET_ROWS[clamped]!;
}