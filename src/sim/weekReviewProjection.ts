import {
  SYSTEM_HABITS,
  type SystemHabitId,
  habitDef,
} from "../data/systemHabits";
import { isMonthReviewPending } from "./calendar";
import type { SimState } from "./types";
import {
  weekBeatsTierTargets,
  weekCloseMetrics,
  weekSavedByOverdrive,
  type WeekMetricSample,
} from "./weekScorecardMetrics";
import { zoomSceneForPhase, type ZoomScene } from "./scene";
import {
  guardBuyHabit,
  guardHireShiftLead,
  guardZoomIn,
  type AvailableHabitProjection,
  type LastClosedWeekProjection,
  type RollingWindowProjection,
  type RollingWindowWeek,
  type ZoomReviewActionProjection,
  type ZoomReviewBlockedReason,
} from "./zoomActionGuards";

function habitIdForBuyAction(state: SimState): SystemHabitId {
  const unowned = SYSTEM_HABITS.find((habit) => !state.zoomProgress.habits[habit.id]);
  return unowned?.id ?? SYSTEM_HABITS[0]!.id;
}

function rollingWeekIdentity(
  sample: WeekMetricSample,
  state: SimState,
): { readonly weekNumber: number | null; readonly label: string | null } {
  if (sample.weekIndex !== null) {
    const weekNumber = sample.weekIndex + 1;
    return { weekNumber, label: `W${weekNumber}` };
  }
  const last = state.weekResults.at(-1);
  if (last) {
    const weekNumber = last.weekIndex + 1;
    return { weekNumber, label: `W${weekNumber}` };
  }
  return { weekNumber: null, label: null };
}

function isJustClosedWeekBoundary(state: SimState): boolean {
  if (state.zoomProgress.recentWeekMetrics.length === 0) {
    return false;
  }
  if (isMonthReviewPending(state)) {
    return true;
  }
  return state.clock.dayIndex === 0;
}

export function projectRollingWindow(state: SimState): RollingWindowProjection {
  const tier = state.zoomProgress.scorecardTier;
  const metrics = state.zoomProgress.recentWeekMetrics;
  const entries: RollingWindowWeek[] = metrics.map((sample) => {
    const { weekNumber, label } = rollingWeekIdentity(sample, state);
    return {
      weekNumber,
      label,
      onTarget: weekBeatsTierTargets(sample, tier),
      savedByOverdrive: weekSavedByOverdrive(sample, tier),
    };
  });
  const justClosedIndex = isJustClosedWeekBoundary(state) ? entries.length - 1 : null;
  return { entries, justClosedIndex };
}

export function projectLastClosedWeek(state: SimState): LastClosedWeekProjection | null {
  const last = state.weekResults.at(-1);
  if (last) {
    const sample = weekCloseMetrics(last);
    return {
      weekNumber: last.weekIndex + 1,
      shippedKits: last.shippedKits,
      dueKits: last.dueKits,
      onTarget: weekBeatsTierTargets(sample, state.zoomProgress.scorecardTier),
    };
  }
  const sample = state.zoomProgress.recentWeekMetrics.at(-1);
  if (!sample) {
    return null;
  }
  const { weekNumber } = rollingWeekIdentity(sample, state);
  return {
    weekNumber,
    shippedKits: sample.shippedKits,
    dueKits: sample.dueKits,
    onTarget: weekBeatsTierTargets(sample, state.zoomProgress.scorecardTier),
  };
}

function toActionProjection(
  inputType: ZoomReviewActionProjection["inputType"],
  guard: { readonly allowed: boolean; readonly blockedReason: ZoomReviewBlockedReason | null },
): ZoomReviewActionProjection {
  return { inputType, allowed: guard.allowed, blockedReason: guard.blockedReason };
}

export function projectZoomReviewActions(state: SimState): {
  readonly hireShiftLead: ZoomReviewActionProjection;
  readonly buyHabit: ZoomReviewActionProjection;
  readonly zoomIn: ZoomReviewActionProjection;
  readonly availableHabits: readonly AvailableHabitProjection[];
} {
  const reviewScene: ZoomScene = zoomSceneForPhase("week-review", state.zoomProgress);
  const zoomInScene: ZoomScene =
    state.clock.dayIndex > 0 && !isMonthReviewPending(state)
      ? zoomSceneForPhase("playback", state.zoomProgress)
      : reviewScene;

  const hireShiftLead = toActionProjection(
    "hireShiftLead",
    guardHireShiftLead(state, reviewScene),
  );
  const buyHabit = toActionProjection(
    "buyHabit",
    guardBuyHabit(state, reviewScene, habitIdForBuyAction(state)),
  );
  const zoomIn = toActionProjection("zoomIn", guardZoomIn(state, zoomInScene));

  const availableHabits: AvailableHabitProjection[] = SYSTEM_HABITS.map((habit) => {
    const owned = Boolean(state.zoomProgress.habits[habit.id]);
    if (owned) {
      return {
        id: habit.id,
        displayName: habitDef(habit.id).label,
        owned: true,
        canBuy: false,
        blockedReason: null,
      };
    }
    const guard = guardBuyHabit(state, reviewScene, habit.id);
    return {
      id: habit.id,
      displayName: habit.label,
      owned: false,
      canBuy: guard.allowed,
      blockedReason: guard.blockedReason,
    };
  });
  return { hireShiftLead, buyHabit, zoomIn, availableHabits };
}