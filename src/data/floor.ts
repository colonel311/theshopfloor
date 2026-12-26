export type StationId = "mold" | "pack" | "ship";

export interface GridCell {
  readonly col: number;
  readonly row: number;
}

export interface StationDef {
  readonly id: StationId;
  readonly label: string;
  readonly cell: GridCell;
}

export interface BeltDef {
  readonly id: string;
  readonly from: StationId;
  readonly to: StationId;
}

export interface FloorLayout {
  readonly cols: number;
  readonly rows: number;
  readonly stations: readonly StationDef[];
  readonly belts: readonly BeltDef[];
}

export const floorLayout: FloorLayout = {
  cols: 5,
  rows: 9,
  stations: [
    { id: "mold", label: "Mold", cell: { col: 2, row: 1 } },
    { id: "pack", label: "Pack", cell: { col: 2, row: 4 } },
    { id: "ship", label: "Ship", cell: { col: 2, row: 7 } },
  ],
  belts: [
    { id: "mold-pack", from: "mold", to: "pack" },
    { id: "pack-ship", from: "pack", to: "ship" },
  ],
};
