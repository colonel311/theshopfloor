import { scorecardTargetsForTier } from "../data/scorecardTargets";
import type { SimState, WeekResult } from "./types";

export type ScorecardColor = "red" | "green";

export interface WeekScorecardLine {
  readonly id: "schedule" | "scrap";
  readonly status: ScorecardColor;
}

/** @deprecated Use `scorecardTargetsForTier` — tier 0 row is equivalent. */
export const WEEK_SCORECARD_TUNING = scorecardTargetsForTier(0);

export function weekPerformanceScorecard(
  state: SimState,
  tier = state.zoomProgress.scorecardTier,
): readonly WeekScorecardLine[] {
  const tuning = scorecardTargetsForTier(tier);
  const daysPerWeek = state.industry.calendar.daysPerWeek;
  const elapsed = Math.max(1, state.clock.dayIndex + 1);
  const weekScrap = Math.max(0, state.actuals.scrapKits - state.weekScrapAtStart);
  const made = state.weekMade;
  const duePace = (state.weekDue * elapsed) / daysPerWeek;
  const scheduleGreen =
    made >= duePace * tuning.schedulePaceFactor || duePace <= 0;
  const scrapGreen =
    made === 0 ? weekScrap === 0 : weekScrap / made <= tuning.maxScrapRate;
  return [
    { id: "schedule", status: scheduleGreen ? "green" : "red" },
    { id: "scrap", status: scrapGreen ? "green" : "red" },
  ];
}

export function weekScorecardFromWeekClose(
  result: WeekResult,
  tier = 0,
): readonly WeekScorecardLine[] {
  const tuning = scorecardTargetsForTier(tier);
  const made = Math.max(0, result.madeKits);
  const due = result.dueKits;
  const scheduleGreen =
    due <= 0
      ? true
      : result.shippedKits >= due * tuning.schedulePaceFactor;
  const scrapGreen =
    made === 0
      ? result.scrapKits === 0
      : result.scrapKits / made <= tuning.maxScrapRate;
  return [
    { id: "schedule", status: scheduleGreen ? "green" : "red" },
    { id: "scrap", status: scrapGreen ? "green" : "red" },
  ];
}

export function isMostlyRed(lines: readonly WeekScorecardLine[]): boolean {
  const reds = lines.filter((line) => line.status === "red").length;
  return reds > lines.length / 2;
}

export function isMostlyGreen(lines: readonly WeekScorecardLine[]): boolean {
  const greens = lines.filter((line) => line.status === "green").length;
  return greens > lines.length / 2;
}