import { describe, expect, it } from "vitest";
import { floorRenderModel } from "../src/render/model";
import type { FloorView } from "../src/sim/views";

function floorViewStub(crewAtMold: number, crewAtPack: number): FloorView {
  return {
    weekMade: 0,
    finishedKits: 0,
    wipKits: 0,
    resinGrams: 100,
    scrapKits: 0,
    crewAtMold,
    crewAtPack,
    machineWear: 0,
    maintenanceDeferred: false,
    pace: 1,
    packPressure: 1,
    moldingKitId: "trooper",
    moldScrapKits: 0,
    returnsQueue: 0,
    reworkLoop: 0,
    weekIndex: 0,
    dayIndex: 0,
    dayLabel: "Mon",
    scheduleKits: 40,
    monthSchedule: [40, 40, 40, 40],
    backlogIn: 0,
    backlogOut: 0,
    dueKits: 40,
    shippedKits: 0,
    crewHeadcount: 4,
    deliveryFillRate: 1,
    overtimeAllowed: false,
    systemsBlocked: false,
    aheadKits: 0,
    paceRatio: 1,
    bankedKits: 0,
    weekResults: [],
    packagingArrived: true,
    packagingResponse: "dedicated-pack",
    secondKitArrived: false,
    secondKitResponse: null,
    batchKits: 1,
    captainFinished: 0,
    qualityReturnsArrived: false,
    qualityReturnsResponse: null,
  } as unknown as FloorView;
}

describe("playback floor crew override", () => {
  it("uses timeline crew instead of floor view crew during playback", () => {
    const model = floorRenderModel(floorViewStub(1, 3), {
      crew: { atMold: 3, atPack: 1 },
      tick: {
        hourStatus: "running",
        packPileKits: 0,
        bottleneck: null,
      },
    });
    expect(model.crewAtMold).toBe(3);
    expect(model.crewAtPack).toBe(1);
  });
});