import {
  SCORECARD_PROGRESSION_TUNING,
  SCORECARD_ROLLING_WINDOW_WEEKS,
  scorecardTargetsForTier,
} from "../data/scorecardTargets";
import type { WeekResult, ZoomProgressState } from "./types";

export interface WeekMetricSample {
  readonly scheduleRatio: number;
  readonly scrapRate: number;
}

export function weekCloseMetrics(result: WeekResult): WeekMetricSample {
  const due = result.dueKits;
  const made = Math.max(0, result.madeKits);
  let scheduleRatio: number;
  if (due <= 0) {
    scheduleRatio = 1;
  } else if (SCORECARD_PROGRESSION_TUNING.capRollingScheduleRatioAtShippedDue) {
    scheduleRatio = result.shippedKits / due;
  } else {
    const cap = SCORECARD_PROGRESSION_TUNING.overdriveCapPct / 100;
    scheduleRatio = Math.min(cap, made / due);
  }
  const scrapRate = made === 0 ? 0 : result.scrapKits / made;
  return { scheduleRatio, scrapRate };
}

export function appendWeekMetricHistory(
  history: readonly WeekMetricSample[],
  sample: WeekMetricSample,
): readonly WeekMetricSample[] {
  const window = SCORECARD_ROLLING_WINDOW_WEEKS;
  const next = [...history, sample];
  if (next.length <= window) {
    return next;
  }
  return next.slice(next.length - window);
}

export interface RollingMetricAverages {
  readonly scheduleRatio: number;
  readonly scrapRate: number;
  readonly weeksCounted: number;
}

export function rollingMetricAverages(
  history: readonly WeekMetricSample[],
): RollingMetricAverages | null {
  if (history.length === 0) {
    return null;
  }
  const weeksCounted = history.length;
  const scheduleRatio =
    history.reduce((sum, row) => sum + row.scheduleRatio, 0) / weeksCounted;
  const scrapRate =
    history.reduce((sum, row) => sum + row.scrapRate, 0) / weeksCounted;
  return { scheduleRatio, scrapRate, weeksCounted };
}

function weekBeatsTierTargets(
  sample: WeekMetricSample,
  tier: number,
): boolean {
  const targets = scorecardTargetsForTier(tier);
  return (
    sample.scheduleRatio >= targets.schedulePaceFactor &&
    sample.scrapRate <= targets.maxScrapRate
  );
}

export function countWeeksAboveTarget(
  history: readonly WeekMetricSample[],
  tier: number,
): number {
  return history.filter((row) => weekBeatsTierTargets(row, tier)).length;
}

/** Full window, rolling averages, and per-week consistency at `progress.scorecardTier`. */
export function rollingAverageUnlockSatisfied(progress: ZoomProgressState): boolean {
  const history = progress.recentWeekMetrics;
  if (history.length < SCORECARD_ROLLING_WINDOW_WEEKS) {
    return false;
  }
  const avgs = rollingMetricAverages(history);
  if (!avgs) {
    return false;
  }
  const tier = progress.scorecardTier;
  const targets = scorecardTargetsForTier(tier);
  if (
    avgs.scheduleRatio < targets.schedulePaceFactor ||
    avgs.scrapRate > targets.maxScrapRate
  ) {
    return false;
  }
  const minWeeks = SCORECARD_PROGRESSION_TUNING.minWeeksAboveTarget;
  return countWeeksAboveTarget(history, tier) >= minWeeks;
}

/** Legacy load: would rolling at tier 0 earn the board (no lockout on old saves). */
export function deriveBoardEarnedAtTierZero(progress: ZoomProgressState): boolean {
  return rollingAverageUnlockSatisfied({ ...progress, scorecardTier: 0 });
}