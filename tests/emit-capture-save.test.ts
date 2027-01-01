import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  commitPendingCrewAtRunWeek,
  computeDayEnd,
  createSim,
  crewAssignmentComplete,
  deserializeGame,
  serializeGame,
  setPackagingResponse,
  setPendingCrewAtMold,
} from "../src/sim";
import { formatClock12 } from "../src/ui/dayClock";

const OUT = "/opt/cursor/artifacts";

describe("emit capture saves", () => {
  it.skipIf(!process.env.CAPTURE_EMIT)("writes pack bottleneck fixture for visual capture", () => {
    let state = createSim(21, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = commitPendingCrewAtRunWeek(state);
    state = setPackagingResponse(state, "dedicated-pack");
    state = {
      ...state,
      packaging: { ...state.packaging, arrived: true },
      weekPlan: { ...state.weekPlan, makeTarget: "capacity" },
      inventory: {
        ...state.inventory,
        wipKits: 200,
        kits: {
          ...state.inventory.kits,
          trooper: {
            ...(state.inventory.kits.trooper ?? {
              wip: 0,
              finished: 0,
              moldScrap: 0,
              qcScrap: 0,
            }),
            wip: 200,
          },
        },
      },
    };

    const playState = setPendingCrewAtMold(state, 3);
    expect(crewAssignmentComplete(playState)).toBe(true);

    const simState = commitPendingCrewAtRunWeek(playState);
    const { timeline } = computeDayEnd(simState);
    expect(timeline).not.toBeNull();
    const tick = timeline!.hours.find(
      (h) => h.bottleneck === "pack" && h.status === "pack-backlog" && h.packPileKits > 8,
    );
    expect(tick).toBeTruthy();

    const clockLabel = formatClock12("Mon", tick!.hour);
    const save = serializeGame(21, "week-plan", 1000, playState);
    const roundTrip = deserializeGame(save);
    expect(roundTrip.state.weekPlan.makeTarget).toBe("capacity");
    expect(crewAssignmentComplete(roundTrip.state)).toBe(true);

    writeFileSync(`${OUT}/capture-pack-save.json`, JSON.stringify(save));
    writeFileSync(
      `${OUT}/capture-pack-meta.json`,
      JSON.stringify({
        clockLabel,
        bottleneck: tick!.bottleneck,
        packPileKits: tick!.packPileKits,
        hour: tick!.hour,
        status: tick!.status,
      }),
    );
  });
});