import type { StationId } from "../data/floor";

export const REGULAR_HOUR_COUNT = 8;
const MINUTES_PER_REGULAR_HOUR = 60;

export type HourTickStatus =
  | "running"
  | "changeover"
  | "maintenance"
  | "resin-out"
  | "pack-backlog"
  | "crew-unassigned"
  | "idle-target-met";

export interface HourTick {
  readonly hour: number;
  readonly overtime: boolean;
  readonly moldStarts: number;
  readonly moldedGood: number;
  readonly scrap: number;
  readonly packed: number;
  readonly packPileKits: number;
  readonly resinGramsLeft: number;
  readonly status: HourTickStatus;
  readonly reason: string;
  readonly bottleneck: StationId | null;
}

export interface DayTimeline {
  readonly dayIndex: number;
  /** Present hands at mold (after call-outs). */
  readonly crewAtMold: number;
  /** Present hands at pack (after call-outs). */
  readonly crewAtPack: number;
  readonly crewPresentMold: number;
  readonly crewPresentPack: number;
  readonly crewAbsentMold: number;
  readonly crewAbsentPack: number;
  readonly hours: readonly HourTick[];
}

export interface ProduceDayTimelineInputs {
  readonly changeover: number;
  readonly downtime: number;
  readonly cycle: number;
  readonly regularMachine: number;
  readonly overtimeMinutesAllowed: number;
  readonly overtimeRun: number;
  readonly starts: number;
  readonly moldedGood: number;
  readonly scrap: number;
  readonly packed: number;
  readonly gramsEach: number;
  readonly startResinGrams: number;
  readonly packPool: number;
  readonly packMinutesNeeded: number;
  readonly wipAfter: number;
  readonly capacity: number;
  readonly maxByResin: number;
  readonly remainingStarts: number;
  readonly initialWipKits: number;
  readonly resinLimited: boolean;
  readonly targetLimited: boolean;
  readonly packLimited: boolean;
}

/** Largest-remainder integer split; sums to `total` when total > 0 and weight sum > 0. */
export function allocateLargestRemainder(total: number, weights: readonly number[]): number[] {
  if (total <= 0 || weights.length === 0) {
    return weights.map(() => 0);
  }
  const weightSum = weights.reduce((a, b) => a + b, 0);
  if (weightSum <= 0) {
    return weights.map(() => 0);
  }
  const exact = weights.map((w) => (total * w) / weightSum);
  const floors = exact.map((e) => Math.floor(e));
  let remainder = total - floors.reduce((a, b) => a + b, 0);
  const order = exact
    .map((e, i) => ({ i, frac: e - Math.floor(e) }))
    .sort((a, b) => b.frac - a.frac);
  const out = [...floors];
  for (let r = 0; r < remainder; r += 1) {
    out[order[r % order.length].i] += 1;
  }
  return out;
}

interface HourScratch {
  hour: number;
  slotMinutes: number;
  phaseMinutes: {
    changeover: number;
    maintenance: number;
    production: number;
    idle: number;
  };
  overtime: boolean;
  status: HourTickStatus;
  reason: string;
  moldStarts: number;
  moldedGood: number;
  scrap: number;
  packed: number;
  resinGramsLeft: number;
}

function slotUsed(h: HourScratch): number {
  return (
    h.phaseMinutes.changeover +
    h.phaseMinutes.maintenance +
    h.phaseMinutes.production +
    h.phaseMinutes.idle
  );
}

function layMinutes(
  hours: HourScratch[],
  amount: number,
  assign: (h: HourScratch, take: number) => void,
): number {
  let left = amount;
  for (const h of hours) {
    if (left <= 0) {
      break;
    }
    const slot = Math.max(0, h.slotMinutes - slotUsed(h));
    if (slot <= 0) {
      continue;
    }
    const take = Math.min(left, slot);
    assign(h, take);
    left -= take;
  }
  return amount - left;
}

export interface DayTimelineBuildContext {
  readonly crewAssigned: boolean;
  readonly crewAtMold: number;
  readonly crewAtPack: number;
  readonly crewAbsentMold: number;
  readonly crewAbsentPack: number;
  readonly packLaborEnforced: boolean;
  readonly packMinutesPerKit: number;
}

function buildTimelineResult(
  dayIndex: number,
  ctx: DayTimelineBuildContext,
  hours: HourScratch[],
  initialWipKits: number,
): DayTimeline {
  return {
    dayIndex,
    crewAtMold: ctx.crewAtMold,
    crewAtPack: ctx.crewAtPack,
    crewPresentMold: ctx.crewAtMold,
    crewPresentPack: ctx.crewAtPack,
    crewAbsentMold: ctx.crewAbsentMold,
    crewAbsentPack: ctx.crewAbsentPack,
    hours: finalizePackPiles(hours, initialWipKits),
  };
}

function bottleneckFromStatus(status: HourTickStatus): StationId | null {
  switch (status) {
    case "pack-backlog":
      return "pack";
    case "changeover":
    case "maintenance":
    case "resin-out":
      return "mold";
    default:
      return null;
  }
}

function mapHourScratch(h: HourScratch, packPileKits: number): HourTick {
  return {
    hour: h.hour,
    overtime: h.overtime,
    moldStarts: h.moldStarts,
    moldedGood: h.moldedGood,
    scrap: h.scrap,
    packed: h.packed,
    packPileKits,
    resinGramsLeft: h.resinGramsLeft,
    status: h.status,
    reason: h.reason,
    bottleneck: bottleneckFromStatus(h.status),
  };
}

function finalizePackPiles(hours: HourScratch[], initialWipKits: number): HourTick[] {
  let pile = initialWipKits;
  return hours.map((h) => {
    pile = Math.max(0, pile + h.moldedGood - h.packed);
    return mapHourScratch(h, pile);
  });
}

function otRowCount(overtimeMinutesAllowed: number): number {
  if (overtimeMinutesAllowed <= 0) {
    return 0;
  }
  return Math.ceil(overtimeMinutesAllowed / MINUTES_PER_REGULAR_HOUR);
}

export function buildDayTimeline(
  ctx: DayTimelineBuildContext,
  dayIndex: number,
  inputs: ProduceDayTimelineInputs,
): DayTimeline {
  const hours: HourScratch[] = Array.from({ length: REGULAR_HOUR_COUNT }, (_, hour) => ({
    hour,
    slotMinutes: MINUTES_PER_REGULAR_HOUR,
    phaseMinutes: { changeover: 0, maintenance: 0, production: 0, idle: 0 },
    overtime: false,
    status: "running",
    reason: "",
    moldStarts: 0,
    moldedGood: 0,
    scrap: 0,
    packed: 0,
    resinGramsLeft: inputs.startResinGrams,
  }));

  const otRows = otRowCount(inputs.overtimeMinutesAllowed);
  for (let i = 0; i < otRows; i += 1) {
    const otLeft = inputs.overtimeMinutesAllowed - i * MINUTES_PER_REGULAR_HOUR;
    hours.push({
      hour: REGULAR_HOUR_COUNT + i,
      slotMinutes: Math.min(MINUTES_PER_REGULAR_HOUR, otLeft),
      phaseMinutes: { changeover: 0, maintenance: 0, production: 0, idle: 0 },
      overtime: true,
      status: "running",
      reason: "",
      moldStarts: 0,
      moldedGood: 0,
      scrap: 0,
      packed: 0,
      resinGramsLeft: inputs.startResinGrams,
    });
  }

  if (!ctx.crewAssigned) {
    for (const h of hours) {
      h.status = "crew-unassigned";
      h.reason = "Assign crew before run week";
      h.resinGramsLeft = inputs.startResinGrams;
    }
    return buildTimelineResult(dayIndex, ctx, hours, inputs.initialWipKits);
  }

  layMinutes(hours, inputs.changeover, (h, take) => {
    h.phaseMinutes.changeover += take;
    h.status = "changeover";
    h.reason = "Kit changeover";
  });
  layMinutes(hours, inputs.downtime, (h, take) => {
    h.phaseMinutes.maintenance += take;
    h.status = "maintenance";
    h.reason = "Mold maintenance";
  });

  const productionMinutes = inputs.starts * inputs.cycle;
  layMinutes(hours, productionMinutes, (h, take) => {
    h.phaseMinutes.production += take;
    if (h.status === "running" || h.status === "idle-target-met") {
      h.status = "running";
    }
  });

  const machineBudget =
    inputs.regularMachine +
    inputs.overtimeMinutesAllowed -
    inputs.changeover -
    inputs.downtime;
  const usedMachine = productionMinutes;
  if (usedMachine < machineBudget) {
    const idleMinutes = machineBudget - usedMachine;
    layMinutes(hours, idleMinutes, (h, take) => {
      h.phaseMinutes.idle += take;
      if (inputs.targetLimited && inputs.starts < inputs.capacity) {
        h.status = "idle-target-met";
        h.reason = "Make target met";
      } else if (inputs.resinLimited) {
        h.status = "resin-out";
        h.reason = "Resin hopper empty";
      } else if (h.status !== "changeover" && h.status !== "maintenance") {
        h.status = "running";
        h.reason = "";
      }
    });
  }

  const prodWeights = hours.map((h) => h.phaseMinutes.production);
  const startsPerHour = allocateLargestRemainder(inputs.starts, prodWeights);
  const goodPerHour = allocateLargestRemainder(inputs.moldedGood, prodWeights);
  const scrapPerHour = allocateLargestRemainder(inputs.scrap, prodWeights);

  let resinLeft = inputs.startResinGrams;
  for (let i = 0; i < hours.length; i += 1) {
    hours[i].moldStarts = startsPerHour[i] ?? 0;
    hours[i].moldedGood = goodPerHour[i] ?? 0;
    hours[i].scrap = scrapPerHour[i] ?? 0;
    resinLeft -= (hours[i].moldStarts ?? 0) * inputs.gramsEach;
    hours[i].resinGramsLeft = Math.max(0, resinLeft);
  }

  const moldedCumulative = hours.map((_, i) =>
    hours.slice(0, i + 1).reduce((s, h) => s + h.moldedGood, 0),
  );
  const packWeights = moldedCumulative.map((v, i) =>
    Math.max(0, v + (i === 0 ? inputs.initialWipKits : 0)),
  );
  const packedPerHour = allocateLargestRemainder(inputs.packed, packWeights);
  for (let i = 0; i < hours.length; i += 1) {
    hours[i].packed = packedPerHour[i] ?? 0;
  }

  if (inputs.packLimited && ctx.packLaborEnforced) {
    let packMinutesLeft = inputs.packPool;
    for (const h of hours) {
      const cumMolded =
        inputs.initialWipKits +
        hours.slice(0, hours.indexOf(h) + 1).reduce((s, x) => s + x.moldedGood, 0);
      const cumPacked = hours
        .slice(0, hours.indexOf(h) + 1)
        .reduce((s, x) => s + x.packed, 0);
      if (h.packed > 0) {
        packMinutesLeft -= h.packed * Math.max(1, ctx.packMinutesPerKit);
      }
      const backlog = cumMolded > cumPacked + 0.5;
      if (backlog && packMinutesLeft <= 0 && (h.moldedGood > 0 || h.packed > 0)) {
        h.status = "pack-backlog";
        h.reason = "Pack bench backed up";
      }
    }
  } else if (
    ctx.packLaborEnforced &&
    inputs.wipAfter > 0 &&
    inputs.packed < inputs.moldedGood + inputs.initialWipKits
  ) {
    const last = hours[hours.length - 1];
    if (last) {
      last.status = "pack-backlog";
      last.reason = "Pack bench backed up";
    }
  }

  if (inputs.resinLimited) {
    for (const h of hours) {
      if (h.phaseMinutes.idle > 0 && inputs.resinLimited && h.status !== "idle-target-met") {
        h.status = "resin-out";
        h.reason = "Resin hopper empty";
      }
    }
  }

  return buildTimelineResult(dayIndex, ctx, hours, inputs.initialWipKits);
}

export function playbackTickCount(timeline: DayTimeline): number {
  return timeline.hours.length;
}

export function timelineTotals(
  timeline: DayTimeline,
  startResinGrams: number,
  gramsEach: number,
): {
  moldStarts: number;
  moldedGood: number;
  scrap: number;
  packed: number;
  resinUsed: number;
} {
  let moldStarts = 0;
  let moldedGood = 0;
  let scrap = 0;
  let packed = 0;
  for (const h of timeline.hours) {
    moldStarts += h.moldStarts;
    moldedGood += h.moldedGood;
    scrap += h.scrap;
    packed += h.packed;
  }
  const last = timeline.hours[timeline.hours.length - 1];
  const resinUsed = last ? Math.max(0, startResinGrams - last.resinGramsLeft) : moldStarts * gramsEach;
  return { moldStarts, moldedGood, scrap, packed, resinUsed };
}

/** Playback position including partial progress through the current hour (0–1). */
export function cumulativeAtPlaybackPosition(
  timeline: DayTimeline,
  tickIndex: number,
  tickProgress: number,
  startResinGrams: number,
): { moldedGood: number; scrap: number; packed: number; resinGramsLeft: number } {
  if (tickIndex < 0) {
    return { moldedGood: 0, scrap: 0, packed: 0, resinGramsLeft: startResinGrams };
  }
  const tick = timeline.hours[tickIndex];
  if (!tick) {
    return cumulativeThroughTick(timeline, timeline.hours.length - 1);
  }
  const p = Math.max(0, Math.min(1, tickProgress));
  if (p >= 1) {
    return cumulativeThroughTick(timeline, tickIndex);
  }
  const before =
    tickIndex > 0
      ? cumulativeThroughTick(timeline, tickIndex - 1)
      : { moldedGood: 0, scrap: 0, packed: 0, resinGramsLeft: startResinGrams };
  const resinStart =
    tickIndex > 0 ? timeline.hours[tickIndex - 1]!.resinGramsLeft : startResinGrams;
  const resinEnd = tick.resinGramsLeft;
  return {
    moldedGood: before.moldedGood + tick.moldedGood * p,
    scrap: before.scrap + tick.scrap * p,
    packed: before.packed + tick.packed * p,
    resinGramsLeft: resinStart + (resinEnd - resinStart) * p,
  };
}

export function cumulativeThroughTick(
  timeline: DayTimeline,
  throughTickIndex: number,
): { moldedGood: number; scrap: number; packed: number; resinGramsLeft: number } {
  let moldedGood = 0;
  let scrap = 0;
  let packed = 0;
  let resinGramsLeft = timeline.hours[0]?.resinGramsLeft ?? 0;
  for (let i = 0; i < timeline.hours.length && i <= throughTickIndex; i += 1) {
    const h = timeline.hours[i];
    moldedGood += h.moldedGood;
    scrap += h.scrap;
    packed += h.packed;
    resinGramsLeft = h.resinGramsLeft;
  }
  return { moldedGood, scrap, packed, resinGramsLeft };
}

/** @deprecated use cumulativeThroughTick */
export function cumulativeThroughHour(
  timeline: DayTimeline,
  throughTickIndex: number,
): ReturnType<typeof cumulativeThroughTick> {
  return cumulativeThroughTick(timeline, throughTickIndex);
}