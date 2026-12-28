import type { BeltDef, FloorLayout, StationDef, StationId } from "../data/floor";
import { fitGridView, type GridView } from "./layout";
import type { FloorRenderModel } from "./model";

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
  resinHopperFill: 0.5,
  warehouseFill: 0,
  wear: 0,
  crewAtMold: 2,
  crewAtPack: 2,
  downtimeFlash: false,
};

export function drawFloor(
  ctx: CanvasRenderingContext2D,
  layout: FloorLayout,
  width: number,
  height: number,
  timeMs: number,
  model: FloorRenderModel = DEFAULT_MODEL,
): void {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  const view = fitGridView(layout, width, height);
  drawFloorPlate(ctx, layout, view);
  drawWarehouse(ctx, layout, view, model);
  drawScrapBin(ctx, layout, view, model);
  drawResinHopper(ctx, layout, view, model);
  for (const belt of layout.belts) {
    drawBelt(ctx, layout, belt, view, timeMs, model);
  }
  for (const station of layout.stations) {
    drawStationBody(ctx, station, view, model);
  }
  drawQueues(ctx, layout, view, model);
  drawWorkers(ctx, layout, view, model);
  drawStationTags(ctx, layout, view, model, width, height);
  ctx.restore();
}

function cellCenter(view: GridView, col: number, row: number): { x: number; y: number } {
  return {
    x: view.originX + (col + 0.5) * view.cell,
    y: view.originY + (row + 0.5) * view.cell,
  };
}

function stationById(layout: FloorLayout, id: StationId): StationDef {
  const station = layout.stations.find((item) => item.id === id);
  if (!station) {
    throw new Error(`Unknown station ${id}`);
  }
  return station;
}

function drawFloorPlate(ctx: CanvasRenderingContext2D, layout: FloorLayout, view: GridView): void {
  const pad = view.cell * 0.15;
  const x = view.originX + pad;
  const y = view.originY + pad;
  const w = layout.cols * view.cell - pad * 2;
  const h = layout.rows * view.cell - pad * 2;
  ctx.fillStyle = DARK;
  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, view.cell * 0.08);
  ctx.fill();
  ctx.stroke();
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

function drawBelt(
  ctx: CanvasRenderingContext2D,
  layout: FloorLayout,
  belt: BeltDef,
  view: GridView,
  timeMs: number,
  model: FloorRenderModel,
): void {
  const from = stationById(layout, belt.from);
  const to = stationById(layout, belt.to);
  const fromCenter = cellCenter(view, from.cell.col, from.cell.row);
  const toCenter = cellCenter(view, to.cell.col, to.cell.row);
  const dx = toCenter.x - fromCenter.x;
  const dy = toCenter.y - fromCenter.y;
  const span = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const inset = view.cell * 0.55;
  const start = {
    x: fromCenter.x + Math.cos(angle) * inset,
    y: fromCenter.y + Math.sin(angle) * inset,
  };
  const length = Math.max(0, span - inset * 2);
  const beltW = view.cell * 0.38;
  const speed = 22 / Math.max(0.5, model.beltSpeed);

  const beltLayer = ctx;
  beltLayer.save();
  beltLayer.translate(start.x, start.y);
  beltLayer.rotate(angle);

  beltLayer.fillStyle = SLATE;
  beltLayer.fillRect(0, -beltW / 2, length, beltW);
  beltLayer.strokeStyle = GREEN;
  beltLayer.lineWidth = 1;
  beltLayer.strokeRect(0, -beltW / 2, length, beltW);

  beltLayer.beginPath();
  beltLayer.rect(0, -beltW / 2, length, beltW);
  beltLayer.clip();

  const treadGap = view.cell * 0.22;
  const offset = ((timeMs / (14 / model.beltSpeed)) % treadGap + treadGap) % treadGap;
  beltLayer.strokeStyle = GREEN;
  beltLayer.globalAlpha = 0.45;
  beltLayer.lineWidth = 2;
  beltLayer.beginPath();
  for (let x = -treadGap + offset; x < length; x += treadGap) {
    beltLayer.moveTo(x, -beltW / 2 + 2);
    beltLayer.lineTo(x + treadGap * 0.5, beltW / 2 - 2);
  }
  beltLayer.stroke();
  beltLayer.globalAlpha = 1;

  const kitGap = view.cell * 0.85;
  const kitOffset = ((timeMs / speed) % kitGap + kitGap) % kitGap;
  for (let x = kitOffset; x < length - view.cell * 0.15; x += kitGap) {
    drawKit(beltLayer, x, 0, view.cell * 0.2);
  }

  beltLayer.restore();
}

function drawKit(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.fillStyle = MUTED;
  ctx.fillRect(x - size * 0.26, y - size * 0.06, size * 0.52, size * 0.38);
  ctx.fillStyle = PHOSPHOR;
  ctx.beginPath();
  ctx.arc(x, y - size * 0.2, size * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = SLATE;
  ctx.fillRect(x - size * 0.14, y - size * 0.26, size * 0.28, size * 0.08);
}

function drawStationBody(
  ctx: CanvasRenderingContext2D,
  station: StationDef,
  view: GridView,
  model: FloorRenderModel,
): void {
  const { x, y } = cellCenter(view, station.cell.col, station.cell.row);
  const size = view.cell * 0.72;

  if (station.id === "mold") {
    drawMold(ctx, x, y, size, model.wear, model.downtimeFlash);
  } else if (station.id === "pack") {
    drawPack(ctx, x, y, size);
  } else {
    drawShip(ctx, x, y, size, model.shipStack);
  }
}

function drawMold(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  wear: number,
  down: boolean,
): void {
  isoBlock(ctx, x, y - size * 0.08, size * 0.9, size * 0.55, size * 0.35, SLATE, DARK, "#163322");
  ctx.fillStyle = GREEN;
  ctx.globalAlpha = 0.35;
  ctx.fillRect(x - size * 0.12, y - size * 0.42, size * 0.24, size * 0.14);
  ctx.globalAlpha = 1;
  if (wear > 0.45) {
    ctx.fillStyle = down ? RED : AMBER;
    ctx.globalAlpha = 0.3;
    roundRect(ctx, x - size * 0.42, y - size * 0.48, size * 0.84, size * 0.5, 4);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawPack(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  isoBlock(ctx, x, y, size * 0.95, size * 0.5, size * 0.22, "#3A5C45", DARK, "#254532");
  ctx.strokeStyle = GREEN;
  ctx.strokeRect(x - size * 0.22, y - size * 0.12, size * 0.44, size * 0.2);
}

function drawShip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  stack: number,
): void {
  isoBlock(ctx, x, y + size * 0.05, size, size * 0.6, size * 0.28, SLATE, DARK, "#163322");
  const boxes = Math.min(5, stack);
  for (let i = 0; i < boxes; i += 1) {
    const oy = -size * 0.28 - i * size * 0.09;
    ctx.fillStyle = i % 2 === 0 ? AMBER : "#C9922F";
    ctx.fillRect(x - size * 0.2 + (i % 2) * size * 0.12, y + oy, size * 0.2, size * 0.16);
  }
  ctx.fillStyle = HAIR;
  ctx.fillRect(x + size * 0.32, y - size * 0.15, size * 0.08, size * 0.42);
}

function drawQueues(
  ctx: CanvasRenderingContext2D,
  layout: FloorLayout,
  view: GridView,
  model: FloorRenderModel,
): void {
  const mold = stationById(layout, "mold");
  const pack = stationById(layout, "pack");
  const mc = cellCenter(view, mold.cell.col + 0.85, mold.cell.row + 0.35);
  const pc = cellCenter(view, pack.cell.col + 0.85, pack.cell.row + 0.35);
  drawPile(ctx, mc.x, mc.y, model.moldQueue, view.cell * 0.16);
  drawPile(ctx, pc.x, pc.y, model.packQueue, view.cell * 0.14);
}

function drawPile(ctx: CanvasRenderingContext2D, x: number, y: number, count: number, size: number): void {
  const n = Math.min(6, count);
  for (let i = 0; i < n; i += 1) {
    drawKit(ctx, x + (i % 2) * size * 0.32, y + Math.floor(i / 2) * size * 0.22, size);
  }
}

function drawScrapBin(
  ctx: CanvasRenderingContext2D,
  _layout: FloorLayout,
  view: GridView,
  model: FloorRenderModel,
): void {
  const { x, y } = cellCenter(view, 0, 5);
  const w = view.cell * 0.72;
  const baseH = view.cell * 0.35;
  const rise = Math.min(1, model.scrapCount / 18);
  const h = baseH + view.cell * 0.45 * rise;
  ctx.fillStyle = DARK;
  ctx.strokeStyle = HAIR;
  roundRect(ctx, x - w / 2, y + baseH / 2 - h, w, h, 3);
  ctx.fill();
  ctx.stroke();
  if (model.scrapCount > 0) {
    ctx.fillStyle = MUTED;
    ctx.globalAlpha = 0.5 + rise * 0.35;
    roundRect(ctx, x - w / 2 + 4, y + baseH / 2 - h + 4, w - 8, h - 8, 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawResinHopper(
  ctx: CanvasRenderingContext2D,
  layout: FloorLayout,
  view: GridView,
  model: FloorRenderModel,
): void {
  const mold = stationById(layout, "mold");
  const { x, y } = cellCenter(view, 0, mold.cell.row);
  const w = view.cell * 0.62;
  const h = view.cell * 1.05;
  ctx.fillStyle = DARK;
  ctx.strokeStyle = HAIR;
  roundRect(ctx, x - w / 2, y - h / 2, w, h, 4);
  ctx.fill();
  ctx.stroke();
  const fillH = (h - 10) * model.resinHopperFill;
  ctx.fillStyle = AMBER;
  ctx.globalAlpha = 0.75;
  ctx.fillRect(x - w / 2 + 5, y + h / 2 - 5 - fillH, w - 10, fillH);
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.35, y - h / 2 - view.cell * 0.18);
  ctx.lineTo(x + w * 0.35, y - h / 2 - view.cell * 0.18);
  ctx.lineTo(x + w * 0.22, y - h / 2 - view.cell * 0.32);
  ctx.lineTo(x - w * 0.22, y - h / 2 - view.cell * 0.32);
  ctx.closePath();
  ctx.fillStyle = SLATE;
  ctx.fill();
  ctx.strokeStyle = HAIR;
  ctx.stroke();
}

function drawWarehouse(
  ctx: CanvasRenderingContext2D,
  layout: FloorLayout,
  view: GridView,
  model: FloorRenderModel,
): void {
  const ship = stationById(layout, "ship");
  const { x, y } = cellCenter(view, layout.cols - 1, ship.cell.row);
  const w = view.cell * 0.85;
  const h = view.cell * 1.9;
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 1;
  ctx.strokeRect(x - w / 2, y - h / 2, w, h);
  ctx.fillStyle = DARK;
  ctx.fillRect(x - w / 2 + 1, y - h / 2 + 1, w - 2, h - 2);
  const rows = 5;
  const filled = Math.floor(rows * model.warehouseFill);
  for (let r = 0; r < rows; r += 1) {
    if (r >= filled) {
      continue;
    }
    ctx.fillStyle = SLATE;
    ctx.fillRect(x - w / 2 + 8, y + h / 2 - 10 - (r + 1) * (h / rows - 5), w - 16, h / rows - 7);
    ctx.fillStyle = AMBER;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(x - w / 2 + 12, y + h / 2 - 14 - (r + 1) * (h / rows - 5), w - 24, (h / rows - 7) * 0.45);
    ctx.globalAlpha = 1;
  }
}

function drawWorkers(
  ctx: CanvasRenderingContext2D,
  layout: FloorLayout,
  view: GridView,
  model: FloorRenderModel,
): void {
  const mold = stationById(layout, "mold");
  const pack = stationById(layout, "pack");
  const moldBase = cellCenter(view, mold.cell.col - 0.85, mold.cell.row + 0.15);
  const packBase = cellCenter(view, pack.cell.col - 0.85, pack.cell.row + 0.15);
  const gap = view.cell * 0.22;
  for (let i = 0; i < model.crewAtMold; i += 1) {
    drawCrew(ctx, moldBase.x, moldBase.y + (i - (model.crewAtMold - 1) / 2) * gap, view.cell * 0.14);
  }
  for (let i = 0; i < model.crewAtPack; i += 1) {
    drawCrew(ctx, packBase.x, packBase.y + (i - (model.crewAtPack - 1) / 2) * gap, view.cell * 0.14);
  }
}

function drawCrew(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number): void {
  ctx.fillStyle = GREEN;
  ctx.beginPath();
  ctx.ellipse(x, y + scale * 0.35, scale * 0.35, scale * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = SLATE;
  ctx.fillRect(x - scale * 0.28, y - scale * 0.15, scale * 0.56, scale * 0.42);
  ctx.fillStyle = PHOSPHOR;
  ctx.beginPath();
  ctx.arc(x, y - scale * 0.35, scale * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = HAIR;
  ctx.lineWidth = 1;
  ctx.stroke();
}

interface TagSpec {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly align: CanvasTextAlign;
}

function drawStationTags(
  ctx: CanvasRenderingContext2D,
  layout: FloorLayout,
  view: GridView,
  model: FloorRenderModel,
  width: number,
  height: number,
): void {
  const mold = stationById(layout, "mold");
  const pack = stationById(layout, "pack");
  const ship = stationById(layout, "ship");
  const moldC = cellCenter(view, mold.cell.col, mold.cell.row);
  const packC = cellCenter(view, pack.cell.col, pack.cell.row);
  const shipC = cellCenter(view, ship.cell.col, ship.cell.row);
  const resinC = cellCenter(view, 0, mold.cell.row);
  const scrapC = cellCenter(view, 0, 5);
  const whC = cellCenter(view, layout.cols - 1, ship.cell.row);

  const scrapLabel = model.scrapCount > 0 ? `Scrap ${model.scrapCount}` : "Scrap";
  const tags: TagSpec[] = [
    { text: "Resin", x: resinC.x - view.cell * 0.05, y: resinC.y + view.cell * 0.72, align: "center" },
    { text: "Mold", x: moldC.x - view.cell * 0.95, y: moldC.y + view.cell * 0.55, align: "left" },
    { text: "Pack", x: packC.x - view.cell * 0.95, y: packC.y + view.cell * 0.55, align: "left" },
    { text: "Ship", x: shipC.x + view.cell * 0.15, y: shipC.y + view.cell * 0.62, align: "left" },
    { text: scrapLabel, x: scrapC.x, y: scrapC.y - view.cell * 0.55, align: "center" },
    { text: "Warehouse", x: whC.x, y: whC.y - view.cell * 1.15, align: "center" },
  ];
  const size = Math.max(11, view.cell * 0.19);
  for (const tag of tags) {
    drawTag(ctx, tag.text, tag.x, tag.y, tag.align, size, width, height);
  }
  if (model.downtimeFlash) {
    drawTag(ctx, "Down", moldC.x - view.cell * 0.95, moldC.y - view.cell * 0.55, "left", size, width, height);
  }
}

function drawTag(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  align: CanvasTextAlign,
  fontSize: number,
  width: number,
  height: number,
): void {
  ctx.font = `${fontSize}px ${TAG_FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  const metrics = ctx.measureText(text);
  const padX = 6;
  const padY = 4;
  const tw = metrics.width + padX * 2;
  const th = fontSize + padY * 2;
  let left = x - tw / 2;
  if (align === "left") {
    left = x;
  } else if (align === "right") {
    left = x - tw;
  }
  const top = y - th / 2;
  const clampedLeft = Math.max(4, Math.min(width - tw - 4, left));
  const clampedTop = Math.max(4, Math.min(height - th - 4, top));
  ctx.fillStyle = BG;
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 1;
  roundRect(ctx, clampedLeft, clampedTop, tw, th, 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = PHOSPHOR;
  const textY = clampedTop + th / 2;
  if (align === "left") {
    ctx.textAlign = "left";
    ctx.fillText(text, clampedLeft + padX, textY);
  } else if (align === "right") {
    ctx.textAlign = "right";
    ctx.fillText(text, clampedLeft + tw - padX, textY);
  } else {
    ctx.textAlign = "center";
    ctx.fillText(text, clampedLeft + tw / 2, textY);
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