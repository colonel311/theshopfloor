import { describe, expect, it } from "vitest";
import {
  buildFloorPlaces,
  PLAYBACK_MIN_STATION_SCALE,
  placesLayoutBounds,
} from "../src/render/places";

describe("playback floor layout scale", () => {
  const phoneSizes: ReadonlyArray<readonly [number, number]> = [
    [358, 400],
    [358, 520],
    [390, 600],
  ];

  it("keeps station sprite scale large enough on phone playback canvases", () => {
    for (const [w, h] of phoneSizes) {
      const places = buildFloorPlaces(w, h, "playback-fill");
      expect(places.scale).toBeGreaterThanOrEqual(PLAYBACK_MIN_STATION_SCALE);
      expect(places.stations.mold.hitR).toBeGreaterThanOrEqual(PLAYBACK_MIN_STATION_SCALE * 0.9);
    }
  });

  it("fits labeled layout inside canvas with padding", () => {
    for (const [w, h] of phoneSizes) {
      const places = buildFloorPlaces(w, h, "playback-fill");
      const b = placesLayoutBounds(places);
      expect(b.minX).toBeGreaterThanOrEqual(10);
      expect(b.minY).toBeGreaterThanOrEqual(10);
      expect(b.maxX).toBeLessThanOrEqual(w - 10);
      expect(b.maxY).toBeLessThanOrEqual(h - 10);
    }
  });
});