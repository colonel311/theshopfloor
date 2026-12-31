import type { FloorRenderModel } from "./model";
import { pathLength, pointOnPath, type FloorPlaces } from "./places";

/** Draw kits gliding along the belt from continuous (interpolated) queue counts. */
export function drawFlowKits(
  ctx: CanvasRenderingContext2D,
  places: FloorPlaces,
  model: FloorRenderModel,
  timeMs: number,
): void {
  const path = places.belt;
  const len = pathLength(path);
  if (len <= 0) {
    return;
  }
  const resinDist = len * 0.08;
  const moldDist = len * 0.38;
  const packDist = len * 0.62;
  const shipDist = len * 0.92;
  const wobble = (timeMs % 1200) / 1200;
  drawKitStream(ctx, places, path, resinDist, moldDist, model.moldQueue, wobble);
  drawKitStream(ctx, places, path, moldDist, packDist, model.packQueue, wobble * 0.7);
  drawKitStream(
    ctx,
    places,
    path,
    packDist,
    shipDist,
    Math.min(6, model.shipStack),
    wobble * 0.5,
  );
}

function drawKitStream(
  ctx: CanvasRenderingContext2D,
  places: FloorPlaces,
  path: readonly { x: number; y: number }[],
  fromDist: number,
  toDist: number,
  count: number,
  phase: number,
): void {
  const whole = Math.floor(count);
  const frac = count - whole;
  const n = whole + (frac > 0.03 ? 1 : 0);
  if (n <= 0) {
    return;
  }
  const span = Math.max(places.scale * 0.35, toDist - fromDist - places.scale * 0.2);
  const spacing = span / Math.max(1, n);
  for (let i = 0; i < n; i += 1) {
    let t = (i + 1) / (n + 1);
    if (i === n - 1 && frac > 0 && frac < 1) {
      t *= frac;
    }
    const travel = phase * spacing * 0.15;
    const d = fromDist + t * (toDist - fromDist - places.scale * 0.15) + travel;
    const { point, angle } = pointOnPath(path, Math.min(pathLength(path) - 1, d));
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(angle);
    drawMiniKit(ctx, places.scale * 0.2);
    ctx.restore();
  }
}

function drawMiniKit(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.fillStyle = "#8AC49D";
  ctx.fillRect(-size * 0.4, -size * 0.22, size * 0.8, size * 0.35);
  ctx.fillStyle = "#E6FAEC";
  ctx.fillRect(-size * 0.28, -size * 0.38, size * 0.56, size * 0.2);
  ctx.strokeStyle = "#1C3E2A";
  ctx.strokeRect(-size * 0.4, -size * 0.22, size * 0.8, size * 0.35);
}