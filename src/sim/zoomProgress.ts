import {
  HABITS_REQUIRED_FOR_WEEKLY_ZOOM,
  SHIFT_LEAD_HIRE,
  type SystemHabitId,
  habitDef,
} from "../data/systemHabits";
import { log } from "./actors";
import { credit, debit, post } from "./ledger";
import { asCents, centsToUnits } from "./money";
import { clampMoraleScore } from "./overtimeMorale";
import type { SimState, ZoomProgressState } from "./types";

export function defaultZoomProgress(): ZoomProgressState {
  return {
    shiftLeadHired: false,
    habits: {},
    playbackScene: "week",
    zoomInsThisWeek: 0,
  };
}

export function habitCount(progress: ZoomProgressState): number {
  return Object.keys(progress.habits).length;
}

export function weeklyZoomUnlocked(progress: ZoomProgressState): boolean {
  return progress.shiftLeadHired && habitCount(progress) >= HABITS_REQUIRED_FOR_WEEKLY_ZOOM;
}

export function projectZoomProgress(state: SimState) {
  const progress = state.zoomProgress;
  return {
    shiftLeadHired: progress.shiftLeadHired,
    habitCount: habitCount(progress),
    habitsRequired: HABITS_REQUIRED_FOR_WEEKLY_ZOOM,
    weeklyZoomUnlocked: weeklyZoomUnlocked(progress),
    playbackScene: progress.playbackScene,
    systemsBlocked: state.starvation.systemsBlocked,
    habitIds: Object.keys(progress.habits) as SystemHabitId[],
  };
}

function assertCanInvest(state: SimState): void {
  if (state.finished || state.clock.dayIndex > 0) {
    throw new Error("Invest only at week start before the floor runs");
  }
  if (state.starvation.systemsBlocked) {
    throw new Error("Cash guardrail holds new system work");
  }
}

function postCashSpend(state: SimState, cents: number, memo: string, causeId: string): SimState {
  if (cents <= 0) {
    return state;
  }
  const units = centsToUnits(asCents(cents));
  return {
    ...state,
    cashCents: asCents(state.cashCents - cents),
    ledger: post(state.ledger, state.clock.dayNumber, memo, causeId, [
      debit("otherOperatingExpense", units),
      credit("cash", units),
    ]),
  };
}

export function investSystemHabit(state: SimState, habitId: SystemHabitId): SimState {
  assertCanInvest(state);
  if (state.zoomProgress.habits[habitId]) {
    return state;
  }
  const def = habitDef(habitId);
  let next = postCashSpend(
    state,
    def.cashCents,
    `System habit: ${def.label}`,
    `habit-${habitId}`,
  );
  const morale = clampMoraleScore(next.crew.morale - def.moraleCost);
  const idleMinutes = def.crewHours * 60;
  const habits = { ...next.zoomProgress.habits, [habitId]: true as const };
  next = {
    ...next,
    zoomProgress: maybeDefaultToBoardScene({
      ...next.zoomProgress,
      habits,
    }),
    crew: { ...next.crew, morale },
    actuals: {
      ...next.actuals,
      laborMinutesIdle: next.actuals.laborMinutesIdle + idleMinutes,
    },
  };
  return log(
    next,
    "maintenance",
    "system-habit",
    next.actors.find((item) => item.id === "maintenance")?.lastDecisionId ?? null,
    `${def.label}: ${def.crewHours} crew-hours`,
  );
}

export function hireShiftLead(state: SimState): SimState {
  assertCanInvest(state);
  if (state.zoomProgress.shiftLeadHired) {
    return state;
  }
  const def = SHIFT_LEAD_HIRE;
  let next = postCashSpend(state, def.cashCents, def.label, "shift-lead-hire");
  const morale = clampMoraleScore(next.crew.morale - def.moraleCost);
  const idleMinutes = def.crewHours * 60;
  next = {
    ...next,
    zoomProgress: maybeDefaultToBoardScene({
      ...next.zoomProgress,
      shiftLeadHired: true,
    }),
    crew: { ...next.crew, morale },
    actuals: {
      ...next.actuals,
      laborMinutesIdle: next.actuals.laborMinutesIdle + idleMinutes,
    },
  };
  return log(next, "hr", "shift-lead-hire", lastHrCause(next), def.label);
}

/** Zoom from week board down to the floor during a running week; priced in sim + ledger. */
export function zoomInToFloor(state: SimState): SimState {
  if (!weeklyZoomUnlocked(state.zoomProgress)) {
    throw new Error("Weekly zoom is not unlocked");
  }
  if (state.zoomProgress.playbackScene === "day") {
    return state;
  }
  const layer = 1;
  const cashCents = 6_000 * layer;
  const moraleHit = 6;
  const idleMinutes = 45;
  let next = postCashSpend(state, cashCents, "Zoom in to floor", "zoom-in");
  const morale = clampMoraleScore(next.crew.morale - moraleHit);
  next = {
    ...next,
    zoomProgress: {
      ...next.zoomProgress,
      playbackScene: "day",
      zoomInsThisWeek: next.zoomProgress.zoomInsThisWeek + 1,
    },
    crew: { ...next.crew, morale },
    actuals: {
      ...next.actuals,
      laborMinutesIdle: next.actuals.laborMinutesIdle + idleMinutes,
    },
  };
  return log(next, "floor", "zoom-in", null, "Down to the floor for hands-on work");
}

export function zoomOutToBoard(state: SimState): SimState {
  if (!weeklyZoomUnlocked(state.zoomProgress)) {
    throw new Error("Weekly zoom is not unlocked");
  }
  if (state.zoomProgress.playbackScene === "week") {
    return state;
  }
  return {
    ...state,
    zoomProgress: { ...state.zoomProgress, playbackScene: "week" },
  };
}

export function resetPlaybackZoomForWeek(state: SimState): SimState {
  if (!weeklyZoomUnlocked(state.zoomProgress)) {
    return {
      ...state,
      zoomProgress: { ...state.zoomProgress, playbackScene: "day", zoomInsThisWeek: 0 },
    };
  }
  return {
    ...state,
    zoomProgress: { ...state.zoomProgress, playbackScene: "week", zoomInsThisWeek: 0 },
  };
}

function lastHrCause(state: SimState): string | null {
  return state.actors.find((item) => item.id === "hr")?.lastDecisionId ?? null;
}

function maybeDefaultToBoardScene(progress: ZoomProgressState): ZoomProgressState {
  if (weeklyZoomUnlocked(progress) && progress.playbackScene === "day") {
    return { ...progress, playbackScene: "week" };
  }
  return progress;
}