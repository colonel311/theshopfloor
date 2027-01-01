import { describe, expect, it } from "vitest";
import { floorRenderModel, stationTagIsBottleneck } from "../src/render/model";
import type { FloorView } from "../src/sim/views";

const floorViewStub = (): FloorView =>
  ({
    weekMade: 0,
    finishedKits: 0,
    wipKits: 12,
    resinGrams: 400_000,
    scrapKits: 0,
    crewAtMold: 3,
    crewAtPack: 1,
    machineWear: 0,
    maintenanceDeferred: false,
    pace: 1,
    packPressure: 1.2,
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
  }) as unknown as FloorView;

describe("floor render bottleneck", () => {
  it("marks Pack tag red when tick bottleneck is pack", () => {
    const model = floorRenderModel(floorViewStub(), {
      tick: {
        hourStatus: "pack-backlog",
        packPileKits: 75,
        bottleneck: "pack",
      },
    });
    expect(model.bottleneck).toBe("pack");
    expect(stationTagIsBottleneck(model, "Pack")).toBe(true);
    expect(stationTagIsBottleneck(model, "Mold")).toBe(false);
  });

  it("leaves tags non-bottleneck when not in playback tick mode", () => {
    const model = floorRenderModel(floorViewStub(), {
      hourStatus: "pack-backlog",
    });
    expect(model.bottleneck).toBeNull();
    expect(stationTagIsBottleneck(model, "Pack")).toBe(false);
  });
});