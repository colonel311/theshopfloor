import type { BeltDef, FloorLayout, StationDef, StationId } from "../data/floor";
import { fitGridView, type GridView } from "./layout";
import type { FloorRenderModel } from "./model";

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
  ctx.fillStyle = "#2b3036";
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  const view = fitGridView(layout, width, height);
  drawGrid(ctx, layout, view);
  drawWarehouse(ctx, layout, view, model);
  drawScrapBin(ctx, layout, view, model);
  drawResinHopper(ctx, layout, view, model);
  for (const belt of layout.belts) {
    drawBelt(ctx, layout, belt, view, timeMs, model);
  }
  for (const station of layout.stations) {
    drawStation(ctx, station, view, model);
  }
  drawQueues(ctx, layout, view, model);
  drawWorkers(ctx, layout, view, model);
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

function drawGrid(ctx: CanvasRenderingContext2D, layout: FloorLayout, view: GridView): void {
  ctx.strokeStyle = "#3c434b";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let col = 0; col <= layout.cols; col += 1) {
    const x = view.originX + col * view.cell;
    ctx.moveTo(x, view.originY);
    ctx.lineTo(x, view.originY + layout.rows * view.cell);
  }
  for (let row = 0; row <= layout.rows; row += 1) {
    const y = view.originY + row * view.cell;
    ctx.moveTo(view.originX, y);
    ctx.lineTo(view.originX + layout.cols * view.cell, y);
  }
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
  const inset = view.cell * 0.5;
  const start = {
    x: fromCenter.x + Math.cos(angle) * inset,
    y: fromCenter.y + Math.sin(angle) * inset,
  };
  const length = Math.max(0, span - inset * 2);
  const beltW = view.cell * 0.42;
  const speed = 22 / Math.max(0.5, model.beltSpeed);

  const beltLayer = ctx;
  beltLayer.save();
  beltLayer.translate(start.x, start.y);
  beltLayer.rotate(angle);

  beltLayer.fillStyle = "#1c2024";
  beltLayer.fillRect(0, -beltW / 2, length, beltW);
  beltLayer.fillStyle = "#c4a35a";
  beltLayer.fillRect(0, -beltW / 2, length, 3);
  beltLayer.fillRect(0, beltW / 2 - 3, length, 3);

  beltLayer.beginPath();
  beltLayer.rect(0, -beltW / 2, length, beltW);
  beltLayer.clip();

  const treadGap = view.cell * 0.28;
  const offset = ((timeMs / (18 / model.beltSpeed)) % treadGap + treadGap) % treadGap;
  beltLayer.strokeStyle = "#4a5158";
  beltLayer.lineWidth = 2;
  beltLayer.beginPath();
  for (let x = -treadGap + offset; x < length; x += treadGap) {
    beltLayer.moveTo(x, -beltW / 2 + 4);
    beltLayer.lineTo(x + treadGap * 0.35, beltW / 2 - 4);
  }
  beltLayer.stroke();

  const kitGap = view.cell * 0.9;
  const kitOffset = ((timeMs / speed) % kitGap + kitGap) % kitGap;
  for (let x = kitOffset; x < length - view.cell * 0.2; x += kitGap) {
    drawKit(beltLayer, x, 0, view.cell * 0.22);
  }

  beltLayer.restore();
}

function drawKit(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.fillStyle = "#7d858e";
  ctx.fillRect(x - size * 0.28, y - size * 0.08, size * 0.56, size * 0.42);
  ctx.fillStyle = "#9aa3ad";
  ctx.beginPath();
  ctx.arc(x, y - size * 0.22, size * 0.26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#3d444c";
  ctx.fillRect(x - size * 0.18, y - size * 0.28, size * 0.36, size * 0.1);
  ctx.fillStyle = "#6d747c";
  ctx.fillRect(x - size * 0.42, y - size * 0.02, size * 0.16, size * 0.28);
  ctx.fillRect(x + size * 0.26, y - size * 0.02, size * 0.16, size * 0.28);
}

function drawStation(
  ctx: CanvasRenderingContext2D,
  station: StationDef,
  view: GridView,
  model: FloorRenderModel,
): void {
  const { x, y } = cellCenter(view, station.cell.col, station.cell.row);
  const size = view.cell * 0.78;

  if (station.id === "mold") {
    drawMold(ctx, x, y, size, model.wear);
  } else if (station.id === "pack") {
    drawPack(ctx, x, y, size);
  } else {
    drawShip(ctx, x, y, size, model.shipStack);
  }

  ctx.fillStyle = "#d7dbe0";
  ctx.font = `${Math.max(10, view.cell * 0.2)}px sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(station.label, x + size * 0.58, y);
}

function drawMold(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, wear: number): void {
  ctx.fillStyle = "#5c6570";
  roundRect(ctx, x - size * 0.42, y - size * 0.28, size * 0.84, size * 0.62, 4);
  ctx.fill();
  if (wear > 0.5) {
    ctx.fillStyle = "rgba(200, 80, 80, 0.35)";
    roundRect(ctx, x - size * 0.42, y - size * 0.28, size * 0.84, size * 0.62, 4);
    ctx.fill();
  }
  ctx.fillStyle = "#3f4750";
  ctx.fillRect(x - size * 0.18, y - size * 0.5, size * 0.36, size * 0.24);
  ctx.fillStyle = "#c4a35a";
  ctx.beginPath();
  ctx.moveTo(x - size * 0.22, y - size * 0.5);
  ctx.lineTo(x + size * 0.22, y - size * 0.5);
  ctx.lineTo(x + size * 0.12, y - size * 0.62);
  ctx.lineTo(x - size * 0.12, y - size * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#9aa3ad";
  ctx.fillRect(x - size * 0.12, y - size * 0.08, size * 0.24, size * 0.18);
}

function drawPack(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.fillStyle = "#6a5a45";
  roundRect(ctx, x - size * 0.46, y - size * 0.12, size * 0.92, size * 0.28, 3);
  ctx.fill();
  ctx.fillStyle = "#8a7358";
  ctx.fillRect(x - size * 0.4, y + size * 0.16, size * 0.12, size * 0.28);
  ctx.fillRect(x + size * 0.28, y + size * 0.16, size * 0.12, size * 0.28);
  ctx.fillStyle = "#b08958";
  ctx.fillRect(x - size * 0.18, y - size * 0.34, size * 0.28, size * 0.22);
  ctx.fillStyle = "#c4a06a";
  ctx.fillRect(x + size * 0.02, y - size * 0.28, size * 0.22, size * 0.16);
}

function drawShip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  stack: number,
): void {
  ctx.fillStyle = "#4d5964";
  roundRect(ctx, x - size * 0.48, y - size * 0.08, size * 0.96, size * 0.42, 3);
  ctx.fill();
  const boxes = Math.min(5, stack);
  for (let i = 0; i < boxes; i += 1) {
    const oy = -size * 0.32 - i * size * 0.1;
    ctx.fillStyle = i % 2 === 0 ? "#b08958" : "#8a7358";
    ctx.fillRect(x - size * 0.26 + (i % 2) * size * 0.14, y + oy, size * 0.22, size * 0.2);
  }
}

function drawQueues(
  ctx: CanvasRenderingContext2D,
  layout: FloorLayout,
  view: GridView,
  model: FloorRenderModel,
): void {
  const mold = stationById(layout, "mold");
  const pack = stationById(layout, "pack");
  const mc = cellCenter(view, mold.cell.col + 1, mold.cell.row);
  const pc = cellCenter(view, pack.cell.col + 1, pack.cell.row);
  drawPile(ctx, mc.x, mc.y, model.moldQueue, view.cell * 0.18);
  drawPile(ctx, pc.x, pc.y, model.packQueue, view.cell * 0.16);
}

function drawPile(ctx: CanvasRenderingContext2D, x: number, y: number, count: number, size: number): void {
  const n = Math.min(6, count);
  for (let i = 0; i < n; i += 1) {
    drawKit(ctx, x + (i % 2) * size * 0.35, y + Math.floor(i / 2) * size * 0.25, size);
  }
}

function drawScrapBin(
  ctx: CanvasRenderingContext2D,
  _layout: FloorLayout,
  view: GridView,
  model: FloorRenderModel,
): void {
  const { x, y } = cellCenter(view, 0, 5);
  const w = view.cell * 0.7;
  ctx.fillStyle = "#3f4750";
  roundRect(ctx, x - w / 2, y - w * 0.35, w, w * 0.7, 3);
  ctx.fill();
  ctx.fillStyle = "#d7dbe0";
  ctx.font = `${Math.max(9, view.cell * 0.16)}px sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("Scrap", x, y - w * 0.42);
  if (model.scrapCount > 0) {
    ctx.fillStyle = "#e06666";
    ctx.fillText(String(model.scrapCount), x, y + w * 0.05);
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
  const w = view.cell * 0.65;
  const h = view.cell * 1.1;
  ctx.fillStyle = "#3f4750";
  roundRect(ctx, x - w / 2, y - h / 2, w, h, 3);
  ctx.fill();
  ctx.fillStyle = "#5a8f6a";
  const fillH = h * 0.75 * model.resinHopperFill;
  ctx.fillRect(x - w / 2 + 4, y + h / 2 - 4 - fillH, w - 8, fillH);
  ctx.fillStyle = "#d7dbe0";
  ctx.font = `${Math.max(9, view.cell * 0.16)}px sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("Resin", x, y - h / 2 - view.cell * 0.12);
}

function drawWarehouse(
  ctx: CanvasRenderingContext2D,
  layout: FloorLayout,
  view: GridView,
  model: FloorRenderModel,
): void {
  const ship = stationById(layout, "ship");
  const { x, y } = cellCenter(view, layout.cols - 1, ship.cell.row);
  const w = view.cell * 0.9;
  const h = view.cell * 2;
  ctx.strokeStyle = "#4a5158";
  ctx.strokeRect(x - w / 2, y - h / 2, w, h);
  ctx.fillStyle = "#353b42";
  ctx.fillRect(x - w / 2 + 2, y - h / 2 + 2, w - 4, h - 4);
  const rows = 4;
  const filled = Math.floor(rows * model.warehouseFill);
  for (let r = 0; r < rows; r += 1) {
    if (r >= filled) {
      continue;
    }
    ctx.fillStyle = "#6d747c";
    ctx.fillRect(x - w / 2 + 6, y + h / 2 - 8 - (r + 1) * (h / rows - 4), w - 12, h / rows - 6);
  }
  ctx.fillStyle = "#d7dbe0";
  ctx.font = `${Math.max(9, view.cell * 0.16)}px sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("WH", x, y - h / 2 - view.cell * 0.1);
}

function drawWorkers(
  ctx: CanvasRenderingContext2D,
  layout: FloorLayout,
  view: GridView,
  model: FloorRenderModel,
): void {
  const mold = stationById(layout, "mold");
  const pack = stationById(layout, "pack");
  const moldBase = cellCenter(view, mold.cell.col + 0.72, mold.cell.row);
  const packBase = cellCenter(view, pack.cell.col + 0.72, pack.cell.row);
  const dot = view.cell * 0.11;
  for (let i = 0; i < model.crewAtMold; i += 1) {
    drawWorkerDot(ctx, moldBase.x, moldBase.y + (i - 1) * dot * 1.6, dot);
  }
  for (let i = 0; i < model.crewAtPack; i += 1) {
    drawWorkerDot(ctx, packBase.x, packBase.y + (i - 0.5) * dot * 1.6, dot);
  }
  if (model.downtimeFlash) {
    ctx.fillStyle = "#e06666";
    ctx.font = `${Math.max(9, view.cell * 0.14)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("Down", moldBase.x, moldBase.y - view.cell * 0.35);
  }
}

function drawWorkerDot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.fillStyle = "#9aa3ad";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#d7dbe0";
  ctx.beginPath();
  ctx.arc(x, y - r * 1.3, r * 0.75, 0, Math.PI * 2);
  ctx.fill();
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