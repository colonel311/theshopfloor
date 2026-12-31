import { advanceDay } from "./engine";
import type { ProductionLimiter, SimDayDiagnostic, SimState } from "./types";

export type WeekForecastBottleneck = ProductionLimiter;

export interface WeekForecastDay {
  readonly day: number;
  readonly made: number;
  readonly packed: number;
  readonly shipped: number;
  readonly limitedBy: WeekForecastBottleneck;
}

export interface WeekForecast {
  readonly dueKits: number;
  readonly projectedMade: number;
  readonly projectedShipped: number;
  readonly projectedShortfall: number;
  readonly bottleneck: WeekForecastBottleneck;
  readonly perDay: WeekForecastDay[];
  readonly projectedOtMinutes: number;
  readonly projectedOutsourceFeeCents: number;
  readonly projectedScrapKits: number;
  readonly notes: string[];
}

/** Run five expected-mode days on a clone (planning week, pending applied at day 0). */
export function simulateExpectedPlanningWeek(state: SimState): SimState {
  let sim = structuredClone(state);
  sim = {
    ...sim,
    randomness: "expected",
    dayDiagnostics: [],
  };
  const days = sim.industry.calendar.daysPerWeek;
  for (let i = 0; i < days; i += 1) {
    sim = advanceDay(sim);
  }
  return sim;
}

export function forecastWeek(state: SimState): WeekForecast {
  const dueKits = state.weekDue;
  if (!state.crew.assigned && state.pendingCrew.atMold === null) {
    return emptyUnassignedForecast(dueKits, state);
  }

  const scrapBefore = state.actuals.scrapKits;
  const otBefore = state.actuals.laborMinutesOvertime;
  const feeBefore = state.actuals.packagingFeeCents;
  const weekIndex = state.clock.weekIndex;

  const sim = simulateExpectedPlanningWeek(state);
  const weekResult = sim.weekResults[weekIndex];
  const projectedMade = weekResult?.madeKits ?? 0;
  const projectedShipped = weekResult?.shippedKits ?? 0;
  const projectedShortfall = Math.max(0, dueKits - projectedShipped);
  const perDay = sim.dayDiagnostics.map(toForecastDay);
  const notes: string[] = [];
  if (
    sim.log.some(
      (entry) =>
        entry.day >= state.clock.dayNumber &&
        (entry.kind === "overtime-denied" || entry.kind === "overtime-commit-denied"),
    )
  ) {
    notes.push("Cash guardrail blocks overtime this week.");
  }

  return {
    dueKits,
    projectedMade,
    projectedShipped,
    projectedShortfall,
    bottleneck: dominantBottleneck(perDay),
    perDay,
    projectedOtMinutes: Math.max(0, sim.actuals.laborMinutesOvertime - otBefore),
    projectedOutsourceFeeCents: Math.max(0, sim.actuals.packagingFeeCents - feeBefore),
    projectedScrapKits: Math.max(0, sim.actuals.scrapKits - scrapBefore),
    notes,
  };
}

function emptyUnassignedForecast(dueKits: number, state: SimState): WeekForecast {
  const days = state.industry.calendar.daysPerWeek;
  const perDay: WeekForecastDay[] = Array.from({ length: days }, (_, day) => ({
    day,
    made: 0,
    packed: 0,
    shipped: 0,
    limitedBy: "crew-unassigned",
  }));
  return {
    dueKits,
    projectedMade: 0,
    projectedShipped: 0,
    projectedShortfall: dueKits,
    bottleneck: "crew-unassigned",
    perDay,
    projectedOtMinutes: 0,
    projectedOutsourceFeeCents: 0,
    projectedScrapKits: 0,
    notes: ["Assign mold and pack crew before running the week."],
  };
}

function toForecastDay(row: SimDayDiagnostic): WeekForecastDay {
  return {
    day: row.dayIndex,
    made: row.moldedGood,
    packed: row.packed,
    shipped: row.shipped,
    limitedBy: row.limitedBy,
  };
}

function dominantBottleneck(perDay: readonly WeekForecastDay[]): WeekForecastBottleneck {
  const votes: Record<WeekForecastBottleneck, number> = {
    mold: 0,
    pack: 0,
    resin: 0,
    cash: 0,
    none: 0,
    "crew-unassigned": 0,
  };
  for (const row of perDay) {
    if (row.limitedBy === "none") {
      continue;
    }
    votes[row.limitedBy] += 1;
  }
  let best: WeekForecastBottleneck = "none";
  let bestScore = 0;
  for (const key of ["pack", "mold", "resin", "cash", "crew-unassigned"] as const) {
    if (votes[key] > bestScore) {
      best = key;
      bestScore = votes[key];
    }
  }
  return bestScore > 0 ? best : "none";
}