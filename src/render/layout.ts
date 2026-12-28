import type { FloorLayout } from "../data/floor";

export interface GridView {
  readonly originX: number;
  readonly originY: number;
  readonly cell: number;
}

export function fitGridView(layout: FloorLayout, width: number, height: number): GridView {
  const pad = Math.max(6, Math.min(width, height) * 0.03);
  const cell = Math.min((width - pad * 2) / layout.cols, (height - pad * 2) / layout.rows);
  const gridW = cell * layout.cols;
  const gridH = cell * layout.rows;
  return {
    originX: (width - gridW) / 2,
    originY: (height - gridH) / 2,
    cell,
  };
}