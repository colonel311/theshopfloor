import type { IndustryDef } from "../data/miniatures";

export interface KitQty {
  readonly wip: number;
  readonly finished: number;
}

export type KitInventory = Readonly<Record<string, KitQty>>;

export function emptyKitInventory(industry: IndustryDef): KitInventory {
  const inv: Record<string, KitQty> = {};
  for (const kit of industry.kits) {
    inv[kit.id] = { wip: 0, finished: 0 };
  }
  return inv;
}

export function kitInventoryFromLegacy(
  industry: IndustryDef,
  wipKits: number,
  finishedKits: number,
  primaryKitId: string,
): KitInventory {
  const base = emptyKitInventory(industry);
  const inv = { ...base };
  inv[primaryKitId] = { wip: wipKits, finished: finishedKits };
  return inv;
}

export function totalWipKits(inv: KitInventory): number {
  return Object.values(inv).reduce((sum, q) => sum + q.wip, 0);
}

export function totalFinishedKits(inv: KitInventory): number {
  return Object.values(inv).reduce((sum, q) => sum + q.finished, 0);
}

export function patchKitQty(
  inv: KitInventory,
  kitId: string,
  patch: Partial<KitQty>,
): KitInventory {
  const cur = inv[kitId] ?? { wip: 0, finished: 0 };
  return {
    ...inv,
    [kitId]: {
      wip: patch.wip ?? cur.wip,
      finished: patch.finished ?? cur.finished,
    },
  };
}