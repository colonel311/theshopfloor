import type { BeltDef, FloorLayout, StationDef, StationId } from "../data/floor";

interface View {
  readonly originX: number;
  readonly originY: number;
  readonly cell: number;
}

export function drawFloor(
  ctx: CanvasRenderingContext2D,
  layout: FloorLayout,
  width: number,
  height: number,
  timeMs: number,
): void {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#2b3036";
  ctx.fillRect(0, 0, width, height);

  const view = fitGrid(layout, width, height);
  drawGrid(ctx, layout, view);
  for (const belt of layout.belts) {
    drawBelt(ctx, layout, belt, view, timeMs);
  }
  for (const station of layout.stations) {
    drawStation(ctx, station, view);
  }
}

function fitGrid(layout: FloorLayout, width: number, height: number): View {
  const pad = Math.max(8, Math.min(width, height) * 0.04);
  const cell = Math.min((width - pad * 2) / layout.cols, (height - pad * 2) / layout.rows);
  const gridW = cell * layout.cols;
  const gridH = cell * layout.rows;
  return {
    originX: (width - gridW) / 2,
    originY: (height - gridH) / 2,
    cell,
  };
}

function cellCenter(view: View, col: number, row: number): { x: number; y: number } {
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

function drawGrid(ctx: CanvasRenderingContext2D, layout: FloorLayout, view: View): void {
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
  view: View,
  timeMs: number,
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

  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(angle);

  ctx.fillStyle = "#1c2024";
  ctx.fillRect(0, -beltW / 2, length, beltW);
  ctx.fillStyle = "#c4a35a";
  ctx.fillRect(0, -beltW / 2, length, 3);
  ctx.fillRect(0, beltW / 2 - 3, length, 3);

  ctx.beginPath();
  ctx.rect(0, -beltW / 2, length, beltW);
  ctx.clip();

  const treadGap = view.cell * 0.28;
  const offset = ((timeMs / 18) % treadGap + treadGap) % treadGap;
  ctx.strokeStyle = "#4a5158";
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = -treadGap + offset; x < length; x += treadGap) {
    ctx.moveTo(x, -beltW / 2 + 4);
    ctx.lineTo(x + treadGap * 0.35, beltW / 2 - 4);
  }
  ctx.stroke();

  const kitGap = view.cell * 0.9;
  const kitOffset = ((timeMs / 22) % kitGap + kitGap) % kitGap;
  for (let x = kitOffset; x < length - view.cell * 0.2; x += kitGap) {
    drawKit(ctx, x, 0, view.cell * 0.22);
  }

  ctx.restore();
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

function drawStation(ctx: CanvasRenderingContext2D, station: StationDef, view: View): void {
  const { x, y } = cellCenter(view, station.cell.col, station.cell.row);
  const size = view.cell * 0.78;

  if (station.id === "mold") {
    drawMold(ctx, x, y, size);
  } else if (station.id === "pack") {
    drawPack(ctx, x, y, size);
  } else {
    drawShip(ctx, x, y, size);
  }

  ctx.fillStyle = "#d7dbe0";
  ctx.font = `${Math.max(11, view.cell * 0.22)}px sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(station.label, x + size * 0.58, y);
}

function drawMold(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.fillStyle = "#5c6570";
  roundRect(ctx, x - size * 0.42, y - size * 0.28, size * 0.84, size * 0.62, 4);
  ctx.fill();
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

function drawShip(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.fillStyle = "#4d5964";
  roundRect(ctx, x - size * 0.48, y - size * 0.08, size * 0.96, size * 0.42, 3);
  ctx.fill();
  ctx.fillStyle = "#b08958";
  ctx.fillRect(x - size * 0.28, y - size * 0.32, size * 0.24, size * 0.24);
  ctx.fillRect(x + size * 0.02, y - size * 0.4, size * 0.26, size * 0.32);
  ctx.fillStyle = "#8a7358";
  ctx.fillRect(x - size * 0.22, y - size * 0.22, size * 0.12, size * 0.04);
  ctx.fillRect(x + size * 0.1, y - size * 0.28, size * 0.12, size * 0.04);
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
