import type { DecisionEvent, MonthDecisionLogSummary, SimState } from "./types";
import { daysPerCalendarMonth, firstDayOfMonth } from "./ledgerCompaction";

/** Minimum recent events kept even when the two-month window is smaller. */
export const DECISION_LOG_MIN_RECENT = 200;

/** Rolling cap on summarized months kept in saves (trimmed event log rollups). */
export const DECISION_LOG_SUMMARY_MONTH_LIMIT = 24;

function summarizeEvents(
  events: readonly DecisionEvent[],
  daysPerMonth: number,
): MonthDecisionLogSummary[] {
  const byMonth = new Map<number, DecisionEvent[]>();
  for (const event of events) {
    const monthIndex = event.monthIndex ?? eventMonthIndex(event, daysPerMonth);
    const bucket = byMonth.get(monthIndex) ?? [];
    bucket.push(event);
    byMonth.set(monthIndex, bucket);
  }
  return [...byMonth.entries()]
    .sort(([a], [b]) => a - b)
    .map(([monthIndex, monthEvents]) => {
      const kinds = new Set(monthEvents.map((event) => event.kind));
      const actors = new Set(monthEvents.map((event) => event.actor));
      return {
        monthIndex,
        eventCount: monthEvents.length,
        kinds: [...kinds].sort(),
        actors: [...actors].sort(),
      };
    });
}

function eventMonthIndex(event: DecisionEvent, daysPerMonth: number): number {
  return Math.max(0, Math.floor((event.day - 1) / daysPerMonth));
}

function withMonthIndex(
  log: readonly DecisionEvent[],
  daysPerMonth: number,
): readonly DecisionEvent[] {
  return log.map((event) => ({
    ...event,
    monthIndex: eventMonthIndex(event, daysPerMonth),
  }));
}

function mergeSummaries(
  existing: readonly MonthDecisionLogSummary[],
  added: readonly MonthDecisionLogSummary[],
): readonly MonthDecisionLogSummary[] {
  const map = new Map<number, MonthDecisionLogSummary>();
  for (const row of existing) {
    map.set(row.monthIndex, row);
  }
  for (const row of added) {
    const prior = map.get(row.monthIndex);
    if (!prior) {
      map.set(row.monthIndex, row);
      continue;
    }
    const kinds = new Set([...prior.kinds, ...row.kinds]);
    const actors = new Set([...prior.actors, ...row.actors]);
    map.set(row.monthIndex, {
      monthIndex: row.monthIndex,
      eventCount: prior.eventCount + row.eventCount,
      kinds: [...kinds].sort(),
      actors: [...actors].sort(),
    });
  }
  return [...map.values()].sort((a, b) => a.monthIndex - b.monthIndex);
}

function capDecisionLogSummaries(
  summaries: readonly MonthDecisionLogSummary[],
): readonly MonthDecisionLogSummary[] {
  if (summaries.length <= DECISION_LOG_SUMMARY_MONTH_LIMIT) {
    return summaries;
  }
  return summaries.slice(-DECISION_LOG_SUMMARY_MONTH_LIMIT);
}

/** Cap event log after month close; roll trimmed months into summaries for later reveal. */
export function trimDecisionLogAfterMonthClose(state: SimState): SimState {
  const daysPerMonth = daysPerCalendarMonth(
    state.industry.calendar.weeksPerMonth,
    state.industry.calendar.daysPerWeek,
  );
  const annotated = withMonthIndex(state.log, daysPerMonth);
  const priorMonthStart =
    state.clock.monthIndex > 0
      ? firstDayOfMonth(state.clock.monthIndex - 1, daysPerMonth)
      : firstDayOfMonth(0, daysPerMonth);
  const inWindow = annotated.filter((event) => event.day >= priorMonthStart);
  const recentTail = annotated.slice(-DECISION_LOG_MIN_RECENT);
  const keepIds = new Set([...inWindow, ...recentTail].map((event) => event.id));
  const keep = annotated.filter((event) => keepIds.has(event.id));
  const removed = annotated.filter((event) => !keepIds.has(event.id));
  if (removed.length === 0) {
    return { ...state, log: keep };
  }
  const summaries = summarizeEvents(removed, daysPerMonth);
  return {
    ...state,
    log: keep,
    decisionLogSummaries: capDecisionLogSummaries(
      mergeSummaries(state.decisionLogSummaries, summaries),
    ),
  };
}