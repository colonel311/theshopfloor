import { floorLayout } from "../data/floor";
import { drawFloor } from "../render/floor";
import { floorAnchorForTap, type FloorTarget } from "../render/hit";
import type { FloorLayoutMode } from "../render/places";
import { blendFloorModels } from "../render/blend";
import {
  floorRenderModel,
  type FloorRenderModel,
  type FloorRenderTick,
} from "../render/model";
import { playbackTickCount } from "../sim/dayTimeline";
import {
  buildSceneModel,
  computeDayEnd,
  continueToNextMonth,
  createSim,
  floorTweaksAllowed,
  isPlayerInputAllowed,
  projectFloor,
  projectZoomProgress,
  projectWeekBoard,
  weekPlanInputsAllowed,
  zoomSceneForPhase,
} from "../sim";
import type { DayTimeline, HourTick, HourTickStatus } from "../sim/dayTimeline";
import type { DayPlaybackSlice } from "../sim/views";
import {
  applyWeekPlan,
  commitPendingOvertimeAtRunWeek,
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
import { mountScheduleStrip } from "./schedule";
import { canRunWeek, runWeekGateReason } from "./weekPlanEventModel";
import { mountWeekPlanEvents } from "./weekPlanEvents";
import { mountDayClock } from "./dayClock";
import { mountGameHeader, type HeaderPlaybackContext } from "./header";
import { mountShell } from "./shell";
import { mountStarvationStrip } from "./starvationStrip";
import { mountWeekBoardPlaceholder } from "./weekBoardPlaceholder";
import { mountWeekPlanSheet } from "./weekPlanSheet";
import {
  clearLocalSave,
  loadLocalSave,
  readShareSeedFromLocation,
  writeLocalSave,
  writeShareSeedToLocation,
} from "./gameStorage";
import { mountStartPanel } from "./startPanel";
import { MOTION_MS, prefersReducedMotion } from "./motion";
import { PLAYBACK_MS_PER_HOUR, type PlaybackMsPerHour } from "./playbackSpeed";
import { applyZoomSceneAttributes, runZoomTransition } from "./zoomTransition";
import { isDebugEnabled } from "./isDebugEnabled";
import { mountZoomProgressDebug } from "./zoomProgressDebug";

type Phase = "week-plan" | "playback" | "week-review" | "month-complete";

const DEFAULT_START_SEED = 7;

function legacyPlaybackMsFromSave(msPerDay: number): PlaybackMsPerHour | number {
  if (msPerDay === 650) {
    return PLAYBACK_MS_PER_HOUR.normal;
  }
  if (msPerDay === 1200) {
    return PLAYBACK_MS_PER_HOUR.slow;
  }
  if (msPerDay === 350) {
    return PLAYBACK_MS_PER_HOUR.fast;
  }
  return msPerDay;
}

export function mountGame(root: HTMLElement): void {
  let seed = DEFAULT_START_SEED;
  let state = createSim(seed, "schedule-true");
  let phase: Phase = "week-plan";
  let msPerHour: PlaybackMsPerHour | number = PLAYBACK_MS_PER_HOUR.normal;
  let bootstrapped = false;
  let playing = false;
  let lastTick = 0;
  let accumulator = 0;
  let lastReview: WeekResult | null = null;
  let dayTimeline: DayTimeline | null = null;
  let stateBeforeDay: SimState | null = null;
  let stateAfterDay: SimState | null = null;
  let tickIndex = -1;
  let tickProgress = 0;
  let overtimeDimOn = false;

  const shell = mountShell(root);
  const header = mountGameHeader();
  const dayClock = mountDayClock();
  const schedule = mountScheduleStrip();
  const weekPlanEvents = mountWeekPlanEvents(schedule.eventSummaryHost);
  const review = mountWeekReviewPanel();
  const monthComplete = mountMonthCompletePanel();
  const playback = mountPlaybackBar();
  const starvation = mountStarvationStrip();
  const weekBoard = mountWeekBoardPlaceholder();
  const weekPlanSheet = mountWeekPlanSheet();
  const zoomProgressDebug = isDebugEnabled() ? mountZoomProgressDebug() : undefined;
  const startPanel = mountStartPanel();
  const popover = mountPopover(shell.stage, shell.canvas);

  const frame = shell.crtGlass.querySelector(".frame");
  if (!frame) {
    throw new Error("Shell frame missing");
  }
  frame.append(weekPlanEvents.modalLayer);

  const saveFailedNotice = document.createElement("p");
  saveFailedNotice.hidden = true;
  saveFailedNotice.textContent = "Couldn't save — progress won't survive a reload";

  shell.stage.insertBefore(saveFailedNotice, shell.canvas);
  shell.stage.insertBefore(header.root, shell.canvas);
  if (zoomProgressDebug) {
    shell.stage.insertBefore(zoomProgressDebug.root, shell.canvas);
  }
  shell.stage.insertBefore(dayClock.root, shell.canvas);
  shell.stage.insertBefore(weekBoard.root, shell.canvas);
  schedule.planSheetHost.append(weekPlanSheet.root);
  shell.stage.insertBefore(schedule.root, shell.canvas);
  shell.stage.insertBefore(starvation.root, shell.canvas);
  shell.stage.append(review.root, monthComplete.root, startPanel.root);
  shell.footer.append(playback.root);

  const context = shell.canvas.getContext("2d");
  if (!context) {
    throw new Error("Canvas 2D unavailable");
  }
  const ctx: CanvasRenderingContext2D = context;

  schedule.attachPaceUnderClock(dayClock.root);

  function playbackZoomScene(): ReturnType<typeof zoomSceneForPhase> {
    const progress = (phase === "playback" && stateBeforeDay
      ? stateBeforeDay
      : state
    ).zoomProgress;
    return zoomSceneForPhase(phase, progress);
  }

  function floorLayoutMode(): FloorLayoutMode {
    if (phase === "playback" && playbackZoomScene() === "day") {
      return "playback-fill";
    }
    return "default";
  }

  function activePlaybackTick(): HourTick | undefined {
    if (phase !== "playback" || !dayTimeline) {
      return undefined;
    }
    const idx = tickIndex < 0 ? 0 : tickIndex;
    return dayTimeline.hours[idx];
  }

  function buildPlaybackSlice(): DayPlaybackSlice | undefined {
    if (phase !== "playback" || !dayTimeline || !stateBeforeDay) {
      return undefined;
    }
    const tick = activePlaybackTick();
    return {
      timeline: dayTimeline,
      throughTickIndex: tickIndex,
      tickProgress: tickIndex < 0 ? 0 : tickProgress,
      startResinGrams: stateBeforeDay.inventory.resinGrams,
      hourStatus: tick?.status,
    };
  }

  let displayModel: FloorRenderModel | null = null;
  let targetModel: FloorRenderModel | null = null;
  let modelBlendStart = 0;

  function floorRenderModelsEqual(a: FloorRenderModel, b: FloorRenderModel): boolean {
    return (
      a.beltSpeed === b.beltSpeed &&
      a.moldQueue === b.moldQueue &&
      a.packQueue === b.packQueue &&
      a.shipStack === b.shipStack &&
      a.scrapCount === b.scrapCount &&
      a.reworkCount === b.reworkCount &&
      a.returnsCount === b.returnsCount &&
      a.resinHopperFill === b.resinHopperFill &&
      a.warehouseFill === b.warehouseFill &&
      a.wear === b.wear &&
      a.crewAtMold === b.crewAtMold &&
      a.crewAtPack === b.crewAtPack &&
      a.downtimeFlash === b.downtimeFlash &&
      a.moldBeltFactor === b.moldBeltFactor &&
      a.resinForcedEmpty === b.resinForcedEmpty &&
      a.packPileKits === b.packPileKits &&
      a.bottleneck === b.bottleneck &&
      a.hourStatus === b.hourStatus
    );
  }

  function easeOutCubic(t: number): number {
    return 1 - (1 - t) ** 3;
  }

  function playbackCrewOverride(): { atMold: number; atPack: number } | undefined {
    if (phase !== "playback" || !dayTimeline) {
      return undefined;
    }
    return { atMold: dayTimeline.crewAtMold, atPack: dayTimeline.crewAtPack };
  }

  function setFloorTarget(
    view: ReturnType<typeof projectFloor>,
    now: number,
    tick?: { status: HourTickStatus; packPileKits: number; bottleneck: FloorRenderTick["bottleneck"] },
  ): void {
    const next = floorRenderModel(view, {
      crew: playbackCrewOverride(),
      tick: tick
        ? {
            hourStatus: tick.status,
            packPileKits: tick.packPileKits,
            bottleneck: tick.bottleneck,
          }
        : undefined,
    });
    if (!displayModel) {
      displayModel = next;
      targetModel = next;
      return;
    }
    if (targetModel && floorRenderModelsEqual(targetModel, next)) {
      return;
    }
    displayModel = blendedModel(now);
    targetModel = next;
    modelBlendStart = now;
  }

  function blendedModel(now: number): FloorRenderModel {
    if (!displayModel || !targetModel) {
      return floorRenderModel(projectFloor(state));
    }
    const blendMs = phase === "playback" ? msPerHour : MOTION_MS.bar;
    const rawT = Math.min(1, (now - modelBlendStart) / blendMs);
    const t = phase === "playback" ? rawT : easeOutCubic(rawT);
    if (t >= 1) {
      displayModel = targetModel;
      return targetModel;
    }
    return blendFloorModels(displayModel, targetModel, t);
  }

  function redrawCanvas(now: number): void {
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
    const dim = overtimeDimOn ? 0.25 : 0;
    drawFloor(ctx, floorLayout, w, h, now, blendedModel(now), dim, floorLayoutMode());
  }

  function simForSave(): SimState {
    return phase === "playback" && stateBeforeDay ? stateBeforeDay : state;
  }

  function headerPlaybackContext(
    displayState: SimState,
    currentPhase: Phase,
    view: ReturnType<typeof projectFloor>,
  ): HeaderPlaybackContext {
    return {
      weekMadeTarget: currentPhase === "playback" ? view.weekMade : undefined,
      playbackTickMs: currentPhase === "playback" ? msPerHour : undefined,
      closedWeekNumber:
        currentPhase === "week-review"
          ? (projectZoomProgress(displayState).lastClosedWeek?.weekNumber ?? null)
          : undefined,
    };
  }

  function persistSave(): void {
    if (!bootstrapped) {
      return;
    }
    const saved = writeLocalSave(seed, phase, msPerHour, simForSave());
    saveFailedNotice.hidden = saved;
  }

  function apply(next: SimState): void {
    state = next;
    if (phase === "week-plan" || phase === "playback") {
      weekPlanSheet.sync(state, phase);
    }
    paint();
    persistSave();
  }

  function beginNewGame(nextSeed: number): void {
    clearLocalSave();
    seed = nextSeed >>> 0;
    writeShareSeedToLocation(seed);
    state = createSim(seed, "schedule-true");
    phase = "week-plan";
    msPerHour = PLAYBACK_MS_PER_HOUR.normal;
    playing = false;
    lastReview = null;
    dayTimeline = null;
    stateBeforeDay = null;
    stateAfterDay = null;
    tickIndex = -1;
    tickProgress = 0;
    accumulator = 0;
    overtimeDimOn = false;
    bootstrapped = true;
    review.hide();
    monthComplete.hide();
    startPanel.hide();
    popover.close();
    playback.setPlaying(false);
    playback.setMsPerDay(msPerHour);
    weekPlanSheet.sync(state, phase);
    applyZoomSceneAttributes(shell.stage, zoomSceneForPhase(phase, state.zoomProgress), "stable");
    paint();
    persistSave();
  }

  function resumeSavedGame(): void {
    const loaded = loadLocalSave();
    if (!loaded) {
      return;
    }
    seed = loaded.seed;
    writeShareSeedToLocation(seed);
    state = loaded.state;
    phase = loaded.phase;
    msPerHour = legacyPlaybackMsFromSave(loaded.msPerDay);
    playing = false;
    lastReview = state.weekResults[state.weekResults.length - 1] ?? null;
    dayTimeline = null;
    stateBeforeDay = null;
    stateAfterDay = null;
    tickIndex = -1;
    tickProgress = 0;
    accumulator = 0;
    overtimeDimOn = false;
    bootstrapped = true;
    startPanel.hide();
    review.hide();
    monthComplete.hide();
    popover.close();
    playback.setPlaying(false);
    playback.setMsPerDay(msPerHour);
    if (phase === "week-review" && lastReview) {
      review.show(lastReview, state);
    } else if (phase === "month-complete") {
      monthComplete.show(state);
    } else if (phase === "playback") {
      beginPlaybackDay();
      phase = "playback";
    }
    applyZoomSceneAttributes(shell.stage, zoomSceneForPhase(phase, state.zoomProgress), "stable");
    paint();
    persistSave();
  }

  weekPlanSheet.onChange(apply);
  weekPlanEvents.onChange(apply);
  zoomProgressDebug?.onChange((mutate) => {
    if (phase === "playback" && stateBeforeDay) {
      applyFloorTweak(mutate);
      return;
    }
    apply(mutate(state));
  });

  function finishDayPlayback(): void {
    const after = stateAfterDay;
    const before = stateBeforeDay;
    if (!after || !before) {
      return;
    }
    const resultsBefore = before.weekResults.length;
    state = after;
    dayTimeline = null;
    stateBeforeDay = null;
    stateAfterDay = null;
    tickIndex = -1;
    tickProgress = 0;
    accumulator = 0;
    overtimeDimOn = false;

    if (state.weekResults.length > resultsBefore) {
      lastReview = state.weekResults[state.weekResults.length - 1] ?? null;
      popover.close();
      phase = "week-review";
      playing = false;
      playback.setPlaying(false);
      if (lastReview) {
        review.show(lastReview, state);
      }
      persistSave();
      paint();
      return;
    }
    if (state.monthClose) {
      phase = "month-complete";
      monthComplete.show(state);
      playing = false;
      playback.setPlaying(false);
      persistSave();
      paint();
      return;
    }
    if (phase === "playback") {
      beginPlaybackDay();
    }
    persistSave();
    paint();
  }

  function beginPlaybackDay(): void {
    stateBeforeDay = state;
    const { after, timeline } = computeDayEnd(state);
    stateAfterDay = after;
    dayTimeline = timeline;
    tickIndex = -1;
    tickProgress = 0;
    accumulator = 0;
    overtimeDimOn = false;
    displayModel = null;
    targetModel = null;
  }

  /** Applies floor tweak to the day-start state and recomputes the day through the engine. */
  function applyFloorTweak(mutate: (base: SimState) => SimState): void {
    const base = phase === "playback" && stateBeforeDay ? stateBeforeDay : state;
    const next = mutate(base);
    if (phase === "playback" && stateBeforeDay) {
      const priorTick = tickIndex;
      stateBeforeDay = next;
      state = next;
      const { after, timeline } = computeDayEnd(next);
      stateAfterDay = after;
      dayTimeline = timeline;
      if (timeline && priorTick >= 0) {
        tickIndex = Math.min(priorTick, playbackTickCount(timeline) - 1);
        tickProgress = prefersReducedMotion()
          ? 1
          : Math.min(1, accumulator / msPerHour);
      }
      weekPlanSheet.sync(
        state,
        phase,
        dayTimeline
          ? { atMold: dayTimeline.crewAtMold, atPack: dayTimeline.crewAtPack }
          : undefined,
        zoomSceneForPhase(phase, state.zoomProgress),
      );
      paint();
      persistSave();
      return;
    }
    apply(next);
  }

  function startPlayback(): void {
    phase = "playback";
    playing = true;
    lastTick = performance.now();
    accumulator = 0;
    beginPlaybackDay();
    playback.setPlaying(true);
    persistSave();
    paint();
  }

  schedule.onRunWeek(() => {
    if (phase !== "week-plan") {
      return;
    }
    if (!canRunWeek(state)) {
      return;
    }
    if (!state.playerOverridesMakeTarget) {
      const fresh = defaultWeekPlan(state);
      state = { ...state, weekPlan: { ...state.weekPlan, makeTarget: fresh.makeTarget } };
    }
    try {
      state = commitPendingOvertimeAtRunWeek(state);
    } catch (err) {
      if (err instanceof WeekPlanLockedError) {
        return;
      }
      throw err;
    }
    review.hide();
    monthComplete.hide();
    popover.close();
    runZoomTransition(
      shell.stage,
      zoomSceneForPhase("playback", state.zoomProgress),
      startPlayback,
    );
  });

  review.onAction((mutate) => {
    state = mutate(state);
    persistSave();
    if (phase === "week-review" && lastReview) {
      review.show(lastReview, state);
    }
    paint();
  });

  review.onContinue(() => {
    review.hide();
    const weeksDone = state.weekResults.length;
    if (state.monthClose || weeksDone >= state.industry.calendar.weeksPerMonth) {
      phase = "month-complete";
      monthComplete.show(state);
      persistSave();
      paint();
      return;
    }
    state = { ...state, playerOverridesMakeTarget: false };
    runZoomTransition(shell.stage, "week", () => {
      phase = "week-plan";
      persistSave();
      paint();
    });
  });

  monthComplete.onContinue(() => {
    monthComplete.hide();
    state = continueToNextMonth(state);
    phase = "week-plan";
    playing = false;
    playback.setPlaying(false);
    review.hide();
    popover.close();
    persistSave();
    paint();
  });

  monthComplete.onNewGame(() => {
    startPanel.show({ seed, canContinue: false });
  });

  startPanel.onStart((nextSeed) => {
    beginNewGame(nextSeed);
  });

  startPanel.onContinue(() => {
    resumeSavedGame();
  });

  playback.onPause(() => {
    playing = false;
  });
  playback.onPlay(() => {
    playing = true;
    lastTick = performance.now();
  });
  playback.onSpeed((ms) => {
    msPerHour = ms;
    playback.setMsPerDay(ms);
    persistSave();
  });

  function actionsForTarget(target: FloorTarget | null, anchorX: number, anchorY: number): void {
    if (!target) {
      popover.close();
      return;
    }
    const scene = zoomSceneForPhase(phase, state.zoomProgress);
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
    const scene = zoomSceneForPhase(phase, state.zoomProgress);
    try {
      if (phase === "week-plan") {
        if (id === "refill+50" && isPlayerInputAllowed(state, scene, "weekPlan.materialRefill")) {
          apply(
            applyWeekPlan(state, {
              materialRefillGrams: state.weekPlan.materialRefillGrams + 50_000,
            }),
          );
        } else if (
          id === "refill-50" &&
          isPlayerInputAllowed(state, scene, "weekPlan.materialRefill")
        ) {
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
        } else if (
          id === "make-down" &&
          isPlayerInputAllowed(state, scene, "weekPlan.makeTarget")
        ) {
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
        applyFloorTweak((s) => setMachinePace(s, s.weekPlan.pace + 0.1));
      } else if (id === "pace-down" && isPlayerInputAllowed(state, "day", "floor.pace")) {
        applyFloorTweak((s) => setMachinePace(s, s.weekPlan.pace - 0.1));
      } else if (id === "maint" && isPlayerInputAllowed(state, "day", "floor.maintenance")) {
        applyFloorTweak((s) => setMaintenanceDefer(s, !s.playerMaintenanceDefer));
      } else if (id === "crew-mold" && isPlayerInputAllowed(state, "day", "floor.crew")) {
        applyFloorTweak((s) => shiftCrewToMold(s, 1));
      } else if (id === "crew-pack" && isPlayerInputAllowed(state, "day", "floor.crew")) {
        applyFloorTweak((s) => shiftCrewToMold(s, -1));
      } else if (id === "more-rework" && isPlayerInputAllowed(state, "day", "floor.scrapBias")) {
        applyFloorTweak((s) => setScrapBias(s, s.weekPlan.scrapBias - 0.03));
      } else if (id === "more-scrap" && isPlayerInputAllowed(state, "day", "floor.scrapBias")) {
        applyFloorTweak((s) => setScrapBias(s, s.weekPlan.scrapBias + 0.03));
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
      floorLayoutMode(),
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

  function paintPlaybackFrame(now: number): void {
    if (phase !== "playback" || !dayTimeline || !stateBeforeDay) {
      return;
    }
    const displayState = stateBeforeDay;
    const sceneModel = buildSceneModel(displayState, phase);
    applyZoomSceneAttributes(shell.stage, sceneModel.scene, sceneModel.transition);
    const tick = activePlaybackTick();
    overtimeDimOn = Boolean(tick?.overtime);
    const playbackSlice = buildPlaybackSlice();
    const view = projectFloor(displayState, playbackSlice);
    const weekView = projectWeekBoard(displayState, sceneModel.scene);
    header.update(view, phase, headerPlaybackContext(displayState, phase, view));
    dayClock.updateTickProgress(tickProgress);
    schedule.updatePlaybackMotion(view);
    const playbackCrew = {
      atMold: dayTimeline.crewAtMold,
      atPack: dayTimeline.crewAtPack,
    };
    weekPlanSheet.sync(displayState, phase, playbackCrew, sceneModel.scene);
    shell.stage.classList.toggle("stage-playback", true);
    const modalOpen = !weekPlanEvents.modalLayer.hidden;
    const weekBoardVisible = sceneModel.scene === "week" && !modalOpen;
    weekBoard.update(weekView, weekBoardVisible);
    zoomProgressDebug?.sync(displayState, sceneModel.scene, phase);
    shell.canvas.hidden = false;
    shell.canvas.classList.remove("floor-hidden");
    shell.canvas.classList.toggle("floor-backdrop", sceneModel.scene === "week");
    setFloorTarget(view, now, tick);
    redrawCanvas(now);
  }

  function paint(): void {
    const displayState =
      phase === "playback" && stateBeforeDay ? stateBeforeDay : state;
    const sceneModel = buildSceneModel(displayState, phase);
    applyZoomSceneAttributes(shell.stage, sceneModel.scene, sceneModel.transition);
    const playbackSlice = buildPlaybackSlice();
    const tick = activePlaybackTick();
    const view = projectFloor(displayState, playbackSlice);
    const weekView = projectWeekBoard(displayState, sceneModel.scene);
    header.update(view, phase, headerPlaybackContext(displayState, phase, view));
    const clockPlayback =
      playbackSlice && tickIndex >= 0
        ? {
            timeline: dayTimeline!,
            tickIndex,
            tickProgress,
            dayLabel: view.dayLabel,
          }
        : phase === "week-plan" || phase === "playback"
          ? { placeholder: true as const, dayLabel: view.dayLabel || "Mon" }
          : null;
    dayClock.sync(clockPlayback);

    overtimeDimOn = Boolean(tick?.overtime);
    schedule.update(view, phase, sceneModel.scene);
    starvation.sync(view);
    const playbackCrew =
      phase === "playback" && dayTimeline
        ? { atMold: dayTimeline.crewAtMold, atPack: dayTimeline.crewAtPack }
        : undefined;
    if (phase === "week-plan" || phase === "playback") {
      weekPlanSheet.sync(displayState, phase, playbackCrew, sceneModel.scene);
    }
    shell.stage.classList.toggle("stage-playback", phase === "playback");
    const weekPlan = phase === "week-plan";
    weekPlanEvents.sync(displayState, phase);
    const runBlocked = !canRunWeek(state);
    schedule.setRunWeekGate(runBlocked, runWeekGateReason(state));

    const modalOpen = !weekPlanEvents.modalLayer.hidden;
    const weekBoardVisible =
      sceneModel.scene === "week" && (weekPlan || phase === "playback") && !modalOpen;
    weekBoard.update(weekView, weekBoardVisible);
    zoomProgressDebug?.sync(displayState, sceneModel.scene, phase);

    shell.canvas.hidden = false;
    shell.canvas.classList.remove("floor-hidden");
    shell.canvas.classList.toggle(
      "floor-backdrop",
      sceneModel.scene === "week" && (weekPlan || phase === "playback"),
    );

    const now = performance.now();
    setFloorTarget(view, now, phase === "playback" ? tick : undefined);
    redrawCanvas(now);

    const showFloorChrome = phase === "playback";
    playback.root.classList.toggle("playback-dormant", !showFloorChrome);
    shell.footer.classList.toggle("footer-dormant", !showFloorChrome);
    shell.stage.classList.toggle("stage-week-review", phase === "week-review");
    shell.stage.classList.toggle("stage-month-end", phase === "month-complete");
    review.root.hidden = phase !== "week-review";
    monthComplete.root.hidden = phase !== "month-complete";
  }

  function advancePlaybackHour(): void {
    if (!dayTimeline || !stateAfterDay) {
      return;
    }
    const max = playbackTickCount(dayTimeline) - 1;
    if (tickIndex < max) {
      tickIndex += 1;
      tickProgress = 0;
      const now = performance.now();
      paintPlaybackFrame(now);
      const view = projectFloor(stateBeforeDay!, buildPlaybackSlice());
      const clockPlayback =
        tickIndex >= 0
          ? {
              timeline: dayTimeline,
              tickIndex,
              tickProgress,
              dayLabel: view.dayLabel,
            }
          : { placeholder: true as const, dayLabel: view.dayLabel || "Mon" };
      dayClock.sync(clockPlayback);
      const scene = zoomSceneForPhase(phase, stateBeforeDay!.zoomProgress);
      schedule.update(view, phase, scene);
      return;
    }
    tickProgress = 1;
    finishDayPlayback();
  }

  function modelBlendActive(now: number): boolean {
    if (!displayModel || !targetModel) {
      return false;
    }
    const blendMs = phase === "playback" ? msPerHour : MOTION_MS.bar;
    if (now - modelBlendStart >= blendMs) {
      return false;
    }
    return !floorRenderModelsEqual(displayModel, targetModel);
  }

  function needsContinuousCanvas(now: number): boolean {
    if (phase === "playback") {
      return true;
    }
    if (shell.stage.dataset.zoomTransition === "active") {
      return true;
    }
    return modelBlendActive(now);
  }

  function loop(now: number): void {
    if (phase === "playback" && playing && dayTimeline) {
      if (lastTick === 0) {
        lastTick = now;
      }
      accumulator += now - lastTick;
      lastTick = now;
      tickProgress = prefersReducedMotion()
        ? 1
        : Math.min(1, accumulator / msPerHour);
      paintPlaybackFrame(now);
      let hourSteps = 0;
      while (
        accumulator >= msPerHour &&
        phase === "playback" &&
        playing &&
        hourSteps < 32
      ) {
        hourSteps += 1;
        accumulator -= msPerHour;
        advancePlaybackHour();
        tickProgress = prefersReducedMotion()
          ? 1
          : Math.min(1, accumulator / msPerHour);
      }
    } else if (needsContinuousCanvas(now)) {
      redrawCanvas(now);
    }
    requestAnimationFrame(loop);
  }

  function resize(): void {
    paint();
  }

  function bootstrap(): void {
    const shareSeed = readShareSeedFromLocation();
    const saved = loadLocalSave();
    if (saved) {
      const seedConflict = shareSeed !== null && shareSeed !== saved.seed;
      if (seedConflict) {
        startPanel.show({ seed: shareSeed, canContinue: true });
        return;
      }
      resumeSavedGame();
      return;
    }
    if (shareSeed !== null) {
      beginNewGame(shareSeed);
      return;
    }
    startPanel.show({ seed: DEFAULT_START_SEED, canContinue: false });
  }

  applyZoomSceneAttributes(shell.stage, zoomSceneForPhase(phase, state.zoomProgress), "stable");
  resize();
  window.addEventListener("resize", resize);
  void document.fonts.ready.then(() => {
    bootstrap();
  });
  requestAnimationFrame(loop);
}