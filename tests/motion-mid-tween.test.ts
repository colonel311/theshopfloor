/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { MOTION_MS, readLeadingInt, tweenNumber } from "../src/ui/motion";
import { PLAYBACK_MS_PER_HOUR } from "../src/ui/playbackSpeed";
import { mountGameHeader } from "../src/ui/header";
import { mountPlanStepper } from "../src/ui/planStepper";
import type { FloorView } from "../src/sim/views";

function mockReducedMotionOff(): void {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  });
}

describe("motion mid-tween", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("Make + shows a value strictly between old and new about 150ms into the tween", () => {
    mockReducedMotionOff();
    vi.useFakeTimers();
    document.body.innerHTML = "";
    const stepper = mountPlanStepper("down", "up");
    document.body.append(stepper.root);
    stepper.setValue("400 kits");
    stepper.tweenNumber(425, (n) => `${n} kits`, "up");
    vi.advanceTimersByTime(150);
    const mid = readLeadingInt(stepper.value.textContent ?? "");
    expect(mid).not.toBeNull();
    expect(mid!).toBeGreaterThan(400);
    expect(mid!).toBeLessThan(425);
  });

  it("header kits counter is between old and new about 90ms into playback tween", () => {
    mockReducedMotionOff();
    vi.useFakeTimers();
    document.body.innerHTML = "";
    const header = mountGameHeader();
    document.body.append(header.root);
    const base = {
      weekIndex: 0,
      dayIndex: 0,
      dayLabel: "Mon",
      scheduleKits: 400,
      monthSchedule: [400, 450, 500, 450],
      backlogIn: 0,
      backlogOut: 0,
      dueKits: 400,
      shippedKits: 0,
      weekMade: 0,
      finishedKits: 0,
      wipKits: 0,
      resinGrams: 0,
      scrapKits: 0,
      crewHeadcount: 4,
      crewAtMold: 3,
      crewAtPack: 1,
      machineWear: 0,
      deliveryFillRate: 1,
      overtimeAllowed: true,
      maintenanceDeferred: false,
      systemsBlocked: false,
      pace: 1,
      aheadKits: 0,
      paceRatio: 1,
      bankedKits: 0,
      weekResults: [],
      packagingArrived: false,
      packagingResponse: null,
      packPressure: 0,
      secondKitArrived: false,
      secondKitResponse: null,
      moldingKitId: "trooper",
    } as unknown as FloorView;
    header.update(base, "week-plan");
    header.update({ ...base, weekMade: 0 }, "playback", {
      weekMadeTarget: 0,
      playbackTickMs: PLAYBACK_MS_PER_HOUR.normal,
    });
    header.update({ ...base, weekMade: 80, dayLabel: "Tue" }, "playback", {
      weekMadeTarget: 80,
      playbackTickMs: PLAYBACK_MS_PER_HOUR.normal,
    });
    vi.advanceTimersByTime(500);
    const mid = readLeadingInt(header.root.querySelector(".header-kits")?.textContent ?? "");
    expect(mid).not.toBeNull();
    expect(mid!).toBeGreaterThan(0);
    expect(mid!).toBeLessThan(80);
  });

  it("tweenNumber is between endpoints mid-flight", () => {
    mockReducedMotionOff();
    vi.useFakeTimers();
    const samples: number[] = [];
    tweenNumber(10, 90, MOTION_MS.ui, (v) => samples.push(Math.round(v)));
    vi.advanceTimersByTime(90);
    expect(samples.some((v) => v > 10 && v < 90)).toBe(true);
  });
});