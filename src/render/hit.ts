import type { FloorLayout } from "../data/floor";
import { fitGridView } from "./layout";

export type FloorTarget =
  | "mold"
  | "pack"
  | "ship"
  | "scrap"
  | "resin"
  | "warehouse"
  | "worker-mold"
  | "worker-pack";

export function hitTestFloor(
  layout: FloorLayout,
  width: number,
  height: number,
  x: number,
  y: number,
): FloorTarget | null {
  const view = fitGridView(layout, width, height);
  const r = (col: number, row: number, pad: number) => {
    const cx = view.originX + (col + 0.5) * view.cell;
    const cy = view.originY + (row + 0.5) * view.cell;
    const half = view.cell * pad;
    return x >= cx - half && x <= cx + half && y >= cy - half && y <= cy + half;
  };
  if (r(0, 1, 0.45)) {
    return "resin";
  }
  if (r(0, 5, 0.45)) {
    return "scrap";
  }
  if (r(4, 7, 0.55)) {
    return "warehouse";
  }
  if (r(2, 1, 0.42)) {
    return "mold";
  }
  if (r(3, 1, 0.28)) {
    return "worker-mold";
  }
  if (r(2, 4, 0.42)) {
    return "pack";
  }
  if (r(3, 4, 0.28)) {
    return "worker-pack";
  }
  if (r(2, 7, 0.42)) {
    return "ship";
  }
  return null;
}