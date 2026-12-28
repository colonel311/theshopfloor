declare const centsBrand: unique symbol;
declare const unitsBrand: unique symbol;

export type Cents = number & { readonly [centsBrand]: "cents" };
export type Units = number & { readonly [unitsBrand]: "units" };

export const UNITS_PER_CENT = 100;

export function asCents(value: number): Cents {
  return value as Cents;
}

export function asUnits(value: number): Units {
  return value as Units;
}

export function centsToUnits(cents: Cents): Units {
  return asUnits(cents * UNITS_PER_CENT);
}

export function unitsToCents(units: Units): Cents {
  const cents = Math.round(units / UNITS_PER_CENT);
  return asCents(cents === 0 ? 0 : cents);
}

export function addCents(left: Cents, right: Cents): Cents {
  return asCents(left + right);
}

export function subCents(left: Cents, right: Cents): Cents {
  return asCents(left - right);
}

export function addUnits(left: Units, right: Units): Units {
  return asUnits(left + right);
}

export function subUnits(left: Units, right: Units): Units {
  return asUnits(left - right);
}

export function negateUnits(units: Units): Units {
  return asUnits(-units);
}

export function scaleUnits(units: Units, factor: number): Units {
  return asUnits(units * factor);
}

export function materialUnits(grams: number, priceCentsPerKg: number): Units {
  return asUnits(Math.round((grams * priceCentsPerKg * UNITS_PER_CENT) / 1000));
}

export function laborUnits(minutes: number, rateCentsPerHour: number): Units {
  return asUnits(Math.round((minutes * rateCentsPerHour * UNITS_PER_CENT) / 60));
}

export function roundUnitsFromCents(cents: Cents): Units {
  return asUnits(Math.round(cents * UNITS_PER_CENT));
}