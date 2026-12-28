export const UNITS_PER_CENT = 100;

export function centsToUnits(cents: number): number {
  return cents * UNITS_PER_CENT;
}

export function unitsToCents(units: number): number {
  const cents = Math.round(units / UNITS_PER_CENT);
  return cents === 0 ? 0 : cents;
}

export function materialUnits(grams: number, priceCentsPerKg: number): number {
  return Math.round((grams * priceCentsPerKg * UNITS_PER_CENT) / 1000);
}

export function laborUnits(minutes: number, rateCentsPerHour: number): number {
  return Math.round((minutes * rateCentsPerHour * UNITS_PER_CENT) / 60);
}

export function roundUnitsFromCents(cents: number): number {
  return Math.round(cents * UNITS_PER_CENT);
}
