/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from "vitest";
import { assertLedgerTies, createSim, projectMonthEndPhysical, simulateMonth } from "../src/sim";
import { mountMonthEndReviewPanel } from "../src/ui/monthComplete";

describe("v0.5c physical month-end", () => {
  it("closes the ledger silently and keeps seed 21 golden totals", () => {
    const month = simulateMonth(21, "schedule-true");
    expect(month.monthClose).not.toBeNull();
    expect(month.monthClose?.variancesClosed).toBe(true);
    expect(month.actuals.shippedKits).toBe(1800);
    expect(month.cashCents).toBe(2_376_000);
    expect(month.monthClose?.pnl.operatingProfitCents).toBe(3_268_240);
    expect(month.monthClose?.pnl.variances.find((v) => v.id === "materialUsage")?.amountCents).toBe(
      4720,
    );
    assertLedgerTies(month);
  });

  it("projects only physical month-end fields after close", () => {
    const month = simulateMonth(21, "schedule-true");
    const view = projectMonthEndPhysical(month);
    expect(view).not.toBeNull();
    if (!view) {
      return;
    }
    expect(view.weeks).toHaveLength(4);
    expect(view.totalShippedKits).toBe(1800);
    expect(view.monthScheduleMet).toBe(true);
    expect(view.backlogCarried).toBe(month.backlog);
    expect(projectMonthEndPhysical(createSim(21, "schedule-true"))).toBeNull();
  });

  it("month-end DOM panel shows no P&L or cash figures", () => {
    document.body.innerHTML = "";
    const panel = mountMonthEndReviewPanel();
    document.body.append(panel.root);
    const state = simulateMonth(21, "schedule-true");
    panel.show(state);
    const text = panel.root.textContent ?? "";
    expect(/\$|profit|revenue|cash|P&L|variance|payable|receivable/i.test(text)).toBe(false);
    expect(text).toContain("Month schedule met");
    expect(text).toContain("1800 of");
  });
});