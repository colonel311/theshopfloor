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
  clockReasonForPlayback,
  formatClock12,
  hourCellTone,
  mountDayClock,
} from "../src/ui/dayClock";
import type { HourTick } from "../src/sim/dayTimeline";

describe("day clock UI", () => {
  it("formats clock times for the regular shift", () => {
    expect(formatClock12("Tue", 0)).toBe("Tue 8:00 AM");
    expect(formatClock12("Tue", 2)).toBe("Tue 10:00 AM");
    expect(formatClock12("Tue", 7)).toBe("Tue 3:00 PM");
  });

  it("maps tick status to strip tones", () => {
    expect(hourCellTone("running")).toBe("running");
    expect(hourCellTone("changeover")).toBe("amber");
    expect(hourCellTone("resin-out")).toBe("red");
    expect(hourCellTone("idle-target-met")).toBe("met");
  });

  it("holds the last non-running reason until the next running hour", () => {
    const hours = [
      {
        hour: 0,
        overtime: false,
        status: "changeover",
        reason: "Kit changeover",
        moldStarts: 0,
        moldedGood: 0,
        scrap: 0,
        packed: 0,
        resinGramsLeft: 0,
      },
      {
        hour: 1,
        overtime: false,
        status: "running",
        reason: "",
        moldStarts: 1,
        moldedGood: 1,
        scrap: 0,
        packed: 0,
        resinGramsLeft: 0,
      },
    ] as HourTick[];
    expect(clockReasonForPlayback(hours, 0).text).toBe("Kit changeover");
    expect(clockReasonForPlayback(hours, 1).text).toBe("");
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