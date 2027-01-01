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
    vi.useRealTimers();
  });

  it("reaches the exact final value", () => {
    setReducedMotion(false);
    vi.useFakeTimers();
    const values: number[] = [];
    tweenNumber(0, 100, MOTION_MS.ui, (v) => values.push(v));
    vi.advanceTimersByTime(MOTION_MS.ui + 32);
    expect(values.at(-1)).toBe(100);
  });

  it("is instant when reduced motion is preferred", () => {
    setReducedMotion(true);
    const values: number[] = [];
    tweenNumber(5, 50, MOTION_MS.ui, (v) => values.push(v));
    expect(values).toEqual([50]);
    expect(prefersReducedMotion()).toBe(true);
  });
});