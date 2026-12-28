export type PackagingResponseId = "dedicated-pack" | "outsource-pack" | "inline-pack";

export interface EventResponseDef {
  readonly id: PackagingResponseId;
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
  readonly responses: readonly EventResponseDef[];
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

/** Outsource fee per kit packed (cents); no floor dollars shown. */
export const outsourcePackFeeCentsPerKit = 45;

/** Inline pack labor multiplier vs standard routing. */
export const inlinePackLaborMultiplier = 2;

export const monthOneEvents: readonly EventDef[] = [retailerPackagingEvent];