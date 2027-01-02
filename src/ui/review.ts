import { projectZoomProgress, type SimState } from "../sim";
import type { WeekResult } from "../sim/types";
import type { SystemHabitId } from "../data/systemHabits";
import { blockedReasonPlainText } from "./zoomReviewBlockedReason";
import { applyZoomReviewMutate } from "./zoomReviewActionDispatch";
import {
  bindExpandableHeightTransition,
  scheduleExpandedClipRelease,
  syncExpandableHeight,
} from "./habitListExpand";
import { mountWeekBoardProgressTiles } from "./weekBoardProgressTiles";

export interface WeekReviewPanel {
  readonly root: HTMLElement;
  show(result: WeekResult, state: SimState): void;
  hide(): void;
  onContinue(handler: () => void): void;
  onAction(handler: (mutate: (state: SimState) => SimState) => void): void;
}

export function mountWeekReviewPanel(): WeekReviewPanel {
  const root = document.createElement("section");
  root.className = "panel review-panel week-review-panel";
  root.hidden = true;

  const body = document.createElement("div");
  body.className = "week-review-body";

  const title = document.createElement("p");
  title.className = "week-review-title";
  title.textContent = "Week review";

  const shipBlock = document.createElement("div");
  shipBlock.className = "week-review-ship-block";

  const shipLine = document.createElement("p");
  shipLine.className = "week-review-ship-line";

  const shipStatus = document.createElement("p");
  shipStatus.className = "week-review-ship-status";

  const overdriveNote = document.createElement("p");
  overdriveNote.className = "week-review-note tabular";
  overdriveNote.hidden = true;

  shipBlock.append(shipLine, shipStatus, overdriveNote);

  const boardTiles = mountWeekBoardProgressTiles("Week board progress");

  const streakLine = document.createElement("p");
  streakLine.className = "week-review-streak tabular";
  const streakMain = document.createElement("span");
  streakMain.className = "week-review-streak-main";
  const streakNeeded = document.createElement("span");
  streakNeeded.className = "week-review-streak-needed muted";
  streakLine.append(streakMain, streakNeeded);

  const rows = document.createElement("div");
  rows.className = "week-review-rows";

  const avgRow = document.createElement("div");
  avgRow.className = "week-review-row";
  const avgLabel = document.createElement("span");
  avgLabel.className = "week-review-row-label";
  avgLabel.textContent = "Six-week average";
  const avgValue = document.createElement("span");
  avgValue.className = "week-review-row-value";
  avgRow.append(avgLabel, avgValue);

  const leadRow = document.createElement("div");
  leadRow.className = "week-review-row";
  const leadLabel = document.createElement("span");
  leadLabel.className = "week-review-row-label";
  leadLabel.textContent = "Shift lead";
  const leadValue = document.createElement("span");
  leadValue.className = "week-review-row-value week-review-row-action";
  leadRow.append(leadLabel, leadValue);

  const habitRow = document.createElement("div");
  habitRow.className = "week-review-row";
  const habitLabel = document.createElement("span");
  habitLabel.className = "week-review-row-label";
  habitLabel.textContent = "Habits";
  const habitValue = document.createElement("span");
  habitValue.className = "week-review-row-value week-review-row-action";
  habitRow.append(habitLabel, habitValue);

  rows.append(avgRow, leadRow, habitRow);

  const habitList = document.createElement("div");
  habitList.className = "week-review-habit-list";
  habitList.setAttribute("aria-hidden", "true");
  const habitListInner = document.createElement("div");
  habitListInner.className = "week-review-habit-list-inner";
  habitList.append(habitListInner);

  const boardNote = document.createElement("p");
  boardNote.className = "week-review-status-line";
  boardNote.hidden = true;

  const cont = document.createElement("button");
  cont.type = "button";
  cont.className = "btn-primary week-review-continue";
  cont.textContent = "Next week";

  body.append(
    title,
    shipBlock,
    boardTiles.root,
    streakLine,
    rows,
    habitList,
    boardNote,
    cont,
  );
  root.append(body);

  let continueHandler: (() => void) | null = null;
  let actionHandler: ((mutate: (state: SimState) => SimState) => void) | null = null;
  let habitsExpanded = false;
  let animateTiles = true;
  let lastView: ReturnType<typeof projectZoomProgress> | null = null;

  cont.addEventListener("click", () => continueHandler?.());
  bindExpandableHeightTransition(habitList);

  function syncHabitListHeight(): void {
    syncExpandableHeight(habitList, habitListInner, habitsExpanded);
  }

  function collapseHabitListStyles(): void {
    habitListInner.replaceChildren();
    syncExpandableHeight(habitList, habitListInner, false);
  }

  function dispatch(inputType: "hireShiftLead" | "buyHabit", habitId?: SystemHabitId): void {
    if (!actionHandler) {
      return;
    }
    actionHandler((state) => {
      const next = applyZoomReviewMutate(state, inputType, habitId);
      return next ?? state;
    });
  }

  function setHabitsExpanded(open: boolean, skipHeightSync = false): void {
    habitsExpanded = open;
    habitList.classList.toggle("habit-list-open", open);
    habitList.setAttribute("aria-hidden", open ? "false" : "true");
    if (!open) {
      syncHabitListHeight();
      return;
    }
    if (!skipHeightSync) {
      syncHabitListHeight();
      requestAnimationFrame(() => {
        syncHabitListHeight();
        scheduleExpandedClipRelease(habitList);
      });
    }
  }

  function afterHabitListRender(): void {
    if (!habitsExpanded) {
      return;
    }
    syncHabitListHeight();
    requestAnimationFrame(() => {
      syncHabitListHeight();
      scheduleExpandedClipRelease(habitList);
    });
  }

  function renderLeadAction(
    host: HTMLElement,
    hired: boolean,
    action: ReturnType<typeof projectZoomProgress>["actions"]["hireShiftLead"],
  ): void {
    host.replaceChildren();
    if (hired) {
      const status = document.createElement("span");
      status.className = "status-ok";
      status.textContent = "Hired";
      host.append(status);
      return;
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-outlined";
    btn.textContent = "Hire shift lead";
    btn.disabled = !action.allowed;
    const hint = blockedReasonPlainText(action.blockedReason);
    if (hint && !action.allowed) {
      btn.title = hint;
    }
    btn.addEventListener("click", () => dispatch("hireShiftLead"));
    host.append(btn);
    if (hint && !action.allowed) {
      const line = document.createElement("span");
      line.className = "action-blocked-hint tabular";
      line.textContent = hint;
      host.append(line);
    }
  }

  function renderHabitAction(
    host: HTMLElement,
    habitCount: number,
    habitsRequired: number,
    buyAction: ReturnType<typeof projectZoomProgress>["actions"]["buyHabit"],
  ): void {
    host.replaceChildren();
    const count = document.createElement("span");
    count.className = "tabular";
    count.textContent = `${habitCount} of ${habitsRequired}`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-outlined";
    btn.textContent = "Buy habit";
    btn.disabled = !buyAction.allowed;
    const hint = blockedReasonPlainText(buyAction.blockedReason);
    if (hint && !buyAction.allowed) {
      btn.title = hint;
    }
    btn.addEventListener("click", () => {
      const nextOpen = !habitsExpanded;
      setHabitsExpanded(nextOpen, true);
      if (lastView) {
        renderHabitList(lastView);
      }
    });
    host.append(count, btn);
  }

  function renderHabitList(view: ReturnType<typeof projectZoomProgress>): void {
    habitListInner.replaceChildren();
    if (!habitsExpanded) {
      return;
    }
    for (const habit of view.availableHabits) {
      const row = document.createElement("div");
      row.className = "week-review-habit-row";

      const name = document.createElement("span");
      name.className = "week-review-habit-name";
      name.textContent = habit.displayName;

      const action = document.createElement("div");
      action.className = "week-review-habit-action";

      if (habit.owned) {
        const owned = document.createElement("span");
        owned.className = "status-ok";
        owned.textContent = "Owned";
        action.append(owned);
      } else {
        const buy = document.createElement("button");
        buy.type = "button";
        buy.className = "btn-outlined habit-buy-btn";
        buy.textContent = "Buy";
        buy.disabled = !habit.canBuy;
        const hint = blockedReasonPlainText(habit.blockedReason);
        if (hint && !habit.canBuy) {
          buy.title = hint;
        }
        buy.addEventListener("click", () => {
          if (habit.canBuy) {
            dispatch("buyHabit", habit.id as SystemHabitId);
          }
        });
        action.append(buy);
        if (hint && !habit.canBuy) {
          const line = document.createElement("span");
          line.className = "action-blocked-hint tabular";
          line.textContent = hint;
          action.append(line);
        }
      }

      row.append(name, action);
      habitListInner.append(row);
    }
    afterHabitListRender();
  }

  function show(_result: WeekResult, state: SimState): void {
    const view = projectZoomProgress(state);
    lastView = view;
    root.hidden = false;

    const closed = view.lastClosedWeek;
    title.textContent =
      closed?.weekNumber != null ? `Week ${closed.weekNumber} review` : "Week review";
    const showShip =
      closed &&
      closed.shippedKits !== null &&
      closed.dueKits !== null;
    shipLine.hidden = !showShip;
    shipStatus.hidden = !showShip;
    if (showShip && closed) {
      shipLine.textContent = `Shipped ${closed.shippedKits} of ${closed.dueKits} kits`;
      shipStatus.textContent = closed.onTarget ? "On target" : "Missed";
      shipStatus.className = closed.onTarget
        ? "week-review-ship-status status-ok"
        : "week-review-ship-status status-bad";
    }

    const justIdx = view.rollingWindow.justClosedIndex;
    const justEntry = justIdx !== null ? view.rollingWindow.entries[justIdx] : undefined;
    overdriveNote.hidden = !(justEntry?.savedByOverdrive);
    overdriveNote.textContent = "Extra kits made up the shortfall.";

    boardTiles.sync(view.rollingWindow, animateTiles);
    animateTiles = false;

    const counted = view.rollingWeeksCounted;
    const above = view.rollingWeeksAboveTarget;
    const required = view.rollingWeeksAboveTargetRequired;
    const metStreak = above >= required;
    streakMain.textContent = `${above} of ${counted} weeks on target`;
    streakNeeded.textContent = metStreak ? "" : `${required} needed`;
    streakNeeded.hidden = metStreak;
    streakLine.classList.toggle("status-ok", metStreak);

    if (view.rollingWeeksCounted < view.rollingWeeksRequired) {
      avgValue.textContent = "Needs 6 weeks";
      avgValue.className = "week-review-row-value tabular muted";
    } else {
      const on = view.rollingAverageUnlockSatisfied;
      avgValue.textContent = on ? "On target" : "Off target";
      avgValue.className = on
        ? "week-review-row-value status-ok"
        : "week-review-row-value status-bad";
    }

    renderLeadAction(leadValue, view.shiftLeadHired, view.actions.hireShiftLead);
    renderHabitAction(
      habitValue,
      view.habitCount,
      view.habitsRequired,
      view.actions.buyHabit,
    );
    renderHabitList(view);

    boardNote.hidden = true;
    boardNote.className = "week-review-status-line";
    if (view.floorBurnout) {
      boardNote.hidden = false;
      boardNote.className = "week-review-status-line status-bad";
      boardNote.textContent = "Crew is burned out. The week board is paused.";
    } else if (view.boardEarned) {
      boardNote.hidden = false;
      boardNote.className = "week-review-status-line status-ok";
      boardNote.textContent = "Week board unlocked";
    }
  }

  return {
    root,
    show,
    hide() {
      root.hidden = true;
      habitsExpanded = false;
      habitList.classList.remove("habit-list-open");
      habitList.setAttribute("aria-hidden", "true");
      collapseHabitListStyles();
      animateTiles = true;
      lastView = null;
    },
    onContinue(handler) {
      continueHandler = handler;
    },
    onAction(handler) {
      actionHandler = handler;
    },
  };
}