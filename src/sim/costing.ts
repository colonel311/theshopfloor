import type { IndustryDef, KitDef } from "../data/miniatures";
import type { PeriodActuals, ProfitAndLoss, VarianceLine } from "./types";

export interface StandardCostCard {
  readonly version: number;
  readonly kitId: string;
  readonly resinGrams: number;
  readonly laborMinutes: number;
  readonly machineMinutes: number;
  readonly materialCents: number;
  readonly laborCents: number;
  readonly variableOhCents: number;
  readonly fixedOhCents: number;
  readonly totalCents: number;
}

export function kitById(industry: IndustryDef, kitId: string): KitDef {
  const kit = industry.kits.find((item) => item.id === kitId);
  if (!kit) {
    throw new Error(`Unknown kit ${kitId}`);
  }
  return kit;
}

export function resinGramsPerKit(kit: KitDef): number {
  return kit.bom.reduce((sum, line) => sum + line.grams, 0);
}

export function laborMinutesPerKit(kit: KitDef): number {
  return kit.routing.reduce((sum, step) => sum + step.laborMinutes, 0);
}

export function machineMinutesPerKit(kit: KitDef): number {
  return kit.routing.reduce((sum, step) => sum + step.machineMinutes, 0);
}

export function standardCostCard(industry: IndustryDef, kitId: string): StandardCostCard {
  const kit = kitById(industry, kitId);
  const resinGrams = resinGramsPerKit(kit);
  const laborMinutes = laborMinutesPerKit(kit);
  const machineMinutes = machineMinutesPerKit(kit);
  const material = industry.materials.find((item) => item.id === kit.bom[0]?.materialId);
  if (!material) {
    throw new Error("Kit BOM is missing a material");
  }
  const materialCents = Math.round((resinGrams * material.standardPriceCentsPerKg) / 1000);
  const laborCents = Math.round((laborMinutes * industry.standards.laborRateCentsPerHour) / 60);
  const variableOhCents = Math.round(
    (laborMinutes * industry.standards.variableOhCentsPerLaborHour) / 60,
  );
  const fixedOhCents = Math.round(
    industry.standards.monthlyFixedOhCents / industry.standards.monthlyNormalCapacityKits,
  );
  return {
    version: industry.standards.version,
    kitId,
    resinGrams,
    laborMinutes,
    machineMinutes,
    materialCents,
    laborCents,
    variableOhCents,
    fixedOhCents,
    totalCents: materialCents + laborCents + variableOhCents + fixedOhCents,
  };
}

export function inventoryValueCents(
  industry: IndustryDef,
  resinGrams: number,
  wipKits: number,
  finishedKits: number,
): number {
  const card = standardCostCard(industry, industry.kits[0].id);
  const raw = Math.round((resinGrams * industry.materials[0].standardPriceCentsPerKg) / 1000);
  return raw + wipKits * card.totalCents + finishedKits * card.totalCents;
}

export function computeVariances(industry: IndustryDef, actuals: PeriodActuals): VarianceLine[] {
  const card = standardCostCard(industry, industry.kits[0].id);
  const stdPrice = industry.materials[0].standardPriceCentsPerKg;
  const materialPrice = actuals.resinPurchaseCents - actuals.resinStandardReceiptCents;

  const stdIssueGrams = actuals.goodKits * card.resinGrams;
  const usageGrams = actuals.resinIssuedGrams - stdIssueGrams;
  const materialUsage = Math.round((usageGrams * stdPrice) / 1000);

  const actualLaborMinutes = actuals.laborMinutesRegular + actuals.laborMinutesOvertime;
  const regularCents = Math.round(
    (actuals.laborMinutesRegular * industry.standards.laborRateCentsPerHour) / 60,
  );
  const overtimeCents = Math.round(
    (actuals.laborMinutesOvertime * industry.standards.overtimeRateCentsPerHour) / 60,
  );
  const stdRateOnActual = Math.round(
    (actualLaborMinutes * industry.standards.laborRateCentsPerHour) / 60,
  );
  const laborRate = regularCents + overtimeCents - stdRateOnActual;

  const stdMinutesAllowed = actuals.goodKits * card.laborMinutes;
  const efficiencyMinutes =
    actualLaborMinutes + actuals.laborMinutesIdle + actuals.laborMinutesChangeover - stdMinutesAllowed;
  const laborEfficiency = Math.round(
    (efficiencyMinutes * industry.standards.laborRateCentsPerHour) / 60,
  );

  const vohStdOnActual = Math.round(
    ((actualLaborMinutes + actuals.laborMinutesIdle + actuals.laborMinutesChangeover) *
      industry.standards.variableOhCentsPerLaborHour) /
      60,
  );
  const variableOhSpending = actuals.variableOhCents - vohStdOnActual;
  const vohStdAllowed = Math.round(
    (stdMinutesAllowed * industry.standards.variableOhCentsPerLaborHour) / 60,
  );
  const variableOhEfficiency = vohStdOnActual - vohStdAllowed;

  const budgetedFixed = industry.standards.monthlyFixedOhCents;
  const fixedOhSpending = actuals.fixedOhCents - budgetedFixed;
  const absorbed = actuals.goodKits * card.fixedOhCents;
  const fixedOhVolume = budgetedFixed - absorbed;

  return [
    { id: "materialPrice", amountCents: materialPrice },
    { id: "materialUsage", amountCents: materialUsage },
    { id: "laborRate", amountCents: laborRate },
    { id: "laborEfficiency", amountCents: laborEfficiency },
    { id: "variableOhSpending", amountCents: variableOhSpending },
    { id: "variableOhEfficiency", amountCents: variableOhEfficiency },
    { id: "fixedOhSpending", amountCents: fixedOhSpending },
    { id: "fixedOhVolume", amountCents: fixedOhVolume },
  ];
}

export function buildPnl(
  industry: IndustryDef,
  actuals: PeriodActuals,
  variances: readonly VarianceLine[],
): ProfitAndLoss {
  const card = standardCostCard(industry, industry.kits[0].id);
  const cogsStandardCents = actuals.shippedKits * card.totalCents;
  const varianceTotalCents = variances.reduce((sum, line) => sum + line.amountCents, 0);
  const grossMarginCents = actuals.revenueCents - cogsStandardCents - varianceTotalCents;
  const operatingExpenseCents = industry.standards.monthlyRentCents;
  return {
    revenueCents: actuals.revenueCents,
    cogsStandardCents,
    variances,
    varianceTotalCents,
    grossMarginCents,
    operatingExpenseCents,
    operatingProfitCents: grossMarginCents - operatingExpenseCents,
    kitsSold: actuals.shippedKits,
    kitsMade: actuals.goodKits,
  };
}
