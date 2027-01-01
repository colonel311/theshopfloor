import type { StationId } from "../data/floor";
import type { HourTickStatus } from "../sim/dayTimeline";
import type { FloorView } from "../sim/views";

export interface FloorRenderModel {
  readonly beltSpeed: number;
  readonly moldQueue: number;
  readonly packQueue: number;
  readonly shipStack: number;
  readonly scrapCount: number;
  readonly reworkCount: number;
  readonly returnsCount: number;
  readonly resinHopperFill: number;
  readonly warehouseFill: number;
  readonly wear: number;
  readonly crewAtMold: number;
  readonly crewAtPack: number;
  readonly downtimeFlash: boolean;
  readonly moldBeltFactor: number;
  readonly resinForcedEmpty: boolean;
  /** Hourly sim field during playback; omit on week plan / idle floor. */
  readonly packPileKits?: number;
  readonly bottleneck?: StationId | null;
  readonly hourStatus?: HourTickStatus;
}

export interface FloorRenderTick {
  readonly packPileKits: number;
  readonly bottleneck: StationId | null;
  readonly hourStatus: HourTickStatus;
}

/** Playback-only: committed timeline crew counts (not day-start sim crew). */
export interface FloorRenderCrewOverride {
  readonly atMold: number;
  readonly atPack: number;
}

const TAG_STATION_LABEL: Record<StationId, string> = {
  mold: "Mold",
  pack: "Pack",
  ship: "Ship",
};

/** Whether a station label should render as the red bottleneck accent. */
export function stationTagIsBottleneck(model: FloorRenderModel, label: string): boolean {
  const b = model.bottleneck;
  if (b === null || b === undefined) {
    return false;
  }
  return TAG_STATION_LABEL[b] === label;
}

export function floorRenderModel(
  view: FloorView,
  opts?: {
    maxWarehouse?: number;
    hourStatus?: HourTickStatus;
    tick?: FloorRenderTick;
    crew?: FloorRenderCrewOverride;
  },
): FloorRenderModel {
  const maxWarehouse = opts?.maxWarehouse ?? 200;
  const hourStatus = opts?.tick?.hourStatus ?? opts?.hourStatus;
  const playback = opts?.tick !== undefined;
  const moldQueue = Math.min(8, Math.max(0, view.wipKits * 0.4 + (view.packPressure > 1 ? 2 : 0)));
  const packQueue = Math.min(12, Math.max(0, view.wipKits + view.packPressure * 3));
  const resinCap = 600_000;
  const moldBeltFactor =
    hourStatus === "changeover" || hourStatus === "maintenance"
      ? 0.05
      : hourStatus === "pack-backlog"
        ? 0.35
        : 1;
  const resinForcedEmpty = hourStatus === "resin-out";
  return {
    beltSpeed: view.pace * moldBeltFactor,
    moldQueue,
    packQueue,
    shipStack: Math.min(12, view.finishedKits),
    scrapCount: playback
      ? Math.min(20, view.scrapKits)
      : Math.min(20, view.moldScrapKits + view.returnsQueue),
    reworkCount: Math.min(16, view.reworkLoop),
    returnsCount: Math.min(16, view.returnsQueue),
    resinHopperFill: resinForcedEmpty ? 0 : Math.min(1, view.resinGrams / resinCap),
    warehouseFill: Math.min(1, view.finishedKits / maxWarehouse),
    wear: Math.min(1, view.machineWear / 10),
    crewAtMold: opts?.crew?.atMold ?? view.crewAtMold,
    crewAtPack: opts?.crew?.atPack ?? view.crewAtPack,
    downtimeFlash:
      view.maintenanceDeferred ||
      view.machineWear > 5 ||
      hourStatus === "maintenance",
    moldBeltFactor,
    resinForcedEmpty,
    packPileKits: opts?.tick?.packPileKits,
    bottleneck: playback ? (opts!.tick!.bottleneck ?? null) : null,
    hourStatus,
  };
}