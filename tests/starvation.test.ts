import { describe, expect, it } from "vitest";
import { deriveStarvation, miniaturesIndustry, projectFloor, simulateMonth } from "../src/sim";

describe("silent starvation and zoom views", () => {
  it("derives physical constraints from cash without exposing dollars on the floor view", () => {
    const healthy = deriveStarvation(miniaturesIndustry, 2_000_000);
    const starved = deriveStarvation(miniaturesIndustry, 100_000);
    expect(healthy.overtimeAllowed).toBe(true);
    expect(starved.overtimeAllowed).toBe(false);
    expect(starved.deliveryFillRate).toBeLessThan(1);
    expect(starved.maintenanceDeferred).toBe(true);

    const month = simulateMonth(3, "schedule-true");
    const floor = projectFloor(month);
    expect(floor).not.toHaveProperty("cashCents");
    expect(JSON.stringify(floor)).not.toMatch(/cash|profit|revenue|dollar/i);
  });

  it("traces a short or scheduled delivery back to a finance decision", () => {
    const month = simulateMonth(3, "schedule-true");
    const finance = month.log.find((event) => event.actor === "finance" && event.kind === "cash-guardrail");
    const purchasing = month.log.find((event) => event.actor === "purchasing");
    expect(finance).toBeDefined();
    expect(purchasing?.causeId).toBe(finance?.id);
    const symptom = month.log.find(
      (event) => event.kind === "delivery-scheduled" || event.kind === "short-delivery-scheduled",
    );
    expect(symptom?.causeId).toBeTruthy();
  });
});
