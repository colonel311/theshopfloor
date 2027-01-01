import { describe, expect, it } from "vitest";
import { packPileVisualUnits } from "../src/render/floor";

describe("pack pile visual buckets", () => {
  it("maps kit counts to drawn amber squares", () => {
    expect(packPileVisualUnits(0)).toBe(0);
    expect(packPileVisualUnits(1)).toBe(5);
    expect(packPileVisualUnits(10)).toBe(5);
    expect(packPileVisualUnits(11)).toBe(11);
    expect(packPileVisualUnits(40)).toBe(11);
    expect(packPileVisualUnits(41)).toBe(16);
    expect(packPileVisualUnits(75)).toBe(16);
    expect(packPileVisualUnits(90)).toBe(16);
    expect(packPileVisualUnits(91)).toBe(22);
  });
});