import { describe, expect, it } from "vitest";
import { packPileVisualUnits } from "../src/render/floor";

describe("pack pile visual buckets", () => {
  it("maps kit counts to square counts Patrick asked for", () => {
    expect(packPileVisualUnits(3)).toBe(5);
    expect(packPileVisualUnits(75)).toBe(16);
    expect(packPileVisualUnits(120)).toBe(22);
  });
});