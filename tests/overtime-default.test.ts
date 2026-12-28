import { describe, expect, it } from "vitest";
import { simulateMonth } from "../src/sim";

describe("default strategy overtime", () => {
  it("restores scrap-overtime probe variances after player overtime spread fix", () => {
    const rough = simulateMonth(21, "scrap-overtime");
    const variances = rough.monthClose?.pnl.variances ?? [];
    const usage = variances.find((line) => line.id === "materialUsage")?.amountCents ?? 0;
    const rate = variances.find((line) => line.id === "laborRate")?.amountCents ?? 0;
    expect(usage).toBeGreaterThan(0);
    expect(rate).toBeGreaterThan(0);
  });
});