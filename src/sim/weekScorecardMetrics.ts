import {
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
  const scheduleRatio = due <= 0 ? 1 : result.shippedKits / due;
  const made = Math.max(0, result.madeKits);
  const scrapRate = made === 0 ? 0 : result.scrapKits / made;
  return { scheduleRatio, scrapRate };
}

export function appendWeekMetricHistory(
  history: readonly WeekMetricSample[],
  sample: WeekMetricSample,
): readonly WeekMetricSample[] {
  const next = [...history, sample];
  if (next.length <= SCORECARD_ROLLING_WINDOW_WEEKS) {
    return next;
  }
  return next.slice(next.length - SCORECARD_ROLLING_WINDOW_WEEKS);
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

/** Rolling window full and each metric average beats current-tier target. */
export function rollingAverageUnlockSatisfied(progress: ZoomProgressState): boolean {
  const history = progress.recentWeekMetrics;
  if (history.length < SCORECARD_ROLLING_WINDOW_WEEKS) {
    return false;
  }
  const avgs = rollingMetricAverages(history);
  if (!avgs) {
    return false;
  }
  const targets = scorecardTargetsForTier(progress.scorecardTier);
  return (
    avgs.scheduleRatio >= targets.schedulePaceFactor &&
    avgs.scrapRate <= targets.maxScrapRate
  );
}