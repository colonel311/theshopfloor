import { describe, expect, it } from "vitest";
import {
  advanceDay,
  commitPendingCrewAtRunWeek,
  createSim,
  hireShiftLead,
  investSystemHabit,
  isPlayerInputAllowed,
  setPendingCrewAtMold,
  simulateMonth,
  zoomInToFloor,
  zoomOutToBoard,
  zoomSceneForPhase,
} from "../src/sim";
import { rollCrewAbsenteeism } from "../src/sim/absenteeism";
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
    let state = unlockedBoard(createSim(4, "schedule-true"));
    state = commitPendingCrewAtRunWeek(setPendingCrewAtMold(state, 3));
    state = advanceDay(state);
    state = {
      ...state,
      weekMade: 10,
      actuals: { ...state.actuals, scrapKits: state.weekScrapAtStart + 5 },
    };
    expect(isMostlyRed(weekPerformanceScorecard(state))).toBe(true);
    state = zoomInToFloor(state);
    expect(state.zoomProgress.floorBurnout).toBe(true);
  });

  it("clears burnout after a mostly-green closed week", () => {
    const goodWeek = {
      weekIndex: 0,
      scheduleKits: 400,
      backlogIn: 0,
      dueKits: 400,
      madeKits: 420,
      shippedKits: 400,
      scrapKits: 2,
      backlogOut: 0,
      bankedKits: 20,
    };
    expect(isMostlyGreen(weekScorecardFromWeekClose(goodWeek))).toBe(true);
  });

  it("blocks zoom out while floor burnout is active", () => {
    let state = unlockedBoard(createSim(5, "schedule-true"));
    state = commitPendingCrewAtRunWeek(setPendingCrewAtMold(state, 3));
    state = advanceDay(state);
    state = {
      ...state,
      weekMade: 10,
      actuals: { ...state.actuals, scrapKits: state.weekScrapAtStart + 5 },
    };
    state = zoomInToFloor(state);
    expect(state.zoomProgress.floorBurnout).toBe(true);
    state = {
      ...state,
      zoomProgress: {
        ...state.zoomProgress,
        shiftLeadHired: true,
        shiftLeadHiredMonthIndex: 0,
        shiftLeadHiredDayNumber: 1,
      },
    };
    const scene = zoomSceneForPhase("playback", state.zoomProgress);
    expect(isPlayerInputAllowed(state, scene, "zoom.zoomOut")).toBe(false);
    expect(() => zoomOutToBoard(state)).toThrow(/burnout/i);
  });

  it("keeps golden month 21 when progression is untouched", () => {
    const month = simulateMonth(21, "schedule-true");
    expect(month.actuals.shippedKits).toBe(1800);
    expect(month.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
    expect(month.cashCents).toBe(2_376_000);
  });
});