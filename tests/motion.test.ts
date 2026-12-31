/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { MOTION_MS, prefersReducedMotion, tweenNumber } from "../src/ui/motion";

function setReducedMotion(reduced: boolean): void {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: reduced && query.includes("reduce"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  });
}

describe("motion tweenNumber", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reaches the exact final value", () => {
    setReducedMotion(false);
    let now = 0;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      now += MOTION_MS.ui;
      cb(now);
      return 1;
    });

    const values: number[] = [];
    tweenNumber(0, 100, MOTION_MS.ui, (v) => values.push(v));
    expect(values.at(-1)).toBe(100);
  });

  it("is instant when reduced motion is preferred", () => {
    setReducedMotion(true);
    const raf = vi.spyOn(window, "requestAnimationFrame");
    const values: number[] = [];
    tweenNumber(5, 50, MOTION_MS.ui, (v) => values.push(v));
    expect(raf).not.toHaveBeenCalled();
    expect(values).toEqual([50]);
    expect(prefersReducedMotion()).toBe(true);
  });
});