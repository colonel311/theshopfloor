/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from "vitest";
import {
  advanceDay,
  commitPendingCrewAtRunWeek,
  commitPendingOvertimeAtRunWeek,
  createSim,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
} from "../src/sim";
import {
  clockTimeLine,
  hourCellTone,
  mountDayClock,
} from "../src/ui/dayClock";

describe("day clock UI", () => {
  it("formats clock times for the regular shift", () => {
    expect(clockTimeLine("Tue", 0)).toBe("Tue 8:00");
    expect(clockTimeLine("Tue", 2)).toBe("Tue 10:00");
    expect(clockTimeLine("Tue", 7)).toBe("Tue 15:00"); // fourth hour of the afternoon block, labeled 4 PM on the strip
  });

  it("maps tick status to strip tones", () => {
    expect(hourCellTone("running")).toBe("running");
    expect(hourCellTone("changeover")).toBe("amber");
    expect(hourCellTone("resin-out")).toBe("red");
    expect(hourCellTone("idle-target-met")).toBe("met");
  });

  it("shows overtime cells when the timeline has overtime hours", () => {
    document.body.innerHTML = "";
    const clock = mountDayClock();
    document.body.append(clock.root);
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = setPendingOvertimeWeeks(state, 1);
    state = commitPendingCrewAtRunWeek(state);
    state = commitPendingOvertimeAtRunWeek(state);
    const after = advanceDay(state);
    const timeline = after.lastDayTimeline;
    expect(timeline?.hours.some((h) => h.overtime)).toBe(true);
    clock.sync({
      timeline: timeline!,
      tickIndex: Math.min(2, timeline!.hours.length - 1),
      tickProgress: 0.4,
      dayLabel: "Mon",
    });
    expect(clock.root.querySelectorAll(".day-clock-cell.is-overtime-hour").length).toBeGreaterThan(
      0,
    );
    expect(clock.root.querySelector(".day-clock-time")?.textContent).toMatch(/Mon/);
  });
});