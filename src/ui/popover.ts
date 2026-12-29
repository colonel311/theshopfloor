export interface PopoverAction {
  readonly id: string;
  readonly label: string;
  readonly disabled?: boolean;
}

export interface Popover {
  readonly root: HTMLElement;
  open(x: number, y: number, actions: readonly PopoverAction[]): void;
  close(): void;
  onPick(handler: (id: string) => void): void;
}

const SIDE_PAD = 24;
const EDGE_PAD = 8;

export function mountPopover(stage: HTMLElement, ignoreClose?: HTMLElement): Popover {
  const el = document.createElement("div");
  el.className = "popover menu-sheet";
  el.hidden = true;
  stage.append(el);

  let pick: ((id: string) => void) | null = null;

  function close(): void {
    el.hidden = true;
    el.replaceChildren();
  }

  stage.addEventListener(
    "pointerdown",
    (ev) => {
      if (el.hidden) {
        return;
      }
      if (!(ev.target instanceof Node)) {
        return;
      }
      if (el.contains(ev.target)) {
        return;
      }
      if (ignoreClose?.contains(ev.target)) {
        return;
      }
      close();
    },
    true,
  );

  function clampMenu(left: number, top: number, menuW: number, menuH: number): { left: number; top: number } {
    const maxLeft = stage.clientWidth - SIDE_PAD - menuW;
    const maxTop = stage.clientHeight - EDGE_PAD - menuH;
    return {
      left: Math.min(maxLeft, Math.max(SIDE_PAD, left)),
      top: Math.min(maxTop, Math.max(EDGE_PAD, top)),
    };
  }

  function fits(left: number, top: number, menuW: number, menuH: number): boolean {
    return (
      left >= SIDE_PAD &&
      top >= EDGE_PAD &&
      left + menuW <= stage.clientWidth - SIDE_PAD &&
      top + menuH <= stage.clientHeight - EDGE_PAD
    );
  }

  return {
    root: el,
    open(anchorX, anchorY, actions) {
      el.replaceChildren();
      for (const action of actions) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "menu-item";
        btn.textContent = action.label;
        btn.disabled = action.disabled === true;
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (!action.disabled) {
            pick?.(action.id);
          }
          close();
        });
        el.append(btn);
      }
      el.style.width = `${Math.min(240, stage.clientWidth - SIDE_PAD * 2)}px`;
      el.hidden = false;
      const menuW = el.offsetWidth;
      const menuH = el.offsetHeight;
      const gap = 12;

      const candidates: { left: number; top: number }[] = [
        { left: anchorX + gap, top: anchorY + gap },
        { left: anchorX - menuW - gap, top: anchorY + gap },
        { left: anchorX - menuW / 2, top: anchorY + gap },
        { left: anchorX + gap, top: anchorY - menuH - gap },
        { left: anchorX - menuW - gap, top: anchorY - menuH - gap },
        { left: anchorX - menuW / 2, top: anchorY - menuH - gap },
      ];

      let placed = candidates.find((c) => fits(c.left, c.top, menuW, menuH));
      if (!placed) {
        const below = clampMenu(anchorX - menuW / 2, anchorY + gap, menuW, menuH);
        placed = below;
      }

      el.style.left = `${placed.left}px`;
      el.style.top = `${placed.top}px`;
    },
    close,
    onPick(handler) {
      pick = handler;
    },
  };
}