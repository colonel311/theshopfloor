import { advanceDay } from "./engine";
import type { DayTimeline } from "./dayTimeline";
import type { SimState } from "./types";

/** Run one day through the real engine from `base` (day-start state). */
export function computeDayEnd(base: SimState): {
  readonly after: SimState;
  readonly timeline: DayTimeline | null;
} {
  const after = advanceDay(base);
  return { after, timeline: after.lastDayTimeline };
}