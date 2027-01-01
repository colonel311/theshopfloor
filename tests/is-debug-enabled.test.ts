/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it, beforeEach } from "vitest";
import { investSystemHabit } from "../src/sim";
import { createSim } from "../src/sim";
import { isDebugEnabled, TSF_DEBUG_STORAGE_KEY } from "../src/ui/isDebugEnabled";
import { mountZoomProgressDebug } from "../src/ui/zoomProgressDebug";

function enableDebugForTests(): void {
  localStorage.setItem(TSF_DEBUG_STORAGE_KEY, "1");
}

const emptyLocation = { search: "" };
const storageNone = { getItem: () => null };

describe("isDebugEnabled", () => {
  it("is off by default", () => {
    expect(isDebugEnabled(emptyLocation, storageNone)).toBe(false);
  });

  it("is on for ?debug=1", () => {
    expect(isDebugEnabled({ search: "?debug=1" }, storageNone)).toBe(true);
  });

  it("is off for bare ?debug", () => {
    expect(isDebugEnabled({ search: "?debug" }, storageNone)).toBe(false);
  });

  it("is on for localStorage tsf.debug", () => {
    expect(
      isDebugEnabled(emptyLocation, {
        getItem: (key) => (key === TSF_DEBUG_STORAGE_KEY ? "1" : null),
      }),
    ).toBe(true);
  });
});

describe("zoom progress debug panel", () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  function syncWeekPlan(panel: ReturnType<typeof mountZoomProgressDebug>) {
    panel.sync(createSim(21, "schedule-true"), "week", "week-plan");
  }

  it("stays hidden on week-plan when debug is off", () => {
    const panel = mountZoomProgressDebug();
    syncWeekPlan(panel);
    expect(panel.root.hidden).toBe(true);
  });

  it("shows on week-plan with ?debug=1", () => {
    window.history.replaceState({}, "", "/?debug=1");
    const panel = mountZoomProgressDebug();
    syncWeekPlan(panel);
    expect(panel.root.hidden).toBe(false);
  });

  it("shows on week-plan with localStorage flag", () => {
    localStorage.setItem(TSF_DEBUG_STORAGE_KEY, "1");
    const panel = mountZoomProgressDebug();
    syncWeekPlan(panel);
    expect(panel.root.hidden).toBe(false);
  });
});

/** Habits UI is debug-only; enable flag before mounting the panel in tests. */
describe("zoom progress debug actions (debug on)", () => {
  beforeEach(() => {
    localStorage.clear();
    enableDebugForTests();
  });

  it("disables habit buttons after investment", () => {
    const panel = mountZoomProgressDebug();
    let state = createSim(21, "schedule-true");
    state = investSystemHabit(state, "standard-work");
    panel.sync(state, "week", "week-plan");
    const btn = panel.root.querySelector<HTMLButtonElement>('button[data-habit-id="standard-work"]');
    expect(btn?.disabled).toBe(true);
    expect(panel.root.hidden).toBe(false);
  });
});