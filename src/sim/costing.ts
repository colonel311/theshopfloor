import type { IndustryDef, KitDef, MaterialDef } from "../data/miniatures";
import { asCents, asUnits, laborUnits, materialUnits, roundUnitsFromCents, type Units } from "./money";
import type { PeriodActuals } from "./types";

export interface StandardCostCard {
  readonly version: number;
  readonly kitId: string;
  readonly resinGrams: number;
  readonly laborMinutes: number;
  readonly machineMinutes: number;
  readonly materialUnits: Units;
  readonly laborUnits: Units;
  readonly variableOhUnits: Units;
  readonly fixedOhUnits: Units;
  readonly totalUnits: Units;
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
  const materialDef = industry.materials.find((item) => item.id === kit.bom[0]?.materialId);
  if (!materialDef) {
    throw new Error("Kit BOM is missing a material");
  }
  const material = materialUnits(resinGrams, materialDef.standardPriceCentsPerKg);
  const labor = laborUnits(laborMinutes, industry.standards.laborRateCentsPerHour);
  const variableOhUnits = laborUnits(laborMinutes, industry.standards.variableOhCentsPerLaborHour);
  const fixedOhUnits = roundUnitsFromCents(
    asCents(
      Math.round(
        industry.standards.monthlyFixedOhCents / industry.standards.monthlyNormalCapacityKits,
      ),
    ),
  );
  return {
    version: industry.standards.version,
    kitId,
    resinGrams,
    laborMinutes,
    machineMinutes,
    materialUnits: material,
    laborUnits: labor,
    variableOhUnits,
    fixedOhUnits,
    totalUnits: asUnits(material + labor + variableOhUnits + fixedOhUnits),
  };
}

export function rawInventoryUnits(industry: IndustryDef, resinGrams: number): Units {
  return materialUnits(resinGrams, industry.materials[0].standardPriceCentsPerKg);
}

export function accumulateStandardLabor(
  industry: IndustryDef,
  actuals: PeriodActuals,
  minutes: number,
): Pick<PeriodActuals, "laborAtStandardRateUnits" | "vohStandardOnActualUnits"> {
  return {
    laborAtStandardRateUnits: asUnits(
      actuals.laborAtStandardRateUnits + laborUnits(minutes, industry.standards.laborRateCentsPerHour),
    ),
    vohStandardOnActualUnits: asUnits(
      actuals.vohStandardOnActualUnits +
        laborUnits(minutes, industry.standards.variableOhCentsPerLaborHour),
    ),
  };
}
