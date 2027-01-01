import { drawFlowKits } from "./flowKits";
import type { HourTickStatus } from "../sim/dayTimeline";
import { stationTagIsBottleneck, type FloorRenderModel } from "./model";
import {
  buildFloorPlaces,
  pathLength,
  pointOnPath,
  type FloorLayoutMode,
  type FloorPlaces,
} from "./places";

const BG = "#07110B";
const PHOSPHOR = "#E6FAEC";
const MUTED = "#8AC49D";
const HAIR = "#1C3E2A";
const GREEN = "#34E87A";
const SLATE = "#2D6E46";
const DARK = "#0A1810";
const AMBER = "#F5B33B";
const RED = "#F26B5B";
const TAG_FONT = '"Share Tech Mono", monospace';

const DEFAULT_MODEL: FloorRenderModel = {
  beltSpeed: 1,
  moldQueue: 0,
  packQueue: 0,
  shipStack: 0,
  scrapCount: 0,
  reworkCount: 0,
  returnsCount: 0,
  resinHopperFill: 0.5,
  warehouseFill: 0,
  wear: 0,
  crewAtMold: 2,
  crewAtPack: 2,
  downtimeFlash: false,
  moldBeltFactor: 1,
  resinForcedEmpty: false,
};

export function drawFloor(
  ctx: CanvasRenderingContext2D,
  _layout: unknown,
  width: number,
  height: number,
  timeMs: number,
  model: FloorRenderModel = DEFAULT_MODEL,
  overtimeDim = 0,
  layoutMode: FloorLayoutMode = "default",
): void {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, width, height);

  const places = buildFloorPlaces(width, height, layoutMode);
  drawBeltPath(ctx, places, timeMs, model);
  drawResinHopper(ctx, places, model);
  drawMoldPress(ctx, places, model);
  drawPackBench(ctx, places, model);
  drawShipDock(ctx, places, model);
  drawScrapBin(ctx, places, model);
  drawWarehouseRack(ctx, places, model);
  drawFlowKits(ctx, places, model, timeMs);
  drawQueues(ctx, places, model);
  drawStationLights(ctx, places, model);
  drawCrew(ctx, places, model, timeMs);
  if (overtimeDim > 0) {
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${overtimeDim})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
  drawTags(ctx, places, model, width, height);
}

function drawBeltPath(
  ctx: CanvasRenderingContext2D,
  places: FloorPlaces,
  timeMs: number,
  model: FloorRenderModel,
): void {
  const path = places.belt;
  const beltW = places.scale * 0.38;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = SLATE;
  ctx.lineWidth = beltW;
  ctx.beginPath();
  ctx.moveTo(path[0]!.x, path[0]!.y);
  for (let i = 1; i < path.length; i += 1) {
    ctx.lineTo(path[i]!.x, path[i]!.y);
  }
  ctx.stroke();

  ctx.strokeStyle = GREEN;
  ctx.lineWidth = Math.max(2, beltW * 0.12);
  ctx.globalAlpha = 0.55;
  ctx.stroke();
  ctx.globalAlpha = 1;

  const len = pathLength(path);
  const tread = places.scale * 0.55;
  const offset = ((timeMs / (16 / model.beltSpeed)) % tread) + tread;
  for (let d = -tread + offset; d < len; d += tread) {
    const { point, angle } = pointOnPath(path, Math.max(0, d));
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(angle);
    ctx.strokeStyle = GREEN;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-beltW * 0.35, -beltW * 0.35);
    ctx.lineTo(beltW * 0.35, beltW * 0.35);
    ctx.stroke();
    ctx.restore();
  }

  const kitSpacing = places.scale * 1.15;
  const speed = 28 / Math.max(0.5, model.beltSpeed);
  const travel = ((timeMs / speed) % kitSpacing) + kitSpacing;
  for (let d = travel; d < len - places.scale * 0.3; d += kitSpacing) {
    const { point, angle } = pointOnPath(path, d);
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(angle);
    drawKitOnBelt(ctx, places.scale * 0.22);
    ctx.restore();
  }
}

function drawKitOnBelt(ctx: CanvasRenderingContext2D, size: number): void {
  const side = size * 0.62;
  ctx.fillStyle = AMBER;
  ctx.fillRect(-side / 2, -side / 2, side, side);
  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 1;
  ctx.strokeRect(-side / 2, -side / 2, side, side);
}

function isoBlock(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  d: number,
  h: number,
  top: string,
  left: string,
  right: string,
): void {
  const hw = w / 2;
  const hd = d / 2;
  ctx.fillStyle = left;
  ctx.beginPath();
  ctx.moveTo(cx - hw, cy);
  ctx.lineTo(cx, cy + hd);
  ctx.lineTo(cx, cy + hd - h);
  ctx.lineTo(cx - hw, cy - h);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = right;
  ctx.beginPath();
  ctx.moveTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hd);
  ctx.lineTo(cx, cy + hd - h);
  ctx.lineTo(cx + hw, cy - h);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = top;
  ctx.beginPath();
  ctx.moveTo(cx, cy - hd - h);
  ctx.lineTo(cx + hw, cy - h);
  ctx.lineTo(cx, cy + hd - h);
  ctx.lineTo(cx - hw, cy - h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawResinHopper(ctx: CanvasRenderingContext2D, places: FloorPlaces, model: FloorRenderModel): void {
  const { x, y } = places.stations.resin;
  const s = places.scale;
  const w = s * 1.35;
  const h = s * 1.75;
  ctx.fillStyle = DARK;
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 1;
  roundRect(ctx, x - w / 2, y - h * 0.35, w, h, 5);
  ctx.fill();
  ctx.stroke();
  const fillH = (h - 12) * model.resinHopperFill;
  ctx.fillStyle = AMBER;
  ctx.globalAlpha = 0.85;
  ctx.fillRect(x - w / 2 + 6, y - h * 0.35 + h - 8 - fillH, w - 12, fillH);
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.42, y - h * 0.38);
  ctx.lineTo(x + w * 0.42, y - h * 0.38);
  ctx.lineTo(x + w * 0.28, y - h * 0.55);
  ctx.lineTo(x - w * 0.28, y - h * 0.55);
  ctx.closePath();
  ctx.fillStyle = SLATE;
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = GREEN;
  ctx.beginPath();
  ctx.arc(x, y - h * 0.35 + h - 4, s * 0.14, 0, Math.PI * 2);
  ctx.fill();
}

function drawMoldPress(ctx: CanvasRenderingContext2D, places: FloorPlaces, model: FloorRenderModel): void {
  const { x, y } = places.stations.mold;
  const s = places.scale * 1.35;
  isoBlock(ctx, x, y, s * 1.15, s * 0.85, s * 0.55, SLATE, DARK, "#163322");
  ctx.fillStyle = GREEN;
  ctx.globalAlpha = 0.4;
  ctx.fillRect(x - s * 0.2, y - s * 0.55, s * 0.4, s * 0.18);
  ctx.globalAlpha = 1;
  if (model.wear > 0.4) {
    ctx.fillStyle = model.downtimeFlash ? RED : AMBER;
    ctx.globalAlpha = 0.28;
    roundRect(ctx, x - s * 0.5, y - s * 0.65, s, s * 0.75, 6);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawPackBench(ctx: CanvasRenderingContext2D, places: FloorPlaces, _model: FloorRenderModel): void {
  const { x, y } = places.stations.pack;
  const s = places.scale * 1.25;
  isoBlock(ctx, x, y + s * 0.08, s * 1.2, s * 0.75, s * 0.28, "#3A5C45", DARK, "#254532");
  ctx.strokeStyle = GREEN;
  ctx.strokeRect(x - s * 0.35, y - s * 0.05, s * 0.7, s * 0.32);
  ctx.fillStyle = AMBER;
  ctx.globalAlpha = 0.65;
  ctx.fillRect(x - s * 0.25, y + s * 0.12, s * 0.22, s * 0.18);
  ctx.fillRect(x + s * 0.05, y + s * 0.08, s * 0.2, s * 0.16);
  ctx.globalAlpha = 1;
}

function drawShipDock(ctx: CanvasRenderingContext2D, places: FloorPlaces, model: FloorRenderModel): void {
  const { x, y } = places.stations.ship;
  const s = places.scale * 1.2;
  isoBlock(ctx, x, y, s * 1.3, s * 0.85, s * 0.32, SLATE, DARK, "#163322");
  ctx.fillStyle = HAIR;
  ctx.fillRect(x + s * 0.45, y - s * 0.35, s * 0.12, s * 0.65);
  const whole = Math.floor(model.shipStack);
  const frac = model.shipStack - whole;
  const boxes = Math.min(6, whole + (frac > 0.02 ? 1 : 0));
  for (let i = 0; i < boxes; i += 1) {
    const ox = (i % 2) * s * 0.22 - s * 0.11;
    const oy = -s * 0.42 - Math.floor(i / 2) * s * 0.14;
    let boxH = s * 0.14;
    let boxY = oy;
    if (i === boxes - 1 && frac > 0 && frac < 1) {
      const grow = 0.4 + frac * 0.6;
      boxH *= grow;
      boxY += s * 0.14 * (1 - grow);
    }
    ctx.fillStyle = i % 2 === 0 ? AMBER : "#C9922F";
    ctx.fillRect(x + ox, y + boxY, s * 0.2, boxH);
  }
}

function drawScrapBin(ctx: CanvasRenderingContext2D, places: FloorPlaces, model: FloorRenderModel): void {
  const { x, y } = places.stations.scrap;
  const s = places.scale;
  const rise = Math.min(1, Math.max(0, model.scrapCount) / 16);
  const h = s * (0.55 + rise * 0.95);
  ctx.fillStyle = DARK;
  ctx.strokeStyle = GREEN;
  roundRect(ctx, x - s * 0.55, y - h / 2, s * 1.1, h, 4);
  ctx.fill();
  ctx.stroke();
  if (model.scrapCount > 0.05) {
    ctx.fillStyle = MUTED;
    ctx.globalAlpha = 0.45 + rise * 0.4;
    for (let i = 0; i < Math.min(5, Math.ceil(model.scrapCount - 0.05)); i += 1) {
      ctx.fillRect(x - s * 0.4, y + h / 2 - 8 - i * (s * 0.14), s * 0.8, s * 0.08);
    }
    ctx.globalAlpha = 1;
  }
}

function drawWarehouseRack(ctx: CanvasRenderingContext2D, places: FloorPlaces, model: FloorRenderModel): void {
  const { x, y } = places.stations.warehouse;
  const s = places.scale * 1.15;
  const w = s * 0.95;
  const h = s * 2.1;
  ctx.strokeStyle = GREEN;
  ctx.strokeRect(x - w / 2, y - h / 2, w, h);
  ctx.fillStyle = DARK;
  ctx.fillRect(x - w / 2 + 2, y - h / 2 + 2, w - 4, h - 4);
  const rows = 5;
  const fillUnits = rows * Math.max(0, Math.min(1, model.warehouseFill));
  const filled = Math.floor(fillUnits + 0.001);
  const frac = fillUnits - filled;
  const rowH = h / rows - 6;
  for (let r = 0; r < rows; r += 1) {
    const grow = r < filled ? 1 : r === filled ? frac : 0;
    if (grow <= 0.02) {
      continue;
    }
    const rowY = y + h / 2 - 12 - (r + 1) * (h / rows - 4);
    const drawH = rowH * grow;
    const drawY = rowY + (rowH - drawH);
    ctx.fillStyle = SLATE;
    ctx.fillRect(x - w / 2 + 8, drawY, w - 16, drawH);
    ctx.fillStyle = AMBER;
    ctx.globalAlpha = 0.5;
    ctx.fillRect(x - w / 2 + 12, drawY + 2, w - 24, Math.max(0, drawH * 0.4));
    ctx.globalAlpha = 1;
  }
}

/** Amber squares drawn for a pack pile (small 4–6, medium 10–12, large 18–24). */
export function packPileVisualUnits(kits: number): number {
  if (kits <= 0) {
    return 0;
  }
  if (kits <= 10) {
    return 5;
  }
  if (kits <= 40) {
    return 11;
  }
  if (kits <= 90) {
    return 16;
  }
  return 22;
}

function drawQueues(ctx: CanvasRenderingContext2D, places: FloorPlaces, model: FloorRenderModel): void {
  const pack = places.stations.pack;
  const mq = places.stations.mold;
  drawPile(ctx, mq.x + places.scale * 0.75, mq.y + places.scale * 0.2, model.moldQueue, places.scale * 0.18);
  if (model.packPileKits !== undefined) {
    const units = packPileVisualUnits(model.packPileKits);
    const pileSize = Math.max(10, places.scale * 0.19);
    drawPileHeap(ctx, places.packPile.x, places.packPile.y, units, pileSize);
  } else {
    drawPile(ctx, pack.x + places.scale * 0.65, pack.y + places.scale * 0.15, model.packQueue, places.scale * 0.16);
  }
}

function drawPile(ctx: CanvasRenderingContext2D, x: number, y: number, count: number, size: number): void {
  const n = Math.min(5, Math.ceil(count - 0.05));
  for (let i = 0; i < n; i += 1) {
    ctx.save();
    ctx.translate(x + (i % 2) * size * 0.5, y + Math.floor(i / 2) * size * 0.35);
    drawKitOnBelt(ctx, size);
    ctx.restore();
  }
}

function drawPileHeap(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  count: number,
  size: number,
): void {
  const n = Math.min(24, Math.max(0, Math.ceil(count)));
  if (n === 0) {
    return;
  }
  const rows = n <= 6 ? 2 : Math.min(3, Math.ceil(n / 6));
  const cols = Math.ceil(n / rows);
  for (let i = 0; i < n; i += 1) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    ctx.save();
    ctx.translate(x + col * size * 0.48, y - row * size * 0.42);
    drawKitOnBelt(ctx, size);
    ctx.restore();
  }
}

function moldStationActive(status: HourTickStatus | undefined): boolean {
  return status === "running" || status === "pack-backlog";
}

function packStationActive(status: HourTickStatus | undefined): boolean {
  return status === "running" || status === "pack-backlog";
}

function drawCrew(
  ctx: CanvasRenderingContext2D,
  places: FloorPlaces,
  model: FloorRenderModel,
  timeMs: number,
): void {
  const crewSize = Math.max(15, Math.min(22, places.scale * 0.26));
  const gap = crewSize * 0.82;
  const moldActive = moldStationActive(model.hourStatus);
  const packActive = packStationActive(model.hourStatus);
  for (let i = 0; i < model.crewAtMold; i += 1) {
    drawCrewSilhouette(
      ctx,
      places.crewMold.x + i * gap,
      places.crewMold.y,
      crewSize,
      timeMs,
      moldActive,
      i,
    );
  }
  for (let i = 0; i < model.crewAtPack; i += 1) {
    drawCrewSilhouette(
      ctx,
      places.crewPack.x + i * gap,
      places.crewPack.y,
      crewSize,
      timeMs,
      packActive,
      i + 3,
    );
  }
}

function drawCrewSilhouette(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  timeMs: number,
  active: boolean,
  index: number,
): void {
  const bob = active ? Math.sin((timeMs + index * 120) / 420) * 2.2 : 0;
  const cy = y + bob;
  const armSwing = active ? Math.sin((timeMs + index * 90) / 280) * size * 0.12 : 0;

  ctx.fillStyle = GREEN;
  ctx.beginPath();
  ctx.ellipse(x, cy + size * 0.42, size * 0.36, size * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = GREEN;
  ctx.globalAlpha = 0.85;
  ctx.fillRect(x - size * 0.3, cy - size * 0.02, size * 0.6, size * 0.46);
  ctx.globalAlpha = 1;

  if (active) {
    ctx.strokeStyle = DARK;
    ctx.lineWidth = Math.max(2, size * 0.14);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x + size * 0.28, cy + size * 0.08);
    ctx.lineTo(x + size * 0.42 + armSwing, cy + size * 0.24);
    ctx.stroke();
  }

  ctx.fillStyle = GREEN;
  ctx.beginPath();
  ctx.ellipse(x, cy - size * 0.22, size * 0.26, size * 0.2, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(x - size * 0.26, cy - size * 0.22, size * 0.52, size * 0.1);
}

function drawStationLights(
  ctx: CanvasRenderingContext2D,
  places: FloorPlaces,
  model: FloorRenderModel,
): void {
  const radius = 8 * (2 / 3);
  const status = model.hourStatus;
  const dim =
    status === "idle-target-met" || status === "crew-unassigned" || status === undefined;
  const bottleneck = model.bottleneck ?? null;

  const s = places.scale;
  const specs: { id: "mold" | "pack" | "resin" | "ship"; x: number; y: number; running: boolean }[] =
    [
      {
        id: "resin",
        x: places.stations.resin.x + s * 0.38,
        y: places.stations.resin.y - s * 1.05,
        running: status === "running" || status === "pack-backlog",
      },
      {
        id: "mold",
        x: places.stations.mold.x + s * 0.42,
        y: places.stations.mold.y - s * 0.62,
        running: moldStationActive(status),
      },
      {
        id: "pack",
        x: places.stations.pack.x + s * 0.38,
        y: places.stations.pack.y - s * 0.28,
        running: packStationActive(status),
      },
      {
        id: "ship",
        x: places.stations.ship.x + s * 0.38,
        y: places.stations.ship.y - s * 0.38,
        running: status === "running",
      },
    ];

  for (const spec of specs) {
    const isBottleneck = bottleneck === spec.id;
    let color = HAIR;
    if (isBottleneck) {
      color = RED;
    } else if (spec.running) {
      color = GREEN;
    }
    ctx.save();
    ctx.globalAlpha =
      isBottleneck || spec.running ? 1 : dim ? 0.2 : 0.4;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(spec.x, spec.y, radius, 0, Math.PI * 2);
    ctx.fill();
    if (isBottleneck) {
      ctx.strokeStyle = RED;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
  }
}

interface TagSpec {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly align: CanvasTextAlign;
}

function drawTags(
  ctx: CanvasRenderingContext2D,
  places: FloorPlaces,
  model: FloorRenderModel,
  width: number,
  height: number,
): void {
  const s = places.scale;
  const scrapN = Math.round(model.scrapCount);
  const scrapLabel = scrapN > 0 ? `Scrap ${scrapN}` : "Scrap";
  const tags: TagSpec[] = [
    {
      text: "Resin",
      x: places.stations.resin.x,
      y: places.stations.resin.y + s * 1.05,
      align: "center",
    },
    {
      text: "Mold",
      x: places.stations.mold.x + s * 0.72,
      y: places.stations.mold.y - s * 0.15,
      align: "left",
    },
    {
      text: "Pack",
      x: places.stations.pack.x - s * 0.62,
      y: places.stations.pack.y + s * 0.05,
      align: "right",
    },
    {
      text: "Ship",
      x: places.stations.ship.x - s * 0.72,
      y: places.stations.ship.y - s * 0.35,
      align: "right",
    },
    {
      text: scrapLabel,
      x: places.stations.scrap.x,
      y: places.stations.scrap.y - s * 0.85,
      align: "center",
    },
    {
      text: "Warehouse",
      x: places.stations.warehouse.x,
      y: places.stations.warehouse.y - s * 1.38,
      align: "center",
    },
  ];
  if (model.downtimeFlash) {
    tags.push({
      text: "Down",
      x: places.stations.mold.x + s * 0.72,
      y: places.stations.mold.y - s * 0.55,
      align: "left",
    });
  }
  const fontSize = Math.min(13, Math.max(11, s * 0.15));
  const gap = 8;
  const boxes = tags.map((tag) => measureTagBox(ctx, tag, fontSize, width, height));
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i]!;
      const b = boxes[j]!;
      const overlapY = a.bottom + gap > b.top && b.bottom + gap > a.top;
      const overlapX = a.right + gap > b.left && b.right + gap > a.left;
      if (overlapX && overlapY) {
        const shift = a.bottom + gap - b.top;
        boxes[j] = { ...b, top: b.top + shift, bottom: b.bottom + shift };
        tags[j] = { ...tags[j]!, y: tags[j]!.y + shift };
      }
    }
  }
  for (let i = 0; i < tags.length; i += 1) {
    const tag = tags[i]!;
    const box = boxes[i]!;
    drawTagBox(ctx, tag.text, box, tag.align, stationTagIsBottleneck(model, tag.text));
  }
}

interface TagBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly tw: number;
  readonly th: number;
}

function measureTagBox(
  ctx: CanvasRenderingContext2D,
  tag: TagSpec,
  fontSize: number,
  width: number,
  height: number,
): TagBox {
  ctx.font = `${fontSize}px ${TAG_FONT}`;
  const metrics = ctx.measureText(tag.text);
  const padX = 6;
  const padY = 4;
  const tw = metrics.width + padX * 2;
  const th = fontSize + padY * 2;
  let left = tag.x - tw / 2;
  if (tag.align === "left") {
    left = tag.x;
  } else if (tag.align === "right") {
    left = tag.x - tw;
  }
  const top = tag.y - th / 2;
  const clampedLeft = Math.max(4, Math.min(width - tw - 4, left));
  const clampedTop = Math.max(4, Math.min(height - th - 4, top));
  return {
    left: clampedLeft,
    top: clampedTop,
    right: clampedLeft + tw,
    bottom: clampedTop + th,
    tw,
    th,
  };
}

function drawTagBox(
  ctx: CanvasRenderingContext2D,
  text: string,
  box: TagBox,
  align: CanvasTextAlign,
  bottleneck = false,
): void {
  const padX = 6;
  ctx.fillStyle = BG;
  ctx.strokeStyle = bottleneck ? RED : GREEN;
  ctx.lineWidth = 1;
  roundRect(ctx, box.left, box.top, box.tw, box.th, 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = bottleneck ? RED : PHOSPHOR;
  const textY = box.top + box.th / 2;
  if (align === "left") {
    ctx.textAlign = "left";
    ctx.fillText(text, box.left + padX, textY);
  } else if (align === "right") {
    ctx.textAlign = "right";
    ctx.fillText(text, box.left + box.tw - padX, textY);
  } else {
    ctx.textAlign = "center";
    ctx.fillText(text, box.left + box.tw / 2, textY);
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}