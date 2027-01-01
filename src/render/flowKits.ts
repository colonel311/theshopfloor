import type { FloorRenderModel } from "./model";
import { pathLength, pointOnPath, type FloorPlaces } from "./places";

/** Draw kits gliding along the belt every frame (continuous scroll, not tick snaps). */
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
  const speed = Math.max(0.02, model.beltSpeed * model.moldBeltFactor) * places.scale * 0.048;
  drawKitStream(ctx, places, path, resinDist, moldDist, model.moldQueue, timeMs, speed);
  drawKitStream(
    ctx,
    places,
    path,
    moldDist,
    packDist,
    model.packQueue,
    timeMs,
    speed * 0.92,
  );
  drawKitStream(
    ctx,
    places,
    path,
    packDist,
    shipDist,
    Math.min(6, model.shipStack),
    timeMs,
    speed * 0.85,
  );
}

function drawKitStream(
  ctx: CanvasRenderingContext2D,
  places: FloorPlaces,
  path: readonly { x: number; y: number }[],
  fromDist: number,
  toDist: number,
  count: number,
  timeMs: number,
  speedPxPerMs: number,
): void {
  if (count <= 0.01) {
    return;
  }
  const segmentLen = Math.max(places.scale * 0.35, toDist - fromDist - places.scale * 0.2);
  const spacing = Math.max(places.scale * 0.55, segmentLen / Math.max(1, Math.ceil(count + 1)));
  const scroll = (timeMs * speedPxPerMs) % spacing;
  const n = Math.ceil(count);
  for (let i = 0; i < n; i += 1) {
    let along = fromDist + scroll + i * spacing;
    while (along > toDist - places.scale * 0.15) {
      along -= segmentLen;
    }
    if (i >= Math.floor(count)) {
      const frac = count - Math.floor(count);
      if (frac < 0.08) {
        continue;
      }
    }
    const d = Math.max(fromDist, Math.min(pathLength(path) - 1, along));
    const { point, angle } = pointOnPath(path, d);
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