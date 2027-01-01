import type { DayTimeline, HourTick } from "../sim/dayTimeline";

/** Kiln hook: `#day-timeline-line` — current hour status during playback. */
export function formatDayTimelineLine(timeline: DayTimeline, hour: number): string {
  const tick: HourTick | undefined = timeline.hours.find((h) => h.hour === hour);
  if (!tick) {
    return "";
  }
  const ot = tick.overtime ? " OT" : "";
  if (tick.status === "running") {
    return `Hour ${hour + 1}${ot}: ${tick.moldedGood} molded, ${tick.packed} packed`;
  }
  const label = statusLabel(tick.status);
  return `Hour ${hour + 1}${ot}: ${label}`;
}

function statusLabel(status: HourTick["status"]): string {
  switch (status) {
    case "changeover":
      return "Changeover";
    case "maintenance":
      return "Maintenance";
    case "resin-out":
      return "Resin out";
    case "pack-backlog":
      return "Pack backlog";
    case "crew-unassigned":
      return "Crew unassigned";
    case "idle-target-met":
      return "Target met";
    default:
      return "Running";
  }
}