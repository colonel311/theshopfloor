import type { FloorView } from "../sim/views";

export interface FloorRenderModel {
  readonly beltSpeed: number;
  readonly moldQueue: number;
  readonly packQueue: number;
  readonly shipStack: number;
  readonly scrapCount: number;
  readonly resinHopperFill: number;
  readonly warehouseFill: number;
  readonly wear: number;
  readonly crewAtMold: number;
  readonly crewAtPack: number;
}

export function floorRenderModel(view: FloorView, maxWarehouse = 200): FloorRenderModel {
  const moldQueue = Math.min(8, Math.max(0, view.wipKits));
  const packQueue = Math.min(6, Math.max(0, Math.floor(view.weekMade / 3) % 7));
  const shipStack = Math.min(12, view.finishedKits);
  const resinCap = 600_000;
  return {
    beltSpeed: view.pace,
    moldQueue,
    packQueue,
    shipStack,
    scrapCount: Math.min(20, view.scrapKits),
    resinHopperFill: Math.min(1, view.resinGrams / resinCap),
    warehouseFill: Math.min(1, view.finishedKits / maxWarehouse),
    wear: Math.min(1, view.machineWear / 10),
    crewAtMold: Math.ceil(view.crewHeadcount * 0.6),
    crewAtPack: Math.floor(view.crewHeadcount * 0.4),
  };
}