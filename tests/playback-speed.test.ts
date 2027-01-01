import { describe, expect, it } from "vitest";
import { REGULAR_HOUR_COUNT } from "../src/sim/dayTimeline";
import { PLAYBACK_MS_PER_HOUR } from "../src/ui/playbackSpeed";

describe("playback speed", () => {
  it("Normal runs about eight seconds per regular workday", () => {
    const dayMs = PLAYBACK_MS_PER_HOUR.normal * REGULAR_HOUR_COUNT;
    expect(dayMs).toBe(8000);
  });

  it("Fast runs about three seconds per regular workday", () => {
    const dayMs = PLAYBACK_MS_PER_HOUR.fast * REGULAR_HOUR_COUNT;
    expect(dayMs).toBe(3000);
  });
});