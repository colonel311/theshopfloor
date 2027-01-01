/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { advanceDay, createSim } from "../src/sim";
import { applyWeekPlan } from "../src/sim/player";
import { processWeekStartEvents } from "../src/sim/events";
import { MOTION_MS, prefersReducedMotion } from "../src/ui/motion";
import { mountWeekPlanEvents } from "../src/ui/weekPlanEvents";
import { LOCAL_SAVE_KEY, readLocalSave, writeLocalSave } from "../src/ui/gameStorage";

function weekTwoWithPackagingEvent() {
  let state = createSim(7, "schedule-true");
  while (state.clock.weekIndex < 2) {
    for (let d = 0; d < 5; d += 1) {
      state = advanceDay(state);
    }
  }
  state = processWeekStartEvents(state);
  expect(state.packaging.arrived).toBe(true);
  expect(state.packaging.response).toBeNull();
  return state;
}

function setReducedMotion(reduced: boolean): void {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: reduced && query.includes("reduce"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
      onchange: null,
    })),
  });
}

function mountEventsWithSave(initial: ReturnType<typeof createSim>) {
  const summaryHost = document.createElement("div");
  document.body.append(summaryHost);
  const events = mountWeekPlanEvents(summaryHost);
  let state = initial;
  const seed = 7;
  events.onChange((next) => {
    state = next;
    writeLocalSave(seed, "week-plan", 1000, next);
  });
  events.sync(state, "week-plan");
  return { events, getState: () => state };
}

describe("week plan event choices", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.clear();
    document.body.innerHTML = "";
  });

  it("persists the response to local save immediately on click", () => {
    vi.useFakeTimers();
    setReducedMotion(false);

    const { events } = mountEventsWithSave(weekTwoWithPackagingEvent());
    const choice = events.modalLayer.querySelector<HTMLButtonElement>(".event-choice");
    expect(choice).toBeTruthy();
    choice!.click();

    const saved = readLocalSave();
    expect(saved?.sim.packaging.response).toBeTruthy();
    expect(prefersReducedMotion()).toBe(false);
    vi.advanceTimersByTime(MOTION_MS.exit - 1);
    expect(readLocalSave()?.sim.packaging.response).toBe(saved?.sim.packaging.response);
  });

  it("does not overwrite a change made after the choice when the exit animation ends", () => {
    vi.useFakeTimers();
    setReducedMotion(false);

    const { events, getState } = mountEventsWithSave(weekTwoWithPackagingEvent());
    const choice = events.modalLayer.querySelector<HTMLButtonElement>(".event-choice");
    choice!.click();

    const afterChoice = getState();
    const tweaked = applyWeekPlan(afterChoice, { makeTarget: 400 });
    writeLocalSave(7, "week-plan", 1000, tweaked);
    events.sync(tweaked, "week-plan");

    vi.advanceTimersByTime(MOTION_MS.exit + 10);
    const saved = readLocalSave();
    expect(saved?.sim.packaging.response).toBe(afterChoice.packaging.response);
    expect(saved?.sim.weekPlan.makeTarget).toBe(400);
  });

  it("ignores a second click while the modal is exiting", () => {
    vi.useFakeTimers();
    setReducedMotion(false);

    const { events, getState } = mountEventsWithSave(weekTwoWithPackagingEvent());
    const choices = events.modalLayer.querySelectorAll<HTMLButtonElement>(".event-choice");
    expect(choices.length).toBeGreaterThan(1);
    choices[0]!.click();
    const firstResponse = getState().packaging.response;
    choices[1]!.click();
    expect(getState().packaging.response).toBe(firstResponse);

    vi.advanceTimersByTime(MOTION_MS.exit);
    expect(localStorage.getItem(LOCAL_SAVE_KEY)).toBeTruthy();
  });
});