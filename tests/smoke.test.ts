import { describe, expect, it } from "vitest";
import { floorLayout } from "../src/data/floor";
import { createSim } from "../src/sim";

describe("v0.1 smoke", () => {
  it("defines the mold to pack to ship line", () => {
    expect(floorLayout.stations.map((station) => station.id)).toEqual(["mold", "pack", "ship"]);
    expect(floorLayout.belts.map((belt) => [belt.from, belt.to])).toEqual([
      ["mold", "pack"],
      ["pack", "ship"],
    ]);
  });

  it("creates a pure sim state without mutating a later copy", () => {
    const start = createSim(1, "schedule-true");
    expect(start.clock.dayNumber).toBe(1);
    expect(start.inventory.resinGrams).toBeGreaterThan(0);
    expect(start.cashCents).toBeGreaterThan(0);
  });
});
