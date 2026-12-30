export type PackagingResponseId = "dedicated-pack" | "outsource-pack" | "inline-pack";

export type SecondKitResponseId = "decline-premium" | "long-runs" | "short-batches";

export type QualityReturnsResponseId = "rework-loop" | "scrap-fast" | "slow-inspect";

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

export interface QualityReturnsEventResponseDef {
  readonly id: QualityReturnsResponseId;
  readonly label: string;
  readonly summary: string;
}

export interface QualityReturnsEventDef extends Omit<EventDef, "actor" | "responses"> {
  readonly actor: "customers";
  readonly responses: readonly QualityReturnsEventResponseDef[];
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
      summary: "Pack on the molding line; the press runs slower while boxes get sealed.",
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
export const outsourcePackFeeCentsPerKit = 58;

/** Inline pack labor multiplier vs standard routing. */
export const inlinePackLaborMultiplier = 1.4;

/** Mold minutes scale while packing on the shared line (slow-burn throughput cost). */
export const inlinePackMoldCapacityMultiplier = 0.92;

/** Mold labor minutes scale on the shared line (hand packing steals press attention). */
export const inlinePackMoldLaborMultiplier = 1.06;

/** Extra scrap probability while troopers are packed on the molding line. */
export const inlinePackScrapRateAdder = 0.008;

/** Dedicated retail bench: pack minutes per kit (faster sealing than floor boxing). */
export const dedicatedPackBenchMinutesPerKit: Readonly<Record<"trooper" | "captain", number>> = {
  trooper: 2,
  captain: 3,
};

/** Default mold crew count staged on the week plan when a packaging response is picked. */
export const packagingResponseDefaultCrewAtMold: Readonly<
  Record<PackagingResponseId, number | null>
> = {
  "dedicated-pack": 3,
  "outsource-pack": null,
  "inline-pack": 3,
};

/** Captain share of weekly ship target once the line runs two kits. */
export const distributorCaptainShipShare = 0.3;

/** Month-1 curated event #3: week 4 start (weekIndex 3), with second kit. */
export const qualityReturnsCrisisEvent: QualityReturnsEventDef = {
  id: "quality-returns-crisis",
  title: "Quality returns",
  description:
    "Stores are sending kits back with bad limbs and weak joints. You need a visible path for rework or scrap before those boxes ship again.",
  actor: "customers",
  earliestWeekIndex: 3,
  plainHint:
    "Rework saves material but needs bench time; scrapping clears the pile fast but wastes standard cost; slow inspection cuts how many come back.",
  responses: [
    {
      id: "rework-loop",
      label: "Rework loop first",
      summary: "Send most returns through rework before shipping again.",
    },
    {
      id: "scrap-fast",
      label: "Scrap defects fast",
      summary: "Scrap most returns; small rework bench only.",
    },
    {
      id: "slow-inspect",
      label: "Slow inspection",
      summary: "Inspect carefully; fewer kits come back, queue grows slower.",
    },
  ],
};

/** Share of queued returns routed to rework vs scrap before applying player bias. */
export const qualityReturnsBaseReworkShare: Readonly<Record<QualityReturnsResponseId, number>> = {
  "rework-loop": 0.78,
  "scrap-fast": 0.22,
  "slow-inspect": 0.55,
};

/** Multiplier on return rate vs shipped kits (tuning). */
export const qualityReturnsRateMultiplier: Readonly<Record<QualityReturnsResponseId, number>> = {
  "rework-loop": 1,
  "scrap-fast": 1.12,
  "slow-inspect": 0.82,
};

/** Fraction of shipped kits that return once the crisis response is active (troopers). */
export const qualityReturnRateFromShip = 0.035;

/** Extra pack-bench minutes per kit in the rework loop. */
export const qualityReworkMinutesPerKit = 14;

/** Max kits cleared from rework per production day. */
export const qualityReworkCapacityPerDay = 36;

export type MonthOneEventDef = EventDef | SecondKitEventDef | QualityReturnsEventDef;

export const monthOneEvents: readonly MonthOneEventDef[] = [
  retailerPackagingEvent,
  distributorSecondKitEvent,
  qualityReturnsCrisisEvent,
];