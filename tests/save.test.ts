import { describe, expect, it } from "vitest";
import { advanceDay, createSim, deserializeGame, serializeGame, serializeSimState } from "../src/sim";
import { simulateMonth } from "../src/sim/engine";

function simFingerprint(state: ReturnType<typeof createSim>): string {
  return JSON.stringify({
    seed: state.seed,
    rng: state.rng,
    clock: state.clock,
    weekResults: state.weekResults,
    cashCents: state.cashCents,
    backlog: state.backlog,
    packaging: state.packaging,
    ledgerNext: state.ledger.nextJournal,
  });
}

describe("v0.5d save and seeds", () => {
  it("round-trips sim state through JSON", () => {
    let state = createSim(21, "schedule-true");
    for (let i = 0; i < 12; i += 1) {
      state = advanceDay(state);
    }
    const serialized = serializeSimState(state);
    const raw = JSON.stringify(serialized);
    const restored = deserializeGame({
      version: 1,
      savedAt: 1,
      seed: 21,
      phase: "week-plan",
      msPerDay: 650,
      sim: JSON.parse(raw),
    }).state;
    expect(simFingerprint(restored)).toBe(simFingerprint(state));
  });

  it("resumes mid-month with identical continuation", () => {
    const seed = 21;
    let direct = createSim(seed, "schedule-true");
    let saved = createSim(seed, "schedule-true");
    const pauseAfter = 18;
    for (let i = 0; i < pauseAfter; i += 1) {
      direct = advanceDay(direct);
      saved = advanceDay(saved);
    }
    const blob = serializeGame(seed, "week-plan", 650, saved);
    let resumed = deserializeGame(blob).state;
    const days = direct.industry.calendar.weeksPerMonth * direct.industry.calendar.daysPerWeek;
    for (let i = pauseAfter; i < days; i += 1) {
      direct = advanceDay(direct);
      resumed = advanceDay(resumed);
    }
    expect(resumed.finished).toBe(true);
    expect(direct.finished).toBe(true);
    expect(resumed.actuals.shippedKits).toBe(direct.actuals.shippedKits);
    expect(resumed.cashCents).toBe(direct.cashCents);
    expect(resumed.monthClose?.pnl.operatingProfitCents).toBe(
      direct.monthClose?.pnl.operatingProfitCents,
    );
  });

  it("reproduces the golden month from the same seed", () => {
    const a = simulateMonth(21, "schedule-true");
    const b = simulateMonth(21, "schedule-true");
    expect(a.actuals.shippedKits).toBe(1800);
    expect(b.actuals.shippedKits).toBe(1800);
    expect(a.cashCents).toBe(2_376_000);
    expect(b.cashCents).toBe(2_376_000);
    expect(a.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
    expect(b.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
    expect(a.monthClose?.pnl.variances.find((v) => v.id === "materialUsage")?.amountCents).toBe(
      4720,
    );
    expect(simFingerprint(a)).toBe(simFingerprint(b));
  });
});