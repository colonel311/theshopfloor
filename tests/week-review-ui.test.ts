/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_HABITS } from "../src/data/systemHabits";
import {
  advanceDay,
  applyWeekPlan,
  commitPendingCrewAtRunWeek,
  commitPendingOvertimeAtRunWeek,
  continueToNextMonth,
  createSim,
  hireShiftLead,
  investSystemHabit,
  projectZoomProgress,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
  simulateMonth,
} from "../src/sim";
import type { SimState, ZoomProgressState } from "../src/sim/types";
import { mountWeekReviewPanel } from "../src/ui/review";
import { mountMonthEndReviewPanel } from "../src/ui/monthComplete";
import {
  mountWeekBoardProgressTiles,
  padRollingWindowSlots,
  WEEK_BOARD_TILE_SLOTS,
} from "../src/ui/weekBoardProgressTiles";
import { blockedReasonPlainText } from "../src/ui/zoomReviewBlockedReason";
import type { ZoomReviewBlockedReason } from "../src/sim/zoomActionGuards";

const REQUIRED_WEEK_HABITS = {
  "standard-work": true,
  "visual-board": true,
} as const satisfies ZoomProgressState["habits"];

function afterMonthPause(state: SimState): SimState {
  return state.monthClose ? continueToNextMonth(state) : state;
}

function runCommittedWeek(
  state: SimState,
  makeTarget: SimState["weekPlan"]["makeTarget"],
  overtimeMinutes = 0,
  continueAfter = true,
): SimState {
  let next = afterMonthPause(state);
  next = applyWeekPlan(next, {
    makeTarget,
    overtimeMinutes: 0,
    pace: 1,
    scrapBias: 0,
    materialRefillGrams: next.weekPlan.materialRefillGrams,
    batchKits: next.weekPlan.batchKits,
    runOrder: next.weekPlan.runOrder,
  });
  next = setPendingOvertimeWeeks(next, 1, overtimeMinutes);
  next = commitPendingOvertimeAtRunWeek(next);
  next = commitPendingCrewAtRunWeek(setPendingCrewAtMold(next, 3));
  const days = next.industry.calendar.daysPerWeek;
  for (let d = 0; d < days; d += 1) {
    next = advanceDay(next);
  }
  return continueAfter ? afterMonthPause(next) : next;
}

function weekReviewStateAfterWeeks(weeks: number): SimState {
  let state = createSim(11, "schedule-true");
  for (let w = 0; w < weeks; w += 1) {
    state = runCommittedWeek(state, "capacity");
  }
  return state;
}

describe("week review UI", () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("pads rolling tiles to six slots", () => {
    const state = weekReviewStateAfterWeeks(2);
    const view = projectZoomProgress(state);
    const slots = padRollingWindowSlots(view.rollingWindow);
    expect(slots).toHaveLength(WEEK_BOARD_TILE_SLOTS);
    expect(slots.filter((s) => s.kind === "empty").length).toBe(WEEK_BOARD_TILE_SLOTS - 2);
  });

  it("maps tile colors to entry onTarget", () => {
    const state = weekReviewStateAfterWeeks(2);
    const view = projectZoomProgress(state);
    const slots = padRollingWindowSlots(view.rollingWindow);
    view.rollingWindow.entries.forEach((entry, i) => {
      const slot = slots[i];
      expect(slot?.kind).toBe("played");
      if (slot?.kind === "played") {
        expect(slot.onTarget).toBe(entry.onTarget);
        expect(slot.savedByOverdrive).toBe(entry.savedByOverdrive);
      }
    });
  });

  it("renders red tiles for missed weeks and Extra under overdrive saves", () => {
    const tiles = mountWeekBoardProgressTiles("Week board progress");
    document.body.append(tiles.root);
    tiles.sync(
      {
        entries: [
          { weekNumber: 1, label: "W1", onTarget: true, savedByOverdrive: false },
          { weekNumber: 2, label: "W2", onTarget: false, savedByOverdrive: false },
          { weekNumber: 3, label: "W3", onTarget: true, savedByOverdrive: true },
        ],
        justClosedIndex: 2,
      },
      false,
    );
    expect(tiles.root.querySelector(".tile-miss")).toBeTruthy();
    expect(tiles.root.querySelector(".week-board-tile-extra")?.textContent).toBe("Extra");
  });

  it("marks justClosedIndex on the tile slot", () => {
    const state = weekReviewStateAfterWeeks(2);
    const view = projectZoomProgress(state);
    const slots = padRollingWindowSlots(view.rollingWindow);
    const idx = view.rollingWindow.justClosedIndex;
    if (idx !== null) {
      expect(slots[idx]?.kind).toBe("played");
      if (slots[idx]?.kind === "played") {
        expect(slots[idx].justClosed).toBe(true);
      }
    }
  });

  it("names the reviewed week in the title line", () => {
    const state = weekReviewStateAfterWeeks(2);
    const panel = mountWeekReviewPanel();
    document.body.append(panel.root);
    panel.show(state.weekResults.at(-1)!, state);
    expect(panel.root.textContent).toContain("Week 2 review");
  });

  it("shows all habit rows when expanded without a px max-height clip", () => {
    const state = weekReviewStateAfterWeeks(1);
    const panel = mountWeekReviewPanel();
    document.body.append(panel.root);
    panel.show(state.weekResults.at(-1)!, state);
    const buyHabit = [...panel.root.querySelectorAll("button")].find(
      (b) => b.textContent === "Buy habit",
    );
    buyHabit?.click();
    const rows = panel.root.querySelectorAll(".week-review-habit-row");
    expect(rows.length).toBe(SYSTEM_HABITS.length);
    for (const row of rows) {
      expect((row as HTMLElement).hidden).toBe(false);
      expect((row as HTMLElement).offsetParent).not.toBeNull();
    }
    const list = panel.root.querySelector<HTMLElement>(".week-review-habit-list");
    expect(list?.classList.contains("habit-list-open")).toBe(true);
    const inlineMax = list?.style.maxHeight ?? "";
    expect(inlineMax === "" || inlineMax === "none").toBe(true);
    const computedMax = list ? getComputedStyle(list).maxHeight : "";
    expect(computedMax === "none" || computedMax === "").toBe(true);
    expect(list && list.scrollHeight <= list.clientHeight + 1).toBe(true);
    for (const habit of SYSTEM_HABITS) {
      expect(panel.root.textContent).toContain(habit.label);
    }
  });

  it("shows Owned for bought habits in the expanded list", () => {
    let state = weekReviewStateAfterWeeks(1);
    state = hireShiftLead(state);
    state = investSystemHabit(state, "standard-work");
    const panel = mountWeekReviewPanel();
    document.body.append(panel.root);
    panel.show(state.weekResults.at(-1)!, state);
    const buttons = [...panel.root.querySelectorAll<HTMLButtonElement>("button")];
    buttons.find((b) => b.textContent === "Buy habit")?.click();
    expect(panel.root.textContent).toContain("Owned");
    expect(panel.root.textContent).toContain("Standard work");
  });

  it("disables hire and habit buttons when guards disallow", () => {
    const state = weekReviewStateAfterWeeks(2);
    const panel = mountWeekReviewPanel();
    document.body.append(panel.root);
    const result = state.weekResults.at(-1)!;
    panel.show(result, state);
    const view = projectZoomProgress(state);
    const buttons = [...panel.root.querySelectorAll<HTMLButtonElement>("button")];
    const hire = buttons.find((b) => b.textContent === "Hire shift lead");
    const buyHabit = buttons.find((b) => b.textContent === "Buy habit");
    expect(hire?.disabled).toBe(!view.actions.hireShiftLead.allowed);
    expect(buyHabit?.disabled).toBe(!view.actions.buyHabit.allowed);
  });

  it("maps every blocked reason to plain English", () => {
    const reasons: ZoomReviewBlockedReason[] = [
      "run_inactive",
      "month_review_pending",
      "week_plan_locked",
      "wrong_scene",
      "systems_blocked",
      "already_hired",
      "habit_already_owned",
      "weekly_zoom_locked",
      "already_on_floor",
      "floor_burnout",
    ];
    for (const reason of reasons) {
      const text = blockedReasonPlainText(reason);
      expect(text).toBeTruthy();
      expect(text).not.toMatch(/_/);
    }
  });

  it("renders no cent or dollar amounts on week review", () => {
    let state = weekReviewStateAfterWeeks(2);
    state = hireShiftLead(state);
    const panel = mountWeekReviewPanel();
    document.body.append(panel.root);
    panel.show(state.weekResults.at(-1)!, state);
    const html = panel.root.innerHTML;
    expect(html).not.toMatch(/\$|cents|¢/i);
  });

  it("keeps review root visible when shown", () => {
    const state = weekReviewStateAfterWeeks(1);
    const panel = mountWeekReviewPanel();
    const shell = document.createElement("div");
    shell.className = "stage stage-week-review";
    shell.append(panel.root);
    document.body.append(shell);
    panel.show(state.weekResults.at(-1)!, state);
    expect(panel.root.hidden).toBe(false);
    expect(shell.contains(panel.root)).toBe(true);
    expect(getComputedStyle(panel.root).display).not.toBe("none");
  });

  it("shows board unlocked line when boardEarned and not burned out", () => {
    let state = weekReviewStateAfterWeeks(6);
    state = {
      ...state,
      zoomProgress: {
        ...state.zoomProgress,
        boardEarned: true,
        shiftLeadHired: true,
        habits: REQUIRED_WEEK_HABITS,
      },
    };
    const panel = mountWeekReviewPanel();
    document.body.append(panel.root);
    panel.show(state.weekResults.at(-1)!, state);
    expect(panel.root.textContent).toContain("Week board unlocked");
  });

  it("shows burnout line when floorBurnout", () => {
    const state = weekReviewStateAfterWeeks(2);
    const burned: SimState = {
      ...state,
      zoomProgress: { ...state.zoomProgress, floorBurnout: true },
    };
    const panel = mountWeekReviewPanel();
    document.body.append(panel.root);
    panel.show(burned.weekResults.at(-1)!, burned);
    expect(panel.root.textContent).toContain("Crew is burned out");
  });

  it("month-end panel shows tile strip and no money text", () => {
    const state = simulateMonth(21, "schedule-true");
    const panel = mountMonthEndReviewPanel();
    document.body.append(panel.root);
    panel.show(state);
    const text = panel.root.textContent ?? "";
    expect(/\$|profit|revenue|cash|P&L|variance/i.test(text)).toBe(false);
    expect(panel.root.querySelectorAll(".week-board-tile").length).toBe(WEEK_BOARD_TILE_SLOTS);
    expect(text).toContain("Next month");
  });
});