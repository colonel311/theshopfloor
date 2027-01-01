/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from "vitest";
import { advanceDay, createSim } from "../src/sim";
import { setPendingCrewAtMold } from "../src/sim/player";
import { mountWeekPlanSheet } from "../src/ui/weekPlanSheet";

function expectVisibleWithAncestors(el: HTMLElement): void {
  let node: HTMLElement | null = el;
  while (node && node !== document.body) {
    expect(node.hidden, `hidden on ${node.className || node.tagName}`).toBe(false);
    const style = window.getComputedStyle(node);
    expect(style.display, `display:none on ${node.className || node.tagName}`).not.toBe("none");
    expect(style.visibility, `visibility:hidden on ${node.className || node.tagName}`).not.toBe(
      "hidden",
    );
    node = node.parentElement;
  }
}

describe("week-board playback plan summary", () => {
  it("shows compact committed summary on Monday playback", () => {
    document.body.innerHTML = "";
    const sheet = mountWeekPlanSheet();
    document.body.append(sheet.root);
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    sheet.sync(state, "playback", { atMold: 3, atPack: 1 }, "week");

    expect(sheet.root.hidden).toBe(false);
    const compact = sheet.root.querySelector<HTMLElement>(".plan-committed-compact");
    expect(compact?.hidden).toBe(false);
    expect(sheet.root.querySelector<HTMLElement>(".plan-decisions")?.hidden).toBe(true);

    const make = sheet.root.querySelector<HTMLElement>(".plan-committed-cell .plan-committed-value");
    expect(make?.textContent).toMatch(/kits/);
    const crew = [...sheet.root.querySelectorAll<HTMLElement>(".plan-committed-value")].find(
      (el) => el.textContent?.includes("Mold"),
    );
    expect(crew?.textContent).toBe("3 Mold, 1 Pack");
    expectVisibleWithAncestors(make!);
    expectVisibleWithAncestors(crew!);
  });

  it("shows compact committed summary on a later-day playback", () => {
    document.body.innerHTML = "";
    const sheet = mountWeekPlanSheet();
    document.body.append(sheet.root);
    let state = createSim(7, "schedule-true");
    state = setPendingCrewAtMold(state, 3);
    state = advanceDay(state);
    sheet.sync(state, "playback", { atMold: 2, atPack: 2 }, "week");

    const values = [...sheet.root.querySelectorAll<HTMLElement>(".plan-committed-value")];
    expect(values.length).toBe(4);
    for (const value of values) {
      expect(value.textContent?.length).toBeGreaterThan(0);
      expectVisibleWithAncestors(value);
    }
    expect(values[3]?.textContent).toBe("2 Mold, 2 Pack");
  });
});