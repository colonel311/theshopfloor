import { describe, expect, it } from "vitest";
import { floorLayout } from "../src/data/floor";
import { hitTestFloor } from "../src/render/hit";
import { buildFloorPlaces } from "../src/render/places";

describe("floor hit test", () => {
  it("detects mold station at its anchor", () => {
    for (const height of [620, 714, 697]) {
      const places = buildFloorPlaces(390, height);
      const { x, y } = places.stations.mold;
      expect(hitTestFloor(floorLayout, 390, height, x, y)).toBe("mold");
    }
  });
});