/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSim } from "../src/sim";
import {
  commitPendingOvertimeAtRunWeek,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
} from "../src/sim/player";
import { mountGame } from "../src/ui/game";
import { writeLocalSave } from "../src/ui/gameStorage";
import { PLAYBACK_MS_PER_HOUR } from "../src/ui/playbackSpeed";
import * as floorModule from "../src/render/floor";

describe("playback overtime dim", () => {
  let rafCallbacks: FrameRequestCallback[] = [];
  let nowMs = 0;

  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '<div id="app" class="root"></div>';
    rafCallbacks = [];
    nowMs = 0;
    const noop = (): void => {};
    const ctxStub = {
      save: noop,
      restore: noop,
      setTransform: noop,
      clearRect: noop,
      fillRect: noop,
      strokeRect: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      arc: noop,
      arcTo: noop,
      ellipse: noop,
      fill: noop,
      stroke: noop,
      translate: noop,
      rotate: noop,
      fillText: noop,
      measureText: () => ({ width: 40 }),
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      ctxStub as unknown as CanvasRenderingContext2D,
    );
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    vi.spyOn(performance, "now").mockImplementation(() => nowMs);
    Object.defineProperty(document, "fonts", {
      value: {
        ready: {
          then(onFulfilled?: () => void) {
            onFulfilled?.();
            return Promise.resolve();
          },
        },
      },
      configurable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function flushFrames(count: number, msStep = 16): void {
    for (let i = 0; i < count; i += 1) {
      nowMs += msStep;
      const batch = [...rafCallbacks];
      rafCallbacks = [];
      for (const cb of batch) {
        cb(nowMs);
      }
    }
  }

  it("dims the floor canvas on overtime hours between full paints", () => {
    vi.useFakeTimers();
    let state = setPendingCrewAtMold(createSim(21, "schedule-true"), 3);
    state = setPendingOvertimeWeeks(state, 1, 600);
    state = commitPendingOvertimeAtRunWeek(state);
    writeLocalSave(21, "week-plan", PLAYBACK_MS_PER_HOUR.fast, state);

    const drawSpy = vi.spyOn(floorModule, "drawFloor");
    mountGame(document.getElementById("app")!);
    flushFrames(4);

    const runWeek = [...document.querySelectorAll<HTMLButtonElement>("button.btn-primary")].find(
      (b) => b.textContent === "Run week",
    );
    runWeek?.click();
    vi.advanceTimersByTime(300);
    flushFrames(2);
    expect(document.querySelector(".stage-playback")).not.toBeNull();

    drawSpy.mockClear();
    const msPerHour = 350;
    const frameBudget = Math.ceil((12 * msPerHour) / 16);
    flushFrames(frameBudget, 16);

    const dims = drawSpy.mock.calls.map((call) => call[6] as number);
    vi.useRealTimers();
    expect(drawSpy.mock.calls.length).toBeGreaterThan(0);
    expect(dims.some((d) => d > 0)).toBe(true);
  });
});