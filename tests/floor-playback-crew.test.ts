import { describe, expect, it } from "vitest";
import { floorRenderModel } from "../src/render/model";
import type { FloorView } from "../src/sim/views";

const viewStub = (crewAtMold: number, crewAtPack: number): FloorView =>
  ({
    crewAtMold,
    crewAtPack,
    weekMade: 0,
    finishedKits: 0,
    wipKits: 0,
    resinGrams: 100,
    scrapKits: 0,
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
    aheadKits: 0,
    bankedKits: 0,
  }) as FloorView;

describe("playback floor crew override", () => {
  it("uses timeline crew instead of floor view crew during playback", () => {
    const model = floorRenderModel(
      viewStub(1, 3),
      {
        crew: { atMold: 3, atPack: 1 },
        tick: {
          hourStatus: "running",
          packPileKits: 0,
          bottleneck: null,
        },
      },
    );
    expect(model.crewAtMold).toBe(3);
    expect(model.crewAtPack).toBe(1);
  });
});