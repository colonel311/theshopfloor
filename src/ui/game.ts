import { floorLayout } from "../data/floor";
import { drawFloor } from "../render/floor";
import { floorAnchorForTap, type FloorTarget } from "../render/hit";
import { floorRenderModel } from "../render/model";
import {
  advanceDay,
  buildSceneModel,
  createSim,
  floorTweaksAllowed,
  isPlayerInputAllowed,
  projectFloor,
  projectWeekBoard,
  weekPlanInputsAllowed,
  zoomSceneForPhase,
} from "../sim";
import {
  applyWeekPlan,
  defaultWeekPlan,
  setMachinePace,
  setMaintenanceDefer,
  setScrapBias,
  shiftCrewToMold,
} from "../sim/player";
import { FloorTweakLockedError } from "../sim/scene";
import { WeekPlanLockedError } from "../sim/weekPlan";
import type { SimState, WeekResult } from "../sim/types";
import { mountMonthCompletePanel } from "./monthComplete";
import { mountPlaybackBar } from "./playback";
import { mountPopover } from "./popover";
import { mountWeekReviewPanel } from "./review";
import { mountEventPanel } from "./eventPanel";
import { mountSecondKitPanel } from "./secondKitPanel";
import { mountQualityReturnsPanel } from "./qualityReturnsPanel";
import { mountScheduleStrip } from "./schedule";
import { mountGameHeader } from "./header";
import { mountShell } from "./shell";
import { mountStarvationStrip } from "./starvationStrip";
import { mountWeekBoardPlaceholder } from "./weekBoardPlaceholder";
import { applyZoomSceneAttributes, runZoomTransition } from "./zoomTransition";

type Phase = "week-plan" | "playback" | "week-review" | "month-complete";

export function mountGame(root: HTMLElement): void {
  let state = createSim(7, "schedule-true");
  let phase: Phase = "week-plan";
  let msPerDay = 650;
  let playing = false;
  let lastTick = 0;
  let accumulator = 0;
  let lastReview: WeekResult | null = null;

  const shell = mountShell(root);
  const header = mountGameHeader();
  const schedule = mountScheduleStrip();
  const eventPanel = mountEventPanel();
  const secondKitPanel = mountSecondKitPanel();
  const qualityReturnsPanel = mountQualityReturnsPanel();
  const review = mountWeekReviewPanel();
  const monthComplete = mountMonthCompletePanel();
  const playback = mountPlaybackBar();
  const starvation = mountStarvationStrip();
  const weekBoard = mountWeekBoardPlaceholder();
  const popover = mountPopover(shell.stage, shell.canvas);

  const eventsStack = document.createElement("div");
  eventsStack.className = "events-stack";

  shell.stage.insertBefore(header.root, shell.canvas);
  shell.stage.insertBefore(weekBoard.root, shell.canvas);
  shell.stage.insertBefore(schedule.root, shell.canvas);
  shell.stage.insertBefore(starvation.root, shell.canvas);
  shell.stage.insertBefore(eventsStack, shell.canvas);
  eventsStack.append(
    eventPanel.root,
    secondKitPanel.root,
    qualityReturnsPanel.root,
  );
  shell.stage.append(review.root, monthComplete.root);
  shell.footer.append(playback.root);

  const context = shell.canvas.getContext("2d");
  if (!context) {
    throw new Error("Canvas 2D unavailable");
  }
  const ctx: CanvasRenderingContext2D = context;

  function apply(next: SimState): void {
    state = next;
    if (phase === "week-plan") {
      schedule.setPlanState(state);
      eventPanel.sync(state, !state.secondKit.arrived);
      secondKitPanel.sync(state, true);
      qualityReturnsPanel.sync(state, true);
    }
    paint();
  }

  schedule.onPlanChange(apply);
  eventPanel.onChange(apply);
  secondKitPanel.onChange(apply);
  qualityReturnsPanel.onChange(apply);

  function startPlayback(): void {
    phase = "playback";
    playing = true;
    lastTick = 0;
    accumulator = 0;
    playback.setPlaying(true);
    paint();
  }

  schedule.onRunWeek(() => {
    if (phase !== "week-plan") {
      return;
    }
    if (!state.playerOverridesMakeTarget) {
      const fresh = defaultWeekPlan(state);
      state = { ...state, weekPlan: { ...state.weekPlan, makeTarget: fresh.makeTarget } };
    }
    review.hide();
    monthComplete.hide();
    popover.close();
    runZoomTransition(shell.stage, "day", startPlayback);
  });

  review.onContinue(() => {
    review.hide();
    const weeksDone = state.weekResults.length;
    if (state.finished || weeksDone >= state.industry.calendar.weeksPerMonth) {
      phase = "month-complete";
      monthComplete.show(state);
      paint();
      return;
    }
    state = { ...state, playerOverridesMakeTarget: false };
    runZoomTransition(shell.stage, "week", () => {
      phase = "week-plan";
      schedule.setPlanState(state);
      paint();
    });
  });

  playback.onPause(() => {
    playing = false;
  });
  playback.onPlay(() => {
    playing = true;
    lastTick = performance.now();
  });
  playback.onSpeed((ms) => {
    msPerDay = ms;
  });

  function actionsForTarget(target: FloorTarget | null, anchorX: number, anchorY: number): void {
    if (!target) {
      popover.close();
      return;
    }
    const scene = zoomSceneForPhase(phase);
    if (phase === "week-plan" && weekPlanInputsAllowed(state, scene)) {
      if (target === "resin") {
        popover.open(anchorX, anchorY, [
          { id: "refill+50", label: "Add 50 kg resin" },
          { id: "refill-50", label: "Remove 50 kg order" },
        ]);
        return;
      }
      if (target === "mold" || target === "worker-mold") {
        popover.open(anchorX, anchorY, [
          { id: "make-up", label: "Raise make target" },
          { id: "make-down", label: "Lower make target" },
        ]);
      }
      return;
    }
    if (phase !== "playback" || !floorTweaksAllowed(state, "day")) {
      popover.close();
      return;
    }
    const actions =
      target === "mold"
        ? [
            { id: "pace-up", label: "Run mold press faster" },
            { id: "pace-down", label: "Run mold press slower" },
            {
              id: "maint",
              label: state.playerMaintenanceDefer
                ? "Run mold maintenance"
                : "Skip mold maintenance",
            },
          ]
        : target === "worker-mold" || target === "worker-pack"
          ? [
              { id: "crew-mold", label: "Move crew to mold press" },
              { id: "crew-pack", label: "Move crew to pack bench" },
            ]
          : target === "scrap"
            ? [
                { id: "more-rework", label: "Send more kits to rework" },
                { id: "more-scrap", label: "Send more kits to scrap" },
              ]
            : target === "ship"
              ? [{ id: "crew-pack", label: "Staff pack bench for shipping" }]
              : [];
    if (actions.length > 0) {
      popover.open(anchorX, anchorY, actions);
    }
  }

  popover.onPick((id) => {
    const scene = zoomSceneForPhase(phase);
  try {
    if (phase === "week-plan") {
      if (id === "refill+50" && isPlayerInputAllowed(state, scene, "weekPlan.materialRefill")) {
        apply(
          applyWeekPlan(state, {
            materialRefillGrams: state.weekPlan.materialRefillGrams + 50_000,
          }),
        );
      } else if (id === "refill-50" && isPlayerInputAllowed(state, scene, "weekPlan.materialRefill")) {
        apply(
          applyWeekPlan(state, {
            materialRefillGrams: Math.max(0, state.weekPlan.materialRefillGrams - 50_000),
          }),
        );
      } else if (id === "make-up" && isPlayerInputAllowed(state, scene, "weekPlan.makeTarget")) {
        const cur =
          state.weekPlan.makeTarget === "capacity"
            ? state.weekDue
            : (state.weekPlan.makeTarget as number);
        apply(applyWeekPlan(state, { makeTarget: cur + 25 }));
      } else if (id === "make-down" && isPlayerInputAllowed(state, scene, "weekPlan.makeTarget")) {
        const due = state.weekDue;
        const next =
          state.weekPlan.makeTarget === "capacity"
            ? Math.round(due * 1.4)
            : Math.max(0, (state.weekPlan.makeTarget as number) - 25);
        apply(applyWeekPlan(state, { makeTarget: next }));
      }
      return;
    }
    if (id === "pace-up" && isPlayerInputAllowed(state, "day", "floor.pace")) {
      apply(setMachinePace(state, state.weekPlan.pace + 0.1));
    } else if (id === "pace-down" && isPlayerInputAllowed(state, "day", "floor.pace")) {
      apply(setMachinePace(state, state.weekPlan.pace - 0.1));
    } else if (id === "maint" && isPlayerInputAllowed(state, "day", "floor.maintenance")) {
      apply(setMaintenanceDefer(state, !state.playerMaintenanceDefer));
    } else if (id === "crew-mold" && isPlayerInputAllowed(state, "day", "floor.crew")) {
      apply(shiftCrewToMold(state, 1));
    } else if (id === "crew-pack" && isPlayerInputAllowed(state, "day", "floor.crew")) {
      apply(shiftCrewToMold(state, -1));
    } else if (id === "more-rework" && isPlayerInputAllowed(state, "day", "floor.scrapBias")) {
      apply(setScrapBias(state, state.weekPlan.scrapBias - 0.03));
    } else if (id === "more-scrap" && isPlayerInputAllowed(state, "day", "floor.scrapBias")) {
      apply(setScrapBias(state, state.weekPlan.scrapBias + 0.03));
    }
  } catch (err) {
    if (err instanceof WeekPlanLockedError || err instanceof FloorTweakLockedError) {
      return;
    }
    throw err;
  }
  });

  function onCanvasTap(clientX: number, clientY: number): void {
    const rect = shell.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const { target, anchorX, anchorY } = floorAnchorForTap(
      floorLayout,
      rect.width,
      rect.height,
      x,
      y,
    );
    const canvasRect = shell.canvas.getBoundingClientRect();
    const stageRect = shell.stage.getBoundingClientRect();
    const offsetX = canvasRect.left - stageRect.left;
    const offsetY = canvasRect.top - stageRect.top;
    actionsForTarget(target, anchorX + offsetX, anchorY + offsetY);
  }

  shell.canvas.addEventListener("click", (ev) => {
    onCanvasTap(ev.clientX, ev.clientY);
  });

  function layoutEventPanels(weekPlan: boolean): void {
    if (!weekPlan) {
      return;
    }
    type Entry = {
      root: HTMLElement;
      visible: boolean;
      needsChoice: boolean;
      order: number;
    };
    const entries: Entry[] = [
      {
        root: eventPanel.root,
        visible: !eventPanel.root.hidden,
        needsChoice: state.packaging.arrived && state.packaging.response === null,
        order: 0,
      },
      {
        root: secondKitPanel.root,
        visible: !secondKitPanel.root.hidden,
        needsChoice: state.secondKit.arrived && state.secondKit.response === null,
        order: 1,
      },
      {
        root: qualityReturnsPanel.root,
        visible: !qualityReturnsPanel.root.hidden,
        needsChoice: state.qualityReturns.arrived && state.qualityReturns.response === null,
        order: 2,
      },
    ];
    const sorted = entries
      .filter((entry) => entry.visible)
      .sort((a, b) => {
        if (a.needsChoice !== b.needsChoice) {
          return a.needsChoice ? -1 : 1;
        }
        return a.order - b.order;
      });
    for (const entry of sorted) {
      eventsStack.append(entry.root);
    }
  }

  function paint(): void {
    const sceneModel = buildSceneModel(state, phase);
    applyZoomSceneAttributes(shell.stage, sceneModel.scene, sceneModel.transition);
    const view = projectFloor(state);
    const weekView = projectWeekBoard(state, sceneModel.scene);
    header.update(view, phase);
    schedule.update(view, phase);
    starvation.sync(view);
    if (phase === "week-plan") {
      schedule.setPlanState(state);
    }
    const weekPlan = phase === "week-plan";
    const eventClaimingPlan =
      weekPlan &&
      ((state.packaging.arrived && !state.secondKit.arrived) ||
        state.secondKit.arrived ||
        state.qualityReturns.arrived);
    eventPanel.sync(state, weekPlan && !state.secondKit.arrived);
    secondKitPanel.sync(state, weekPlan);
    qualityReturnsPanel.sync(state, weekPlan);
    layoutEventPanels(weekPlan);

    const visibleEventPanels = [
      eventPanel.root,
      secondKitPanel.root,
      qualityReturnsPanel.root,
    ].filter((el) => !el.hidden).length;
    shell.stage.classList.toggle("events-busy", weekPlan && visibleEventPanels > 1);

    const weekBoardVisible =
      sceneModel.scene === "week" && weekPlan && !eventClaimingPlan;
    weekBoard.update(weekView, weekBoardVisible);

    shell.canvas.hidden = eventClaimingPlan;
    shell.canvas.classList.toggle("floor-hidden", eventClaimingPlan);
    shell.canvas.classList.toggle(
      "floor-backdrop",
      sceneModel.scene === "week" && !eventClaimingPlan,
    );

    const dpr = window.devicePixelRatio || 1;
    const rect = shell.canvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    const pw = Math.max(1, Math.floor(w * dpr));
    const ph = Math.max(1, Math.floor(h * dpr));
    if (shell.canvas.width !== pw || shell.canvas.height !== ph) {
      shell.canvas.width = pw;
      shell.canvas.height = ph;
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, shell.canvas.width, shell.canvas.height);
    ctx.restore();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawFloor(ctx, floorLayout, w, h, performance.now(), floorRenderModel(view));

    const showFloorChrome = phase === "playback";
    playback.root.hidden = !showFloorChrome;
    shell.footer.hidden = !showFloorChrome;
    review.root.hidden = phase !== "week-review";
    monthComplete.root.hidden = phase !== "month-complete";
  }

  function stepDay(): void {
    const resultsBefore = state.weekResults.length;
    state = advanceDay(state);
    if (state.weekResults.length > resultsBefore) {
      lastReview = state.weekResults[state.weekResults.length - 1] ?? null;
      popover.close();
      phase = "week-review";
      playing = false;
      playback.setPlaying(false);
      if (lastReview) {
        review.show(lastReview, state);
      }
    }
    if (state.finished && phase !== "week-review") {
      phase = "month-complete";
      monthComplete.show(state);
      playing = false;
      playback.setPlaying(false);
    }
    paint();
  }

  function loop(now: number): void {
    if (phase === "playback" && playing) {
      if (lastTick === 0) {
        lastTick = now;
      }
      accumulator += now - lastTick;
      lastTick = now;
      while (accumulator >= msPerDay && phase === "playback" && playing) {
        accumulator -= msPerDay;
        stepDay();
      }
    }
    requestAnimationFrame(loop);
  }

  function resize(): void {
    paint();
  }

  applyZoomSceneAttributes(shell.stage, zoomSceneForPhase(phase), "stable");
  resize();
  window.addEventListener("resize", resize);
  schedule.setPlanState(state);
  void document.fonts.ready.then(() => {
    paint();
  });
  requestAnimationFrame(loop);
}