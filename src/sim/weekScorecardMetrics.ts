import {
  SCORECARD_PROGRESSION_TUNING,
  SCORECARD_ROLLING_WINDOW_WEEKS,
  scorecardTargetsForTier,
} from "../data/scorecardTargets";
import type { WeekResult, ZoomProgressState } from "./types";

export interface WeekMetricSample {
  readonly scheduleRatio: number;
  readonly scrapRate: number;
  readonly weekIndex: number | null;
  readonly dueKits: number | null;
  readonly madeKits: number | null;
  readonly shippedKits: number | null;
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
  return {
    scheduleRatio,
    scrapRate,
    weekIndex: result.weekIndex,
    dueKits: due,
    madeKits: made,
    shippedKits: result.shippedKits,
  };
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

export function weekBeatsTierTargets(sample: WeekMetricSample, tier: number): boolean {
  const targets = scorecardTargetsForTier(tier);
  return (
    sample.scheduleRatio >= targets.schedulePaceFactor &&
    sample.scrapRate <= targets.maxScrapRate
  );
}

/** Schedule ratio without overdrive cap (earn rolling uses capped made/due by default). */
export function uncappedWeekCloseScheduleRatio(result: WeekResult): number {
  const due = result.dueKits;
  if (due <= 0) {
    return 1;
  }
  if (SCORECARD_PROGRESSION_TUNING.capRollingScheduleRatioAtShippedDue) {
    return result.shippedKits / due;
  }
  const made = Math.max(0, result.madeKits);
  return made / due;
}

/** Schedule ratio without overdrive credit (made pace uncapped, or shipped pace when above cap). */
export function weekMetricSampleWithoutOverdriveCredit(
  sample: WeekMetricSample,
): WeekMetricSample {
  if (sample.dueKits === null || sample.dueKits <= 0) {
    return { ...sample, scheduleRatio: 1 };
  }
  if (SCORECARD_PROGRESSION_TUNING.capRollingScheduleRatioAtShippedDue) {
    return sample;
  }
  const due = sample.dueKits;
  const made = Math.max(0, sample.madeKits ?? 0);
  const shipped = Math.max(0, sample.shippedKits ?? 0);
  const cap = SCORECARD_PROGRESSION_TUNING.overdriveCapPct / 100;
  const rawMade = made / due;
  const scheduleRatio = rawMade > cap ? shipped / due : rawMade;
  return { ...sample, scheduleRatio };
}

/** On target with capped rolling credit, off target without it. */
export function weekSavedByOverdrive(sample: WeekMetricSample, tier: number): boolean {
  const withoutCredit = weekMetricSampleWithoutOverdriveCredit(sample);
  return (
    weekBeatsTierTargets(sample, tier) && !weekBeatsTierTargets(withoutCredit, tier)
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