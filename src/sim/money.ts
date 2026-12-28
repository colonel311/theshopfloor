export function roundCents(value: number): number {
  return Math.round(value);
}

export function standardRawCents(grams: number, priceCentsPerKg: number): number {
  return roundCents((grams * priceCentsPerKg) / 1000);
}

export function laborCents(minutes: number, rateCentsPerHour: number): number {
  return roundCents((minutes * rateCentsPerHour) / 60);
}
