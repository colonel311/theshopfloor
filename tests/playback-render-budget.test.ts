/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it, vi } from "vitest";
import { mountScheduleStrip } from "../src/ui/schedule";
import { createSim, projectFloor } from "../src/sim";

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
});