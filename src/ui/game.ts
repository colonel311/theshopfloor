import { floorLayout } from "../data/floor";
import { drawFloor } from "../render/floor";
import { floorRenderModel } from "../render/model";
import { advanceDay, createSim, projectFloor } from "../sim";
import type { SimState } from "../sim/types";
import { mountFloorControls } from "./controls";
import { mountPlaybackBar } from "./playback";
import { mountWeekReviewPanel } from "./review";
import { mountScheduleStrip } from "./schedule";
import { mountShell } from "./shell";
import { mountWeekPlanPanel } from "./weekPlan";

type Phase = "week-plan" | "playback" | "week-review";

export function mountGame(root: HTMLElement): void {
  let state = createSim(7, "schedule-true");
  let phase: Phase = "week-plan";
  let msPerDay = 650;
  let playing = false;
  let lastTick = 0;
  let accumulator = 0;

  const shell = mountShell(root);
  const schedule = mountScheduleStrip();
  const weekPlan = mountWeekPlanPanel();
  const review = mountWeekReviewPanel();
  const controls = mountFloorControls();
  const playback = mountPlaybackBar();

  shell.stage.insertBefore(schedule.root, shell.canvas);
  shell.stage.append(weekPlan.root, review.root);
  shell.footer.append(controls.root, playback.root);

  const context = shell.canvas.getContext("2d");
  if (!context) {
    throw new Error("Canvas 2D unavailable");
  }
  const ctx: CanvasRenderingContext2D = context;

  const dayTag = document.createElement("div");
  dayTag.className = "day-tag";
  shell.stage.insertBefore(dayTag, shell.canvas);

  function apply(next: SimState): void {
    state = next;
    paint();
  }

  controls.bind(() => state, apply);

  weekPlan.onSubmit((next) => {
    state = next;
    phase = "playback";
    playing = true;
    lastTick = 0;
    accumulator = 0;
    playback.setPlaying(true);
    weekPlan.hide();
    paint();
  });

  review.onContinue(() => {
    if (state.clock.weekIndex >= state.industry.calendar.weeksPerMonth - 1) {
      return;
    }
    review.hide();
    state = { ...state, playerOverridesWeek: false };
    phase = "week-plan";
    weekPlan.show(state);
    paint();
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

  function resize(): void {
    const rect = shell.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    shell.canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    shell.canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paint();
  }

  function paint(): void {
    const view = projectFloor(state);
    schedule.update(view);
    controls.sync(state);
    dayTag.textContent = phase === "playback" ? view.dayLabel : "";
    const rect = shell.canvas.getBoundingClientRect();
    const model = floorRenderModel(view);
    drawFloor(ctx, floorLayout, rect.width, rect.height, performance.now(), model);

    const showFloorChrome = phase === "playback";
    playback.root.hidden = !showFloorChrome;
    controls.root.hidden = !showFloorChrome;
    shell.footer.hidden = !showFloorChrome;
  }

  function stepDay(): void {
    const resultsBefore = state.weekResults.length;
    state = advanceDay(state);
    paint();
    if (state.weekResults.length > resultsBefore) {
      phase = "week-review";
      playing = false;
      playback.setPlaying(false);
      review.show(state);
    }
    if (state.finished) {
      playing = false;
      playback.setPlaying(false);
    }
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

  resize();
  window.addEventListener("resize", resize);
  weekPlan.show(state);
  paint();
  requestAnimationFrame(loop);
}