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
  /** Pack pile anchor (playback), belt side in front of bench */
  readonly packPile: Point;
}

export type FloorLayoutMode = "default" | "playback-fill";

const PLAYBACK_CANVAS_PAD = 16;

const NORM = {
  resin: { x: 0.2, y: 0.1 },
  mold: { x: 0.46, y: 0.26 },
  pack: { x: 0.62, y: 0.48 },
  ship: { x: 0.44, y: 0.82 },
  scrap: { x: 0.12, y: 0.5 },
  warehouse: { x: 0.88, y: 0.52 },
  belt: [
    { x: 0.2, y: 0.17 },
    { x: 0.34, y: 0.17 },
    { x: 0.46, y: 0.17 },
    { x: 0.46, y: 0.22 },
    { x: 0.46, y: 0.33 },
    { x: 0.54, y: 0.33 },
    { x: 0.62, y: 0.42 },
    { x: 0.62, y: 0.54 },
    { x: 0.55, y: 0.62 },
    { x: 0.44, y: 0.7 },
    { x: 0.44, y: 0.76 },
  ],
} as const;

/** Minimum layout scale on a phone-sized playback canvas (guards against sprite collapse). */
export const PLAYBACK_MIN_STATION_SCALE = 18;

function buildNormPlaces(
  originX: number,
  originY: number,
  innerW: number,
  innerH: number,
  scale: number,
): FloorPlaces {
  const px = (nx: number, ny: number): Point => ({
    x: originX + nx * innerW,
    y: originY + ny * innerH,
  });
  const mold = px(NORM.mold.x, NORM.mold.y);
  const pack = px(NORM.pack.x, NORM.pack.y);
  const pressFrontY = mold.y + scale * 1.35 * 0.42;
  const packBenchFrontY = pack.y + scale * 1.25 * 0.38;

  return {
    scale,
    belt: NORM.belt.map((p) => px(p.x, p.y)),
    stations: {
      resin: { ...px(NORM.resin.x, NORM.resin.y), hitR: scale * 0.75 },
      mold: { ...mold, hitR: scale * 0.95 },
      pack: { ...pack, hitR: scale * 0.9 },
      ship: { ...px(NORM.ship.x, NORM.ship.y), hitR: scale * 0.85 },
      scrap: { ...px(NORM.scrap.x, NORM.scrap.y), hitR: scale * 0.65 },
      warehouse: { ...px(NORM.warehouse.x, NORM.warehouse.y), hitR: scale * 0.8 },
    },
    crewMold: { x: mold.x - scale * 0.55, y: pressFrontY },
    crewPack: { x: pack.x - scale * 0.42, y: packBenchFrontY },
    packPile: { x: pack.x - scale * 0.95, y: pack.y + scale * 0.14 },
  };
}

interface LayoutBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Pixel bounds for stations, belt, tags, crew, and max pack pile. */
export function placesLayoutBounds(places: FloorPlaces): LayoutBounds {
  const s = places.scale;
  const press = s * 1.35;
  const resinW = s * 1.35;
  const resinH = s * 1.75;
  const tagW = 52;
  const tagH = 14;
  const crewGap = Math.max(15, Math.min(22, s * 0.26)) * 0.82;
  const crewSize = Math.max(15, Math.min(22, s * 0.26));
  const pileSize = Math.max(10, s * 0.19);
  const pileCols = 8;
  const pileRows = 3;

  const mold = places.stations.mold;
  const pack = places.stations.pack;
  const resin = places.stations.resin;

  let minX = places.crewMold.x - 4;
  let maxX = places.crewMold.x + crewGap * 3 + crewSize;
  let minY = resin.y - resinH * 0.55 - tagH;
  let maxY = resin.y + s * 1.05 + tagH;

  minX = Math.min(minX, resin.x - resinW / 2 - 4, places.stations.scrap.x - tagW);
  maxX = Math.max(
    maxX,
    resin.x + resinW / 2 + 4,
    places.stations.warehouse.x + s * 0.65 + tagW,
    mold.x + press * 0.72 + tagW,
    pack.x + tagW,
    places.packPile.x + pileCols * pileSize * 0.52,
  );
  minY = Math.min(
    minY,
    mold.y - press * 0.65 - tagH,
    places.stations.scrap.y - s * 0.85 - tagH,
    places.stations.warehouse.y - s * 1.38 - tagH,
    places.packPile.y - pileRows * pileSize * 0.4,
  );
  maxY = Math.max(
    maxY,
    places.stations.ship.y + s * 1.15,
    places.crewMold.y + crewSize,
    places.crewPack.y + crewSize,
    places.packPile.y + pileSize,
  );

  for (const p of places.belt) {
    minX = Math.min(minX, p.x - s * 0.35);
    maxX = Math.max(maxX, p.x + s * 0.35);
    minY = Math.min(minY, p.y - s * 0.25);
    maxY = Math.max(maxY, p.y + s * 0.25);
  }

  return { minX, minY, maxX, maxY };
}

function translatePlaces(places: FloorPlaces, dx: number, dy: number): FloorPlaces {
  const tp = (p: Point): Point => ({ x: p.x + dx, y: p.y + dy });
  return {
    scale: places.scale,
    belt: places.belt.map(tp),
    stations: {
      resin: { ...tp(places.stations.resin), hitR: places.stations.resin.hitR },
      mold: { ...tp(places.stations.mold), hitR: places.stations.mold.hitR },
      pack: { ...tp(places.stations.pack), hitR: places.stations.pack.hitR },
      ship: { ...tp(places.stations.ship), hitR: places.stations.ship.hitR },
      scrap: { ...tp(places.stations.scrap), hitR: places.stations.scrap.hitR },
      warehouse: { ...tp(places.stations.warehouse), hitR: places.stations.warehouse.hitR },
    },
    crewMold: tp(places.crewMold),
    crewPack: tp(places.crewPack),
    packPile: tp(places.packPile),
  };
}

function uniformScalePlaces(places: FloorPlaces, factor: number, ax: number, ay: number): FloorPlaces {
  if (Math.abs(factor - 1) < 0.0001) {
    return places;
  }
  const map = (p: Point): Point => ({
    x: ax + (p.x - ax) * factor,
    y: ay + (p.y - ay) * factor,
  });
  const sc = places.scale * factor;
  return {
    scale: sc,
    belt: places.belt.map(map),
    stations: {
      resin: { ...map(places.stations.resin), hitR: sc * 0.75 },
      mold: { ...map(places.stations.mold), hitR: sc * 0.95 },
      pack: { ...map(places.stations.pack), hitR: sc * 0.9 },
      ship: { ...map(places.stations.ship), hitR: sc * 0.85 },
      scrap: { ...map(places.stations.scrap), hitR: sc * 0.65 },
      warehouse: { ...map(places.stations.warehouse), hitR: sc * 0.8 },
    },
    crewMold: map(places.crewMold),
    crewPack: map(places.crewPack),
    packPile: map(places.packPile),
  };
}

function buildPlaybackFillPlaces(width: number, height: number): FloorPlaces {
  const pad = PLAYBACK_CANVAS_PAD;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const baseScale = Math.min(innerW, innerH) * 0.15;
  let places = buildNormPlaces(pad, pad, innerW, innerH, baseScale);

  let bounds = placesLayoutBounds(places);
  let bw = Math.max(1, bounds.maxX - bounds.minX);
  let bh = Math.max(1, bounds.maxY - bounds.minY);
  let fit = Math.min(innerW / bw, innerH / bh);
  if (innerH > innerW * 1.02 && bh > 0) {
    const heightFit = innerH / bh;
    fit = Math.min(heightFit, innerW / bw);
  }
  fit *= 0.994;
  if (fit > 0.02) {
    places = uniformScalePlaces(places, fit, pad + innerW / 2, pad + innerH / 2);
    bounds = placesLayoutBounds(places);
    bw = bounds.maxX - bounds.minX;
    bh = bounds.maxY - bounds.minY;
  }

  let dx = pad + (innerW - bw) / 2 - bounds.minX;
  let dy = pad + (innerH - bh) / 2 - bounds.minY;
  places = translatePlaces(places, dx, dy);
  bounds = placesLayoutBounds(places);
  bw = bounds.maxX - bounds.minX;
  bh = bounds.maxY - bounds.minY;
  const margin = pad;
  const maxW = width - margin * 2;
  const maxH = height - margin * 2;
  const safety = Math.min(1, maxW / bw, maxH / bh) * 0.998;
  if (safety < 0.999) {
    places = uniformScalePlaces(places, safety, width / 2, height / 2);
    bounds = placesLayoutBounds(places);
    bw = bounds.maxX - bounds.minX;
    bh = bounds.maxY - bounds.minY;
    dx = margin + (maxW - bw) / 2 - bounds.minX;
    dy = margin + (maxH - bh) / 2 - bounds.minY;
    places = translatePlaces(places, dx, dy);
  }
  return places;
}

/** Normalized layout: one snaking belt Resin → Mold → Pack → Ship, stations fill the canvas. */
export function buildFloorPlaces(
  width: number,
  height: number,
  mode: FloorLayoutMode = "default",
): FloorPlaces {
  if (mode === "playback-fill") {
    return buildPlaybackFillPlaces(width, height);
  }

  const pad = Math.min(width, height) * 0.04;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const scale = Math.min(width, height) * 0.11;
  return buildNormPlaces(pad, pad, innerW, innerH, scale);
}

export function hitTestPlaces(places: FloorPlaces, x: number, y: number): FloorTarget | null {
  const crewR = places.scale * 0.35;
  if (dist(x, y, places.crewMold.x, places.crewMold.y) < crewR * 2.2) {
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