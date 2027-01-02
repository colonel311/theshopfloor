/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from "vitest";
import {
  assertLedgerTies,
  createSim,
  MONTH_END_PHYSICAL_FIELD_KEYS,
  projectMonthEndPhysical,
  simulateMonth,
} from "../src/sim";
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
    expect(text).toContain("Month 1");
    expect(text).toContain("On target");
    expect(text).toContain("1800 of");
  });

  it("exposes only the physical month-end field list", () => {
    const view = projectMonthEndPhysical(simulateMonth(21, "schedule-true"));
    expect(view).not.toBeNull();
    if (!view) {
      return;
    }
    expect(Object.keys(view).sort()).toEqual([...MONTH_END_PHYSICAL_FIELD_KEYS].sort());
  });

  it("counts month due from schedule kits only; miss equals final backlog", () => {
    const month = simulateMonth(9, "scrap-overtime");
    const view = projectMonthEndPhysical(month);
    expect(view).not.toBeNull();
    if (!view) {
      return;
    }
    const scheduleDue = month.weekResults.reduce((sum, week) => sum + week.scheduleKits, 0);
    expect(view.totalDueKits).toBe(scheduleDue);
    expect(view.monthMissKits).toBe(month.backlog);
    expect(view.monthMissKits).toBe(2);
    expect(view.monthScheduleMet).toBe(false);
  });

  it("treats recovered early miss as month met when backlog clears", () => {
    const month = simulateMonth(11, "scrap-overtime");
    const view = projectMonthEndPhysical(month);
    expect(view).not.toBeNull();
    if (!view) {
      return;
    }
    expect(view.weeks[0]?.missKits).toBeGreaterThan(0);
    expect(month.backlog).toBe(0);
    expect(view.monthMissKits).toBe(0);
    expect(view.monthScheduleMet).toBe(true);
    const dueFromSchedule = month.weekResults.reduce((sum, week) => sum + week.scheduleKits, 0);
    const dueFromWeekDues = month.weekResults.reduce((sum, week) => sum + week.dueKits, 0);
    expect(dueFromWeekDues).toBeGreaterThan(dueFromSchedule);
    expect(view.totalDueKits).toBe(dueFromSchedule);
  });
});