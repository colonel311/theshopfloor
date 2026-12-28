export type PackagingResponseId = "dedicated-pack" | "outsource-pack" | "inline-pack";

export type SecondKitResponseId = "decline-premium" | "long-runs" | "short-batches";

export interface PackagingEventResponseDef {
  readonly id: PackagingResponseId;
  readonly label: string;
  readonly summary: string;
}

export interface SecondKitEventResponseDef {
  readonly id: SecondKitResponseId;
  readonly label: string;
  readonly summary: string;
}

export interface EventDef {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly actor: "customers" | "sales";
  readonly earliestWeekIndex: number;
  readonly plainHint: string;
  readonly responses: readonly PackagingEventResponseDef[];
}

export interface SecondKitEventDef extends Omit<EventDef, "responses"> {
  readonly responses: readonly SecondKitEventResponseDef[];
}

/** Month-1 curated event #1: fixed at week 3 start (weekIndex 2). */
export const retailerPackagingEvent: EventDef = {
  id: "retailer-packaging",
  title: "Retailer packaging",
  description:
    "A major retailer will only take kits in store-ready blister packs. Your pack bench must handle retail labeling and sealing, not just boxing.",
  actor: "customers",
  earliestWeekIndex: 2,
  plainHint:
    "A dedicated pack bench protects mold pace but only if pack stays staffed; outsourcing ships fast at a hidden per-kit cost.",
  responses: [
    {
      id: "dedicated-pack",
      label: "Dedicated pack bench",
      summary: "Focus crew on pack; mold runs thinner.",
    },
    {
      id: "outsource-pack",
      label: "Outsource retail kitting",
      summary: "Outside pack and seal; per-kit fee on the books.",
    },
    {
      id: "inline-pack",
      label: "Pack inline, slower pace",
      summary: "Same line, more pack minutes per kit.",
    },
  ],
};

/** Month-1 curated event #2: week 4 start (weekIndex 3). */
export const distributorSecondKitEvent: SecondKitEventDef = {
  id: "distributor-second-kit",
  title: "Second kit request",
  description:
    "A distributor will list your line only if you mold their captain kit alongside troopers. Switching molds eats machine time.",
  actor: "sales",
  earliestWeekIndex: 3,
  plainHint:
    "Long captain runs cut changeovers but pile captain stock; small alternating batches keep mix fresh but cost setup time on the press.",
  responses: [
    {
      id: "decline-premium",
      label: "Troopers only",
      summary: "Keep one kit; distributor ships less volume.",
    },
    {
      id: "long-runs",
      label: "Long captain batches",
      summary: "Run captains in big blocks before switching back.",
    },
    {
      id: "short-batches",
      label: "Short alternating batches",
      summary: "Swap kits often; more changeovers, tighter mix.",
    },
  ],
};

/** Outsource fee per kit packed (cents); no floor dollars shown. */
export const outsourcePackFeeCentsPerKit = 45;

/** Inline pack labor multiplier vs standard routing. */
export const inlinePackLaborMultiplier = 2;

/** Captain share of weekly ship target once the line runs two kits. */
export const distributorCaptainShipShare = 0.3;

export type MonthOneEventDef = EventDef | SecondKitEventDef;

export const monthOneEvents: readonly MonthOneEventDef[] = [
  retailerPackagingEvent,
  distributorSecondKitEvent,
];