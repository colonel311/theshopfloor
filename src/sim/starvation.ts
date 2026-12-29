import type { IndustryDef } from "../data/miniatures";
import type { StarvationConstraints } from "./types";

export function deriveStarvation(industry: IndustryDef, cashCents: number): StarvationConstraints {
  const { leanCashCents, starvedCashCents, leanFillRate, starvedFillRate } = industry.starvation;
  if (cashCents <= starvedCashCents) {
    return {
      level: "starved",
      deliveryFillRate: starvedFillRate,
      overtimeAllowed: false,
      maintenanceDeferred: true,
      scrapAdder: industry.deferredScrapAdder,
      systemsBlocked: true,
    };
  }
  if (cashCents <= leanCashCents) {
    return {
      level: "lean",
      deliveryFillRate: leanFillRate,
      overtimeAllowed: true,
      maintenanceDeferred: false,
      scrapAdder: 0,
      systemsBlocked: true,
    };
  }
  return {
    level: "healthy",
    deliveryFillRate: 1,
    overtimeAllowed: true,
    maintenanceDeferred: false,
    scrapAdder: 0,
    systemsBlocked: false,
  };
}
