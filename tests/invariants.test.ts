import { describe, expect, it } from "vitest";
import {
  advanceDay,
  assertBridgeTies,
  assertLedgerTies,
  createSim,
  hireShiftLead,
  investSystemHabit,
  isPlayerInputAllowed,
  journalImbalance,
  weeklyZoomUnlocked,
  zoomInToFloor,
  zoomSceneForPhase,
} from "../src/sim";
import type { SimCreateOptions } from "../src/sim";
import type { PackagingResponseId } from "../src/data/events";
import type { SecondKitResponseId, QualityReturnsResponseId } from "../src/data/events";
import type { SimState } from "../src/sim/types";
import type { SystemHabitId } from "../src/data/systemHabits";

const SEEDS = [21, 7, 42, 99] as const;

function assertLedgerTiesOnDay(state: SimState, label: string): void {
  try {
    assertLedgerTies(state);
  } catch (err) {
    const tie = err instanceof Error ? err.message : String(err);
    throw new Error(`Day ${state.clock.dayNumber} (${label}): ${tie}`);
  }
  for (const journal of state.ledger.journals) {
    if (journalImbalance(journal) !== 0) {
      throw new Error(`Day ${state.clock.dayNumber} (${label}): journal ${journal.id} not cent-balanced`);
    }
  }
}

function simulateMonthWithDailyTies(
  seed: number,
  label: string,
  options: SimCreateOptions = {},
  beforeEachDay?: (state: SimState) => SimState,
): void {
  let state = createSim(seed, "schedule-true", undefined, options);
  const days =
    state.industry.calendar.weeksPerMonth * state.industry.calendar.daysPerWeek;
  for (let i = 0; i < days; i += 1) {
    if (beforeEachDay) {
      state = beforeEachDay(state);
    }
    state = advanceDay(state);
    assertLedgerTiesOnDay(state, label);
    if (state.monthClose) {
      assertBridgeTies(state);
    }
  }
}

describe("ledger invariants after every simulated day", () => {
  for (const seed of SEEDS) {
    it(`ties each day for seed ${seed} schedule-true with auto event defaults`, () => {
      simulateMonthWithDailyTies(seed, `seed ${seed} default`, {
        autoEventDefaults: true,
      });
    });
  }

  const packaging: readonly PackagingResponseId[] = [
    "dedicated-pack",
    "outsource-pack",
    "inline-pack",
  ];
  const secondKit: readonly SecondKitResponseId[] = [
    "decline-premium",
    "long-runs",
    "short-batches",
  ];
  const quality: readonly QualityReturnsResponseId[] = [
    "rework-loop",
    "scrap-fast",
    "slow-inspect",
  ];

  for (const pack of packaging) {
    for (const kit of secondKit) {
      for (const qual of quality) {
        it(`ties each day seed 21 ${pack} / ${kit} / ${qual}`, () => {
          simulateMonthWithDailyTies(
            21,
            `${pack}/${kit}/${qual}`,
            {
              autoEventDefaults: true,
              packagingResponseOverride: pack,
              secondKitResponseOverride: kit,
              qualityReturnsResponseOverride: qual,
            },
          );
        });
      }
    }
  }

  it("ties each day through zoom habits, shift lead, and zoom-in", () => {
    const habits: SystemHabitId[] = ["standard-work", "visual-board"];
    simulateMonthWithDailyTies(
      21,
      "v0.6 progression",
      { autoEventDefaults: true },
      (state) => {
        if (state.clock.dayIndex === 0) {
          let next = state;
          if (!next.zoomProgress.shiftLeadHired) {
            next = hireShiftLead(next);
          }
          for (const id of habits) {
            if (!next.zoomProgress.habits[id]) {
              next = investSystemHabit(next, id);
            }
          }
          return next;
        }
        if (state.clock.dayIndex === 2 && state.clock.weekIndex === 0 && weeklyZoomUnlocked(state.zoomProgress)) {
          const scene = zoomSceneForPhase("playback", state.zoomProgress);
          expect(isPlayerInputAllowed(state, scene, "zoom.zoomIn")).toBe(true);
          return zoomInToFloor(state);
        }
        return state;
      },
    );
  });
});