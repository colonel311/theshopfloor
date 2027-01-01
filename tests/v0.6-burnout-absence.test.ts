import { describe, expect, it } from "vitest";
import {
  advanceDay,
  boardSceneAllowed,
  commitPendingCrewAtRunWeek,
  commitPendingOvertimeAtRunWeek,
  createSim,
  effectivePlaybackScene,
  hireShiftLead,
  investSystemHabit,
  isPlayerInputAllowed,
  resetPlaybackZoomForWeek,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
  persistGameThroughJson,
  simulateMonth,
  zoomInToFloor,
  zoomOutToBoard,
  zoomSceneForPhase,
  applyWeekPlan,
} from "../src/sim";
import { rollCrewAbsenteeism } from "../src/sim/absenteeism";
import { packLaborMinutesPool } from "../src/sim/events";
import {
  isMostlyGreen,
  isMostlyRed,
  weekPerformanceScorecard,
  weekScorecardFromWeekClose,
} from "../src/sim/weekScorecard";

function unlockedBoard(state: ReturnType<typeof createSim>) {
  let next = hireShiftLead(state);
  next = investSystemHabit(next, "standard-work");
  next = investSystemHabit(next, "visual-board");
  return next;
}

function weekPlanLowOutput(state: ReturnType<typeof createSim>) {
  return applyWeekPlan(state, {
    makeTarget: 10,
    overtimeMinutes: 0,
    pace: 1,
    scrapBias: 0,
    materialRefillGrams: state.weekPlan.materialRefillGrams,
    batchKits: 5,
    runOrder: state.weekPlan.runOrder,
  });
}

function weekPlanMostlyGreenClose(state: ReturnType<typeof createSim>) {
  return applyWeekPlan(state, {
    makeTarget: "capacity",
    overtimeMinutes: 600,
    pace: 1,
    scrapBias: 0,
    materialRefillGrams: state.weekPlan.materialRefillGrams,
    batchKits: state.weekPlan.batchKits,
    runOrder: state.weekPlan.runOrder,
  });
}

function commitGreenRecoveryWeek(state: ReturnType<typeof createSim>) {
  let next = weekPlanMostlyGreenClose(state);
  next = setPendingOvertimeWeeks(next, 1, 600);
  next = commitPendingOvertimeAtRunWeek(next);
  next = commitPendingCrewAtRunWeek(setPendingCrewAtMold(next, 4));
  for (let d = 0; d < next.industry.calendar.daysPerWeek; d += 1) {
    next = advanceDay(next);
  }
  return next;
}

function burnOutViaZoomIn(state: ReturnType<typeof createSim>) {
  let next = advanceDay(state);
  next = {
    ...next,
    weekMade: 10,
    actuals: { ...next.actuals, scrapKits: next.weekScrapAtStart + 5 },
  };
  expect(isMostlyRed(weekPerformanceScorecard(next))).toBe(true);
  return zoomInToFloor(next);
}

describe("v0.6 burnout and absenteeism", () => {
  it("has zero call-outs at baseline morale", () => {
    let state = commitPendingCrewAtRunWeek(setPendingCrewAtMold(createSim(3, "schedule-true"), 3));
    state = { ...state, crew: { ...state.crew, morale: 100 } };
    for (let d = 0; d < 10; d += 1) {
      state = rollCrewAbsenteeism(state);
      expect(state.crewAbsentToday).toEqual({ mold: 0, pack: 0 });
    }
  });

  it("increases absences when morale is low", () => {
    let state = commitPendingCrewAtRunWeek(setPendingCrewAtMold(createSim(11, "schedule-true"), 3));
    state = { ...state, crew: { ...state.crew, morale: 15 } };
    let totalAbsent = 0;
    for (let d = 0; d < 25; d += 1) {
      state = rollCrewAbsenteeism(state);
      totalAbsent += state.crewAbsentToday.mold + state.crewAbsentToday.pack;
    }
    expect(totalAbsent).toBeGreaterThan(0);
  });

  it("reduces pack labor pool by one regular day when one packer is absent", () => {
    const state = commitPendingCrewAtRunWeek(setPendingCrewAtMold(createSim(2, "schedule-true"), 2));
    expect(state.crew.atPack).toBeGreaterThanOrEqual(2);
    const fullPool = packLaborMinutesPool(state);
    const oneAbsent = packLaborMinutesPool({
      ...state,
      crewAbsentToday: { mold: 0, pack: 1 },
    });
    expect(fullPool - oneAbsent).toBe(state.industry.calendar.regularMinutesPerDay);
  });

  it("exposes absent and present crew on the day timeline", () => {
    let state = commitPendingCrewAtRunWeek(setPendingCrewAtMold(createSim(12, "schedule-true"), 3));
    state = { ...state, crew: { ...state.crew, morale: 20 } };
    state = advanceDay(state);
    const tl = state.lastDayTimeline;
    expect(tl).not.toBeNull();
    expect(tl!.crewAbsentMold + tl!.crewAbsentPack).toBe(
      state.crewAbsentToday.mold + state.crewAbsentToday.pack,
    );
    expect(tl!.crewPresentMold).toBe(Math.max(0, 3 - state.crewAbsentToday.mold));
  });

  it("sets floor burnout when zooming in on a mostly-red week", () => {
    let base = unlockedBoard(createSim(4, "schedule-true"));
    base = weekPlanLowOutput(base);
    base = commitPendingCrewAtRunWeek(setPendingCrewAtMold(base, 3));
    const state = burnOutViaZoomIn(base);
    expect(state.zoomProgress.floorBurnout).toBe(true);
    expect(effectivePlaybackScene(state.zoomProgress)).toBe("day");
  });

  it("clears burnout after a mostly-green closed week via engine", () => {
    let state = unlockedBoard(createSim(21, "schedule-true"));
    state = weekPlanLowOutput(state);
    state = commitPendingCrewAtRunWeek(setPendingCrewAtMold(state, 3));
    state = burnOutViaZoomIn(state);
    const toWeekStart = state.industry.calendar.daysPerWeek - state.clock.dayIndex;
    for (let d = 0; d < toWeekStart; d += 1) {
      state = advanceDay(state);
    }
    expect(state.zoomProgress.floorBurnout).toBe(true);
    state = hireShiftLead(state);
    let closedGreen = false;
    for (let attempt = 0; attempt < 5 && state.zoomProgress.floorBurnout; attempt += 1) {
      state = commitGreenRecoveryWeek(state);
      const week = state.weekResults.at(-1);
      expect(week).toBeDefined();
      if (isMostlyGreen(weekScorecardFromWeekClose(week!))) {
        closedGreen = true;
      }
    }
    expect(closedGreen).toBe(true);
    expect(state.zoomProgress.floorBurnout).toBe(false);
    expect(boardSceneAllowed(state.zoomProgress)).toBe(true);
  });

  it("keeps floor scene after rehire while burned out", () => {
    let state = unlockedBoard(createSim(5, "schedule-true"));
    state = weekPlanLowOutput(state);
    state = commitPendingCrewAtRunWeek(setPendingCrewAtMold(state, 3));
    state = burnOutViaZoomIn(state);
    const toWeekStart = state.industry.calendar.daysPerWeek - state.clock.dayIndex;
    for (let d = 0; d < toWeekStart; d += 1) {
      state = advanceDay(state);
    }
    expect(state.zoomProgress.floorBurnout).toBe(true);
    state = hireShiftLead(state);
    expect(state.zoomProgress.shiftLeadHired).toBe(true);
    expect(state.zoomProgress.floorBurnout).toBe(true);
    expect(boardSceneAllowed(state.zoomProgress)).toBe(false);
    expect(effectivePlaybackScene(state.zoomProgress)).toBe("day");
    expect(zoomSceneForPhase("week-plan", state.zoomProgress)).toBe("day");
    const playback = zoomSceneForPhase("playback", state.zoomProgress);
    expect(isPlayerInputAllowed(state, playback, "zoom.zoomOut")).toBe(false);
    expect(() => zoomOutToBoard(state)).toThrow(/burnout/i);
  });

  it("resetPlaybackZoomForWeek stays on floor when burned out", () => {
    let state = unlockedBoard(createSim(9, "schedule-true"));
    state = weekPlanLowOutput(state);
    state = commitPendingCrewAtRunWeek(setPendingCrewAtMold(state, 3));
    state = burnOutViaZoomIn(state);
    const toWeekStart = state.industry.calendar.daysPerWeek - state.clock.dayIndex;
    for (let d = 0; d < toWeekStart; d += 1) {
      state = advanceDay(state);
    }
    expect(state.zoomProgress.floorBurnout).toBe(true);
    state = hireShiftLead(state);
    state = resetPlaybackZoomForWeek(state);
    expect(state.zoomProgress.playbackScene).toBe("day");
    expect(zoomSceneForPhase("playback", state.zoomProgress)).toBe("day");
  });

  it("round-trips active floor burnout through save", () => {
    let state = burnOutViaZoomIn(unlockedBoard(createSim(10, "schedule-true")));
    const restored = persistGameThroughJson(10, "week-plan", 650, state);
    expect(restored.zoomProgress.floorBurnout).toBe(true);
    expect(zoomSceneForPhase("week-plan", restored.zoomProgress)).toBe("day");
  });

  it("keeps golden month 21 when progression is untouched", () => {
    const month = simulateMonth(21, "schedule-true");
    expect(month.actuals.shippedKits).toBe(1800);
    expect(month.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
    expect(month.cashCents).toBe(2_376_000);
  });
});