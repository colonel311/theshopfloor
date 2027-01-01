export interface ScorecardTargetRow {
  /** Minimum average shipped/due (rolling) or made/due-pace (mid-week) for schedule green. */
  readonly schedulePaceFactor: number;
  /** Maximum average scrap kits / made kits (rolling) or weekly rate for scrap green. */
  readonly maxScrapRate: number;
}

/** Tunable: closed weeks in the rolling average window for week-board unlock (with lead + 2 habits). */
export const SCORECARD_ROLLING_WINDOW_WEEKS = 4;

/**
 * Per-tier performance scorecard thresholds (kaizen).
 * Row index = `ZoomProgressState.scorecardTier`. Each row is tighter on every line.
 */
export const SCORECARD_TARGET_ROWS: readonly ScorecardTargetRow[] = [
  // tier 0 — starting career bar (matches legacy WEEK_SCORECARD_TUNING)
  { schedulePaceFactor: 0.92, maxScrapRate: 0.08 },
  // tier 1 — first kaizen step
  { schedulePaceFactor: 0.94, maxScrapRate: 0.075 },
  // tier 2
  { schedulePaceFactor: 0.96, maxScrapRate: 0.07 },
  // tier 3
  { schedulePaceFactor: 0.98, maxScrapRate: 0.065 },
  // tier 4 — ceiling row for long careers
  { schedulePaceFactor: 1.0, maxScrapRate: 0.06 },
];

export function maxScorecardTier(): number {
  return Math.max(0, SCORECARD_TARGET_ROWS.length - 1);
}

export function scorecardTargetsForTier(tier: number): ScorecardTargetRow {
  const clamped = Math.min(Math.max(0, Math.floor(tier)), maxScorecardTier());
  return SCORECARD_TARGET_ROWS[clamped]!;
}