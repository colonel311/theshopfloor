export type ActorId =
  | "sales"
  | "purchasing"
  | "finance"
  | "maintenance"
  | "hr"
  | "customers"
  | "suppliers"
  | "board";

export type StationId = "mold" | "pack" | "ship";

export interface BomLine {
  readonly materialId: string;
  readonly grams: number;
}

export interface RoutingStep {
  readonly stationId: StationId;
  readonly laborMinutes: number;
  readonly machineMinutes: number;
}

export interface KitDef {
  readonly id: string;
  readonly name: string;
  readonly bom: readonly BomLine[];
  readonly routing: readonly RoutingStep[];
  readonly sellPriceCents: number;
}

export interface MaterialDef {
  readonly id: string;
  readonly name: string;
  readonly standardPriceCentsPerKg: number;
  readonly purchasePriceCentsPerKg?: number;
}

export interface StandardCostDef {
  readonly version: number;
  readonly laborRateCentsPerHour: number;
  readonly overtimeRateCentsPerHour: number;
  readonly variableOhCentsPerLaborHour: number;
  readonly monthlyFixedOhCents: number;
  readonly monthlyPreventiveOhCents: number;
  readonly monthlyNormalCapacityKits: number;
  readonly monthlyRentCents: number;
}

export interface CalendarDef {
  readonly weeksPerMonth: number;
  readonly daysPerWeek: number;
  readonly regularMinutesPerDay: number;
}

export interface TermsDef {
  readonly customerDays: number;
  readonly supplierDays: number;
}

export interface StartingDef {
  readonly cashCents: number;
  readonly resinGrams: number;
  readonly finishedKits: number;
  readonly wipKits: number;
}

export interface StarvationThresholds {
  readonly leanCashCents: number;
  readonly starvedCashCents: number;
  readonly leanFillRate: number;
  readonly starvedFillRate: number;
}

export interface IndustryDef {
  readonly id: string;
  readonly name: string;
  readonly kits: readonly KitDef[];
  readonly materials: readonly MaterialDef[];
  readonly standards: StandardCostDef;
  readonly calendar: CalendarDef;
  readonly terms: TermsDef;
  readonly starting: StartingDef;
  readonly crewHeadcount: number;
  readonly crewNames: readonly string[];
  readonly cycleMinutes: number;
  readonly changeoverMinutes: number;
  readonly baseScrapRate: number;
  readonly paceScrapPerTenth: number;
  readonly deferredScrapAdder: number;
  readonly monthScheduleKits: readonly number[];
  readonly supplierLeadDays: number;
  readonly safetyResinGrams: number;
  readonly starvation: StarvationThresholds;
}

export const miniaturesIndustry: IndustryDef = {
  id: "miniatures",
  name: "Miniatures",
  kits: [
    {
      id: "trooper",
      name: "Trooper",
      bom: [{ materialId: "resin", grams: 200 }],
      routing: [
        { stationId: "mold", laborMinutes: 8, machineMinutes: 4 },
        { stationId: "pack", laborMinutes: 4, machineMinutes: 0 },
      ],
      sellPriceCents: 3200,
    },
    {
      id: "captain",
      name: "Captain",
      bom: [{ materialId: "resin", grams: 280 }],
      routing: [
        { stationId: "mold", laborMinutes: 10, machineMinutes: 5 },
        { stationId: "pack", laborMinutes: 5, machineMinutes: 0 },
      ],
      sellPriceCents: 4800,
    },
  ],
  materials: [{ id: "resin", name: "Resin", standardPriceCentsPerKg: 400 }],
  standards: {
    version: 1,
    laborRateCentsPerHour: 2000,
    overtimeRateCentsPerHour: 3000,
    variableOhCentsPerLaborHour: 800,
    monthlyFixedOhCents: 800_000,
    monthlyPreventiveOhCents: 80_000,
    monthlyNormalCapacityKits: 2000,
    monthlyRentCents: 200_000,
  },
  calendar: {
    weeksPerMonth: 4,
    daysPerWeek: 5,
    regularMinutesPerDay: 480,
  },
  terms: {
    customerDays: 7,
    supplierDays: 7,
  },
  starting: {
    cashCents: 2_000_000,
    resinGrams: 500_000,
    finishedKits: 0,
    wipKits: 0,
  },
  crewHeadcount: 4,
  crewNames: ["Ada", "Ben", "Cho", "Dee"],
  cycleMinutes: 4,
  changeoverMinutes: 30,
  baseScrapRate: 0.03,
  paceScrapPerTenth: 0.01,
  deferredScrapAdder: 0.04,
  monthScheduleKits: [360, 420, 500, 450],
  supplierLeadDays: 2,
  safetyResinGrams: 120_000,
  starvation: {
    leanCashCents: 900_000,
    starvedCashCents: 400_000,
    leanFillRate: 0.7,
    starvedFillRate: 0.4,
  },
};
