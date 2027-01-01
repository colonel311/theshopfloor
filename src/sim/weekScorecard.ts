import type { SimState, WeekResult } from "./types";

export type ScorecardColor = "red" | "green";

export interface WeekScorecardLine {
  readonly id: "schedule" | "scrap";
  readonly status: ScorecardColor;
}

/** Floor weekly performance scorecard (red/green only). Not morale; not tier unlock. */
export const WEEK_SCORECARD_TUNING = {
  /** Made kits vs prorated due pace at zoom-in. */
  schedulePaceFactor: 0.92,
  /** Scrap kits / made kits ceiling for green. */
  maxScrapRate: 0.08,
} as const;

export function weekPerformanceScorecard(state: SimState): readonly WeekScorecardLine[] {
  const daysPerWeek = state.industry.calendar.daysPerWeek;
  const elapsed = Math.max(1, state.clock.dayIndex + 1);
  const weekScrap = Math.max(0, state.actuals.scrapKits - state.weekScrapAtStart);
  const made = state.weekMade;
  const duePace = (state.weekDue * elapsed) / daysPerWeek;
  const scheduleGreen =
    made >= duePace * WEEK_SCORECARD_TUNING.schedulePaceFactor || duePace <= 0;
  const scrapGreen =
    made === 0 ? weekScrap === 0 : weekScrap / made <= WEEK_SCORECARD_TUNING.maxScrapRate;
  return [
    { id: "schedule", status: scheduleGreen ? "green" : "red" },
    { id: "scrap", status: scrapGreen ? "green" : "red" },
  ];
}

/** Week-close card for burnout recovery only (100% schedule ship; unchanged from main). */
export function weekScorecardFromWeekClose(result: WeekResult): readonly WeekScorecardLine[] {
  const made = Math.max(0, result.madeKits);
  const scheduleGreen = result.shippedKits >= result.dueKits;
  const scrapGreen =
    made === 0
      ? result.scrapKits === 0
      : result.scrapKits / made <= WEEK_SCORECARD_TUNING.maxScrapRate;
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