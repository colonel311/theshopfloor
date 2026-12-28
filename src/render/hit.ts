import type { FloorLayout } from "../data/floor";
import { anchorForTarget, buildFloorPlaces, hitTestPlaces, type FloorTarget } from "./places";

export type { FloorTarget };

export function hitTestFloor(
  _layout: FloorLayout,
  width: number,
  height: number,
  x: number,
  y: number,
): FloorTarget | null {
  const places = buildFloorPlaces(width, height);
  return hitTestPlaces(places, x, y);
}

export function floorAnchorForTap(
  _layout: FloorLayout,
  width: number,
  height: number,
  x: number,
  y: number,
): { target: FloorTarget | null; anchorX: number; anchorY: number } {
  const places = buildFloorPlaces(width, height);
  const target = hitTestPlaces(places, x, y);
  if (!target) {
    return { target: null, anchorX: x, anchorY: y };
  }
  const anchor = anchorForTarget(places, target);
  return { target, anchorX: anchor.x, anchorY: anchor.y };
}