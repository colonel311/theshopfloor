export type FloorTarget =
  | "mold"
  | "pack"
  | "ship"
  | "scrap"
  | "resin"
  | "warehouse"
  | "worker-mold"
  | "worker-pack";

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface FloorPlaces {
  readonly scale: number;
  readonly belt: readonly Point[];
  readonly stations: Record<
    Exclude<FloorTarget, "worker-mold" | "worker-pack">,
    Point & { readonly hitR: number }
  >;
  readonly crewMold: Point;
  readonly crewPack: Point;
}

export type FloorLayoutMode = "default" | "playback-fill";

const LAYOUT_X0 = 0.12;
const LAYOUT_X1 = 0.88;
const LAYOUT_Y0 = 0.1;
const LAYOUT_Y1 = 0.82;

/** Normalized layout: one snaking belt Resin → Mold → Pack → Ship, stations fill the canvas. */
export function buildFloorPlaces(
  width: number,
  height: number,
  mode: FloorLayoutMode = "default",
): FloorPlaces {
  const fill = mode === "playback-fill";
  const pad = Math.min(width, height) * (fill ? 0.02 : 0.04);
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const px = (nx: number, ny: number): Point => {
    if (fill) {
      const tx = (nx - LAYOUT_X0) / (LAYOUT_X1 - LAYOUT_X0);
      const ty = (ny - LAYOUT_Y0) / (LAYOUT_Y1 - LAYOUT_Y0);
      return {
        x: pad + (0.05 + tx * 0.9) * innerW,
        y: pad + (0.03 + ty * 0.94) * innerH,
      };
    }
    return { x: pad + nx * innerW, y: pad + ny * innerH };
  };
  const scale = fill
    ? Math.min(innerW / 4.6, innerH / 6.4) * 0.96
    : Math.min(width, height) * 0.11;

  const resin = px(0.2, 0.1);
  const mold = px(0.46, 0.26);
  const pack = px(0.62, 0.48);
  const ship = px(0.44, 0.82);
  const scrap = px(0.12, 0.5);
  const warehouse = px(0.88, 0.52);

  const belt: Point[] = [
    px(0.2, 0.17),
    px(0.34, 0.17),
    px(0.46, 0.17),
    px(0.46, 0.22),
    px(0.46, 0.33),
    px(0.54, 0.33),
    px(0.62, 0.42),
    px(0.62, 0.54),
    px(0.55, 0.62),
    px(0.44, 0.7),
    px(0.44, 0.76),
  ];

  const crewMold = { x: mold.x - scale * 0.82, y: mold.y + scale * 0.42 };
  const crewPack = { x: pack.x - scale * 0.95, y: pack.y + scale * 0.32 };

  return {
    scale,
    belt,
    stations: {
      resin: { ...resin, hitR: scale * 0.75 },
      mold: { ...mold, hitR: scale * 0.95 },
      pack: { ...pack, hitR: scale * 0.9 },
      ship: { ...ship, hitR: scale * 0.85 },
      scrap: { ...scrap, hitR: scale * 0.65 },
      warehouse: { ...warehouse, hitR: scale * 0.8 },
    },
    crewMold,
    crewPack,
  };
}

export function hitTestPlaces(places: FloorPlaces, x: number, y: number): FloorTarget | null {
  const crewR = places.scale * 0.35;
  if (dist(x, y, places.crewMold.x, places.crewMold.y) < crewR * 1.4) {
    return "worker-mold";
  }
  if (dist(x, y, places.crewPack.x, places.crewPack.y) < crewR * 1.4) {
    return "worker-pack";
  }
  const order: Exclude<FloorTarget, "worker-mold" | "worker-pack">[] = [
    "mold",
    "pack",
    "ship",
    "resin",
    "scrap",
    "warehouse",
  ];
  for (const id of order) {
    const s = places.stations[id];
    if (dist(x, y, s.x, s.y) < s.hitR) {
      return id;
    }
  }
  return null;
}

export function anchorForTarget(places: FloorPlaces, target: FloorTarget): Point {
  if (target === "worker-mold") {
    return places.crewMold;
  }
  if (target === "worker-pack") {
    return places.crewPack;
  }
  return places.stations[target];
}

function dist(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x1 - x2, y1 - y2);
}

export function pathLength(path: readonly Point[]): number {
  let len = 0;
  for (let i = 1; i < path.length; i += 1) {
    len += Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.y - path[i - 1]!.y);
  }
  return len;
}

export function pointOnPath(
  path: readonly Point[],
  distance: number,
): { point: Point; angle: number } {
  let remaining = distance;
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (seg <= 0) {
      continue;
    }
    if (remaining <= seg) {
      const t = remaining / seg;
      return {
        point: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t },
        angle: Math.atan2(b.y - a.y, b.x - a.x),
      };
    }
    remaining -= seg;
  }
  const last = path[path.length - 1]!;
  const prev = path[path.length - 2] ?? last;
  return {
    point: last,
    angle: Math.atan2(last.y - prev.y, last.x - prev.x),
  };
}