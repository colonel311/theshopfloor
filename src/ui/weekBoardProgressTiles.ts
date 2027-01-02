import type { RollingWindowProjection, RollingWindowWeek } from "../sim/zoomActionGuards";
import { MOTION_MS, prefersReducedMotion } from "./motion";

export const WEEK_BOARD_TILE_SLOTS = 6;

export type WeekBoardTileSlot =
  | {
      readonly kind: "played";
      readonly label: string;
      readonly onTarget: boolean;
      readonly justClosed: boolean;
      readonly savedByOverdrive: boolean;
    }
  | { readonly kind: "empty" };

export function labelForRollingEntry(entry: RollingWindowWeek): string {
  if (entry.label) {
    return entry.label;
  }
  if (entry.weekNumber !== null) {
    return `W${entry.weekNumber}`;
  }
  return "";
}

export function padRollingWindowSlots(
  rolling: RollingWindowProjection,
): readonly WeekBoardTileSlot[] {
  const slots: WeekBoardTileSlot[] = rolling.entries.map((entry, index) => ({
    kind: "played",
    label: labelForRollingEntry(entry),
    onTarget: entry.onTarget,
    justClosed: rolling.justClosedIndex === index,
    savedByOverdrive: entry.savedByOverdrive,
  }));
  while (slots.length < WEEK_BOARD_TILE_SLOTS) {
    slots.push({ kind: "empty" });
  }
  return slots.slice(0, WEEK_BOARD_TILE_SLOTS);
}

export interface WeekBoardTilesMount {
  readonly root: HTMLElement;
  sync(rolling: RollingWindowProjection, animateJustClosed: boolean): void;
}

export function mountWeekBoardProgressTiles(sectionLabel: string): WeekBoardTilesMount {
  const root = document.createElement("div");
  root.className = "week-board-progress";

  const label = document.createElement("p");
  label.className = "week-board-progress-label";
  label.textContent = sectionLabel;

  const grid = document.createElement("div");
  grid.className = "week-board-tiles";
  grid.setAttribute("role", "list");

  root.append(label, grid);

  let lastAnimatedIndex: number | null = null;

  function renderTile(slot: WeekBoardTileSlot, animateFill: boolean): HTMLElement {
    const cell = document.createElement("div");
    cell.className = "week-board-tile-cell";
    cell.setAttribute("role", "listitem");

    const tile = document.createElement("div");
    tile.className = "week-board-tile";

    if (slot.kind === "empty") {
      tile.classList.add("tile-empty");
      cell.append(tile);
      return cell;
    }

    tile.classList.add(slot.onTarget ? "tile-hit" : "tile-miss");
    if (slot.justClosed) {
      tile.classList.add("tile-just-closed");
    }
    if (animateFill && slot.justClosed && !prefersReducedMotion()) {
      tile.classList.add("tile-fill-anim");
    }

    const labels = document.createElement("div");
    labels.className = "week-board-tile-labels";

    const cap = document.createElement("span");
    cap.className = "week-board-tile-label tabular";
    cap.textContent = slot.label;
    labels.append(cap);
    if (slot.savedByOverdrive) {
      const extra = document.createElement("span");
      extra.className = "week-board-tile-extra tabular";
      extra.textContent = "Extra";
      labels.append(extra);
    }
    cell.append(tile, labels);
    return cell;
  }

  return {
    root,
    sync(rolling, animateJustClosed) {
      const slots = padRollingWindowSlots(rolling);
      const justIndex = rolling.justClosedIndex;
      const shouldAnimate =
        animateJustClosed &&
        justIndex !== null &&
        justIndex !== lastAnimatedIndex &&
        slots[justIndex]?.kind === "played";
      grid.replaceChildren();
      slots.forEach((slot, index) => {
        grid.append(renderTile(slot, shouldAnimate && index === justIndex));
      });
      if (shouldAnimate) {
        lastAnimatedIndex = justIndex;
      }
    },
  };
}

/** Duration token for tile fill — matches forecast motion. */
export const WEEK_BOARD_TILE_FILL_MS = MOTION_MS.forecast;