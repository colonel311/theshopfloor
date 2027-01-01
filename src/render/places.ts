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

const LAYOUT_X0 = 0.12;
const LAYOUT_X1 = 0.88;
const LAYOUT_Y0 = 0.1;
const LAYOUT_Y1 = 0.82;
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

function normToContent(nx: number, ny: number, innerW: number, innerH: number): Point {
  const tx = (nx - LAYOUT_X0) / (LAYOUT_X1 - LAYOUT_X0);
  const ty = (ny - LAYOUT_Y0) / (LAYOUT_Y1 - LAYOUT_Y0);
  return {
    x: innerW * 0.05 + tx * innerW * 0.9,
    y: innerH * 0.04 + ty * innerH * 0.92,
  };
}

interface RawLayout {
  readonly scale: number;
  readonly innerW: number;
  readonly innerH: number;
  readonly resin: Point;
  readonly mold: Point;
  readonly pack: Point;
  readonly ship: Point;
  readonly scrap: Point;
  readonly warehouse: Point;
  readonly belt: readonly Point[];
  readonly crewMold: Point;
  readonly crewPack: Point;
  readonly packPile: Point;
}

function buildRawLayout(innerW: number, innerH: number, scale: number): RawLayout {
  const resin = normToContent(NORM.resin.x, NORM.resin.y, innerW, innerH);
  const mold = normToContent(NORM.mold.x, NORM.mold.y, innerW, innerH);
  const pack = normToContent(NORM.pack.x, NORM.pack.y, innerW, innerH);
  const ship = normToContent(NORM.ship.x, NORM.ship.y, innerW, innerH);
  const scrap = normToContent(NORM.scrap.x, NORM.scrap.y, innerW, innerH);
  const warehouse = normToContent(NORM.warehouse.x, NORM.warehouse.y, innerW, innerH);
  const belt = NORM.belt.map((p) => normToContent(p.x, p.y, innerW, innerH));

  return {
    scale,
    innerW,
    innerH,
    resin,
    mold,
    pack,
    ship,
    scrap,
    warehouse,
    belt,
    crewMold: { x: mold.x - scale * 0.62, y: mold.y + scale * 0.42 },
    crewPack: { x: pack.x + scale * 0.62, y: pack.y + scale * 0.22 },
    packPile: { x: pack.x - scale * 0.95, y: pack.y + scale * 0.08 },
  };
}

/** Loose bounds for stations, labels, crew, and max pile/warehouse silhouette. */
export function playbackLayoutBounds(raw: RawLayout): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  const s = raw.scale;
  const press = s * 1.35;
  const resinW = s * 1.35;
  const resinH = s * 1.75;
  const tagW = 54;
  const tagH = 14;
  const crewGap = s * 0.26 * 0.82;
  const crewSize = s * 0.26;
  const pileSize = s * 0.17;
  const pileCols = 5;
  const pileRows = 5;

  let minX = raw.crewMold.x - crewSize * 0.5;
  let maxX = raw.crewMold.x + crewGap * 3 + crewSize;
  let minY = raw.resin.y - resinH * 0.55 - tagH;
  let maxY = raw.resin.y + s * 1.05 + tagH;

  minX = Math.min(minX, raw.resin.x - resinW / 2 - 4);
  maxX = Math.max(maxX, raw.resin.x + resinW / 2 + 4);
  minX = Math.min(minX, raw.scrap.x - tagW, raw.packPile.x - pileSize);
  maxX = Math.max(
    maxX,
    raw.warehouse.x + s * 0.65 + tagW,
    raw.mold.x + press * 0.72 + tagW,
    raw.pack.x + tagW,
    raw.packPile.x + pileCols * pileSize * 0.52,
  );
  minY = Math.min(
    minY,
    raw.mold.y - press * 0.65 - tagH,
    raw.scrap.y - s * 0.85 - tagH,
    raw.warehouse.y - s * 1.38 - tagH,
    raw.packPile.y - pileRows * pileSize * 0.4,
  );
  maxY = Math.max(
    maxY,
    raw.ship.y + s * 1.15,
    raw.scrap.y + s * 0.5,
    raw.warehouse.y + s * 1.2,
    raw.crewMold.y + crewSize,
    raw.crewPack.y + crewSize,
    raw.packPile.y + pileSize,
  );

  for (const p of raw.belt) {
    minX = Math.min(minX, p.x - s * 0.35);
    maxX = Math.max(maxX, p.x + s * 0.35);
    minY = Math.min(minY, p.y - s * 0.25);
    maxY = Math.max(maxY, p.y + s * 0.25);
  }

  const pad = 6;
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

function translateRaw(raw: RawLayout, dx: number, dy: number): RawLayout {
  const tp = (p: Point): Point => ({ x: p.x + dx, y: p.y + dy });
  return {
    ...raw,
    resin: tp(raw.resin),
    mold: tp(raw.mold),
    pack: tp(raw.pack),
    ship: tp(raw.ship),
    scrap: tp(raw.scrap),
    warehouse: tp(raw.warehouse),
    belt: raw.belt.map(tp),
    crewMold: tp(raw.crewMold),
    crewPack: tp(raw.crewPack),
    packPile: tp(raw.packPile),
  };
}

function rawToPlaces(raw: RawLayout): FloorPlaces {
  const s = raw.scale;
  return {
    scale: s,
    belt: raw.belt,
    stations: {
      resin: { ...raw.resin, hitR: s * 0.75 },
      mold: { ...raw.mold, hitR: s * 0.95 },
      pack: { ...raw.pack, hitR: s * 0.9 },
      ship: { ...raw.ship, hitR: s * 0.85 },
      scrap: { ...raw.scrap, hitR: s * 0.65 },
      warehouse: { ...raw.warehouse, hitR: s * 0.8 },
    },
    crewMold: raw.crewMold,
    crewPack: raw.crewPack,
    packPile: raw.packPile,
  };
}

function buildPlaybackFillPlaces(width: number, height: number): FloorPlaces {
  const availW = width - PLAYBACK_CANVAS_PAD * 2;
  const availH = height - PLAYBACK_CANVAS_PAD * 2;

  let scale = Math.min(availW / 4.8, availH / 6.6);
  let raw = buildRawLayout(availW, availH, scale);

  for (let i = 0; i < 14; i += 1) {
    const b = playbackLayoutBounds(raw);
    const bw = Math.max(1, b.maxX - b.minX);
    const bh = Math.max(1, b.maxY - b.minY);
    const fit = Math.min(availW / bw, availH / bh);
    const nextScale = scale * fit * 0.988;
    if (Math.abs(nextScale - scale) < 0.02) {
      scale = nextScale;
      raw = buildRawLayout(availW, availH, scale);
      break;
    }
    scale = nextScale;
    raw = buildRawLayout(availW, availH, scale);
  }

  const b = playbackLayoutBounds(raw);
  const bw = b.maxX - b.minX;
  const bh = b.maxY - b.minY;
  const dx = PLAYBACK_CANVAS_PAD + (width - PLAYBACK_CANVAS_PAD * 2 - bw) / 2 - b.minX;
  const dy = PLAYBACK_CANVAS_PAD + (height - PLAYBACK_CANVAS_PAD * 2 - bh) / 2 - b.minY;
  return rawToPlaces(translateRaw(raw, dx, dy));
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
  const px = (nx: number, ny: number): Point => ({
    x: pad + nx * innerW,
    y: pad + ny * innerH,
  });
  const mold = px(NORM.mold.x, NORM.mold.y);
  const pack = px(NORM.pack.x, NORM.pack.y);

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
    crewMold: { x: mold.x - scale * 0.62, y: mold.y + scale * 0.42 },
    crewPack: { x: pack.x + scale * 0.62, y: pack.y + scale * 0.22 },
    packPile: { x: pack.x - scale * 0.95, y: pack.y + scale * 0.08 },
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