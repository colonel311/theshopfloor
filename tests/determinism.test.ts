import { describe, expect, it } from "vitest";
import { simulateMonth } from "../src/sim";

describe("determinism", () => {
  it("replays the same month from the same seed and strategy", () => {
    const a = simulateMonth(42, "schedule-true");
    const b = simulateMonth(42, "schedule-true");
    expect(snapshot(a)).toEqual(snapshot(b));
  });

  it("can diverge across seeds when scrap rolls differ", () => {
    const a = simulateMonth(1, "schedule-true");
    const b = simulateMonth(2, "schedule-true");
    expect(a.actuals.scrapKits === b.actuals.scrapKits && a.actuals.goodKits === b.actuals.goodKits).toBe(
      false,
    );
  });
});

function snapshot(state: ReturnType<typeof simulateMonth>) {
  return {
    cashCents: state.cashCents,
    inventory: state.inventory,
    actuals: state.actuals,
    weekResults: state.weekResults,
    pnl: state.monthClose?.pnl,
    log: state.log.map((event) => event.kind + event.detail),
  };
}
