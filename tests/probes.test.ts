import { describe, expect, it } from "vitest";
import { simulateMonth } from "../src/sim";

describe("strategy probes", () => {
  it("makes greedy build-ahead raise paper profit and lower cash", () => {
    const honest = simulateMonth(21, "schedule-true");
    const greedy = simulateMonth(21, "greedy-build-ahead");
    expect(honest.monthClose).not.toBeNull();
    expect(greedy.monthClose).not.toBeNull();
    expect(greedy.monthClose!.pnl.operatingProfitCents).toBeGreaterThan(
      honest.monthClose!.pnl.operatingProfitCents,
    );
    expect(greedy.cashCents).toBeLessThan(honest.cashCents);
    expect(greedy.inventory.finishedKits).toBeGreaterThan(honest.inventory.finishedKits);
  });

  it("keeps schedule-true play solvent", () => {
    const honest = simulateMonth(21, "schedule-true");
    expect(honest.cashCents).toBeGreaterThan(0);
    expect(honest.weekResults.every((week) => week.backlogOut === 0)).toBe(true);
  });

  it("turns scrap and overtime variances unfavorable", () => {
    const rough = simulateMonth(21, "scrap-overtime");
    const variances = rough.monthClose?.pnl.variances ?? [];
    const usage = variances.find((line) => line.id === "materialUsage")?.amountCents ?? 0;
    const rate = variances.find((line) => line.id === "laborRate")?.amountCents ?? 0;
    expect(usage).toBeGreaterThan(0);
    expect(rate).toBeGreaterThan(0);
  });
});
