import type { FloorRenderModel } from "./model";

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function blendFloorModels(
  from: FloorRenderModel,
  to: FloorRenderModel,
  t: number,
): FloorRenderModel {
  const clamped = Math.max(0, Math.min(1, t));
  return {
    beltSpeed: lerp(from.beltSpeed, to.beltSpeed, clamped),
    moldQueue: lerp(from.moldQueue, to.moldQueue, clamped),
    packQueue: lerp(from.packQueue, to.packQueue, clamped),
    shipStack: lerp(from.shipStack, to.shipStack, clamped),
    scrapCount: lerp(from.scrapCount, to.scrapCount, clamped),
    reworkCount: lerp(from.reworkCount, to.reworkCount, clamped),
    returnsCount: lerp(from.returnsCount, to.returnsCount, clamped),
    resinHopperFill: lerp(from.resinHopperFill, to.resinHopperFill, clamped),
    warehouseFill: lerp(from.warehouseFill, to.warehouseFill, clamped),
    wear: lerp(from.wear, to.wear, clamped),
    crewAtMold: Math.round(lerp(from.crewAtMold, to.crewAtMold, clamped)),
    crewAtPack: Math.round(lerp(from.crewAtPack, to.crewAtPack, clamped)),
    downtimeFlash: clamped >= 1 ? to.downtimeFlash : from.downtimeFlash,
    moldBeltFactor: lerp(from.moldBeltFactor, to.moldBeltFactor, clamped),
    resinForcedEmpty: clamped >= 1 ? to.resinForcedEmpty : from.resinForcedEmpty,
    packPileKits:
      to.packPileKits !== undefined
        ? lerp(from.packPileKits ?? to.packPileKits, to.packPileKits, clamped)
        : from.packPileKits,
    bottleneck: clamped >= 1 ? to.bottleneck : from.bottleneck,
    hourStatus: clamped >= 1 ? to.hourStatus : from.hourStatus,
  };
}