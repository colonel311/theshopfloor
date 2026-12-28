import type { IndustryDef, KitDef, MaterialDef } from "../data/miniatures";
import { laborCents, roundCents, standardRawCents } from "./money";
import type { PeriodActuals } from "./types";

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

export function purchasePriceCentsPerKg(material: MaterialDef): number {
  return material.purchasePriceCentsPerKg ?? material.standardPriceCentsPerKg;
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
  const materialCents = standardRawCents(resinGrams, material.standardPriceCentsPerKg);
  const labor = laborCents(laborMinutes, industry.standards.laborRateCentsPerHour);
  const variableOhCents = laborCents(laborMinutes, industry.standards.variableOhCentsPerLaborHour);
  const fixedOhCents = roundCents(
    industry.standards.monthlyFixedOhCents / industry.standards.monthlyNormalCapacityKits,
  );
  return {
    version: industry.standards.version,
    kitId,
    resinGrams,
    laborMinutes,
    machineMinutes,
    materialCents,
    laborCents: labor,
    variableOhCents,
    fixedOhCents,
    totalCents: materialCents + labor + variableOhCents + fixedOhCents,
  };
}

export function rawInventoryCents(industry: IndustryDef, resinGrams: number): number {
  return standardRawCents(resinGrams, industry.materials[0].standardPriceCentsPerKg);
}

export function accumulateStandardLabor(
  industry: IndustryDef,
  actuals: PeriodActuals,
  minutes: number,
): Pick<PeriodActuals, "laborAtStandardRateCents" | "vohStandardOnActualCents"> {
  return {
    laborAtStandardRateCents:
      actuals.laborAtStandardRateCents + laborCents(minutes, industry.standards.laborRateCentsPerHour),
    vohStandardOnActualCents:
      actuals.vohStandardOnActualCents +
      laborCents(minutes, industry.standards.variableOhCentsPerLaborHour),
  };
}
