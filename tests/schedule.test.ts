import { describe, expect, it } from "vitest";
import { changeoverMinutes, closeWeek, shipAgainstDue, weekDue } from "../src/sim";
import { simulateMonth } from "../src/sim";

describe("schedule and backlog math", () => {
  it("adds carried backlog to this week's due kits", () => {
    expect(weekDue(400, 25)).toBe(425);
  });

  it("ships against due and banks leftover finished kits", () => {
    expect(shipAgainstDue(30, 20)).toEqual({
      shippedKits: 20,
      backlogOut: 0,
      bankedKits: 10,
    });
  });

  it("carries a miss forward as backlog", () => {
    expect(shipAgainstDue(12, 20)).toEqual({
      shippedKits: 12,
      backlogOut: 8,
      bankedKits: 0,
    });
  });

  it("records a closed week from schedule, backlog, make, and ship", () => {
    expect(
      closeWeek({
        weekIndex: 0,
        scheduleKits: 10,
        backlogIn: 2,
        finishedBeforeShip: 15,
        madeKits: 15,
      }),
    ).toEqual({
      weekIndex: 0,
      scheduleKits: 10,
      backlogIn: 2,
      dueKits: 12,
      madeKits: 15,
      shippedKits: 12,
      scrapKits: 0,
      backlogOut: 0,
      bankedKits: 3,
    });
  });

  it("keeps changeover dormant with one kit", () => {
    expect(changeoverMinutes(1, "trooper", "trooper", 30)).toBe(0);
    expect(changeoverMinutes(2, "trooper", "captain", 30)).toBe(30);
  });

  it("banks greedy build-ahead into later weeks", () => {
    const month = simulateMonth(7, "greedy-build-ahead");
    const banked = month.weekResults.some((week) => week.bankedKits > 0);
    expect(banked).toBe(true);
    expect(month.weekResults).toHaveLength(4);
  });
});
