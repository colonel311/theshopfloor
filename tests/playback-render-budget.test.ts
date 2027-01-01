/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSim, projectFloor } from "../src/sim";
import { setPendingCrewAtMold } from "../src/sim/player";
import { mountScheduleStrip } from "../src/ui/schedule";
import { PLAYBACK_MS_PER_HOUR } from "../src/ui/playbackSpeed";
import { mountGame } from "../src/ui/game";
import * as scheduleModule from "../src/ui/schedule";
import type { ScheduleStrip } from "../src/ui/schedule";
import { writeLocalSave } from "../src/ui/gameStorage";
import * as floorModule from "../src/render/floor";

describe("playback UI render budget", () => {
  it("updates pace motion without calling full schedule update per frame", () => {
    const schedule = mountScheduleStrip();
    const state = createSim(4, "schedule-true");
    const base = projectFloor(state);
    schedule.update(base, "playback");
    const fullSpy = vi.spyOn(schedule, "update");
    const motionSpy = vi.spyOn(schedule, "updatePlaybackMotion");

    const slice = { ...base, weekMade: base.weekMade + 3 };
    for (let frame = 0; frame < 60; frame += 1) {
      schedule.updatePlaybackMotion(slice);
    }

    expect(motionSpy).toHaveBeenCalledTimes(60);
    expect(fullSpy).not.toHaveBeenCalled();
  });

  describe("game loop (bounded rAF)", () => {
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
      const fontsReady = {
        then(onFulfilled?: () => void) {
          onFulfilled?.();
          return Promise.resolve();
        },
      };
      Object.defineProperty(document, "fonts", {
        value: { ready: fontsReady },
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

    it("uses motion-only schedule updates between hour ticks", () => {
      const sim = setPendingCrewAtMold(createSim(21, "schedule-true"), 3);
      writeLocalSave(21, "playback", PLAYBACK_MS_PER_HOUR.normal, sim);

      const mountSpy = vi.spyOn(scheduleModule, "mountScheduleStrip");
      const drawSpy = vi.spyOn(floorModule, "drawFloor");

      mountGame(document.getElementById("app")!);
      flushFrames(4);

      const playBtn = document.querySelector<HTMLButtonElement>(".playback-play");
      if (playBtn?.textContent === "Play") {
        playBtn.click();
      }

      const schedule = mountSpy.mock.results[0]?.value as ScheduleStrip;
      const fullSpy = vi.spyOn(schedule, "update");
      const motionSpy = vi.spyOn(schedule, "updatePlaybackMotion");
      fullSpy.mockClear();
      motionSpy.mockClear();
      drawSpy.mockClear();

      const drawsBefore = drawSpy.mock.calls.length;
      for (let i = 0; i < 24; i += 1) {
        flushFrames(1, 20);
      }

      expect(motionSpy.mock.calls.length).toBeGreaterThan(12);
      expect(fullSpy.mock.calls.length).toBe(0);
      expect(drawSpy.mock.calls.length).toBeGreaterThan(drawsBefore + 12);
    });
  });
});