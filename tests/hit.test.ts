import { describe, expect, it } from "vitest";
import { floorLayout } from "../src/data/floor";
import { hitTestFloor } from "../src/render/hit";

describe("floor hit test", () => {
  it("detects mold station near grid center", () => {
    expect(hitTestFloor(floorLayout, 390, 620, 195, 125)).toBe("mold");
    expect(hitTestFloor(floorLayout, 390, 714, 195, 125)).toBe("mold");
    expect(hitTestFloor(floorLayout, 390, 697, 195, 125)).toBe("mold");
  });
});