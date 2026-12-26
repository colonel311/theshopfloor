import { describe, expect, it } from "vitest";
import { floorLayout } from "../src/data/floor";
import { advance, createSim } from "../src/sim";

describe("v0.1 smoke", () => {
  it("defines the mold to pack to ship line", () => {
    expect(floorLayout.stations.map((station) => station.id)).toEqual(["mold", "pack", "ship"]);
    expect(floorLayout.belts.map((belt) => [belt.from, belt.to])).toEqual([
      ["mold", "pack"],
      ["pack", "ship"],
    ]);
  });

  it("advances a pure sim stub without mutating prior state", () => {
    const start = createSim();
    const next = advance(start, 16);
    expect(start.elapsedMs).toBe(0);
    expect(next.elapsedMs).toBe(16);
  });
});
