import type { IndustryDef } from "../data/miniatures";

export interface KitQty {
  readonly wip: number;
  readonly finished: number;
  /** Customer returns awaiting rework vs scrap routing. */
  readonly returns: number;
  /** Kits actively in the rework loop. */
  readonly rework: number;
}

export type KitInventory = Readonly<Record<string, KitQty>>;

export function emptyKitInventory(industry: IndustryDef): KitInventory {
  const inv: Record<string, KitQty> = {};
  for (const kit of industry.kits) {
    inv[kit.id] = { wip: 0, finished: 0, returns: 0, rework: 0 };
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
  inv[primaryKitId] = { wip: wipKits, finished: finishedKits, returns: 0, rework: 0 };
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
  const cur = inv[kitId] ?? { wip: 0, finished: 0, returns: 0, rework: 0 };
  return {
    ...inv,
    [kitId]: {
      wip: patch.wip ?? cur.wip,
      finished: patch.finished ?? cur.finished,
      returns: patch.returns ?? cur.returns,
      rework: patch.rework ?? cur.rework,
    },
  };
}

export function totalReturnKits(inv: KitInventory): number {
  return Object.values(inv).reduce((sum, q) => sum + q.returns, 0);
}

export function totalReworkKits(inv: KitInventory): number {
  return Object.values(inv).reduce((sum, q) => sum + q.rework, 0);
}