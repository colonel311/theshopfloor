/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as scheduleModule from "../src/ui/schedule";
import { mountGame } from "../src/ui/game";

describe("playback UI render budget", () => {
  let rafCallbacks: FrameRequestCallback[] = [];
  let nowMs = 0;

  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '<div id="app" class="root"></div>';
    rafCallbacks = [];
    nowMs = 0;
    const ctxStub = {
      save: vi.fn(),
      restore: vi.fn(),
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      arcTo: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      fillText: vi.fn(),
      measureText: vi.fn(() => ({ width: 40 })),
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
      value: { ready: Promise.resolve() },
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

  async function startMondayPlayback(): Promise<scheduleModule.ScheduleStrip> {
    const mountSpy = vi.spyOn(scheduleModule, "mountScheduleStrip");
    mountGame(document.getElementById("app")!);
    await document.fonts.ready;
    flushFrames(4);

    document.querySelector<HTMLButtonElement>(".start-panel .btn-primary")?.click();
    flushFrames(4);

    document
      .querySelector<HTMLButtonElement>('button[aria-label="Move one person to mold"]')
      ?.click();
    flushFrames(2);

    document.querySelector<HTMLButtonElement>(".plan-actions .btn-primary")?.click();
    for (let i = 0; i < 80; i += 1) {
      flushFrames(1, 20);
    }

    await vi.waitFor(
      () => {
        expect(document.querySelector(".schedule-playback")).toBeTruthy();
      },
      { timeout: 3000 },
    );

    const schedule = mountSpy.mock.results[0]?.value as scheduleModule.ScheduleStrip;
    if (!schedule) {
      throw new Error("schedule strip missing");
    }
    return schedule;
  }

  it("uses playback motion updates in the game loop without full schedule update per frame", async () => {
    const schedule = await startMondayPlayback();
    const fullSpy = vi.spyOn(schedule, "update");
    const motionSpy = vi.spyOn(schedule, "updatePlaybackMotion");

    fullSpy.mockClear();
    motionSpy.mockClear();

    for (let i = 0; i < 80; i += 1) {
      flushFrames(1, 20);
    }

    expect(motionSpy.mock.calls.length).toBeGreaterThan(10);
    expect(fullSpy.mock.calls.length).toBeLessThanOrEqual(1);
  });
});