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
      const pad = 8;
      el.hidden = false;
      const menuW = Math.min(220, Math.max(168, stage.clientWidth - pad * 2));
      el.style.width = `${menuW}px`;
      const menuH = el.offsetHeight || actions.length * 44;
      let left = anchorX + 14;
      let top = anchorY + 14;
      if (left + menuW > stage.clientWidth - pad) {
        left = anchorX - menuW - 14;
      }
      if (top + menuH > stage.clientHeight - pad) {
        top = anchorY - menuH - 14;
      }
      left = Math.min(stage.clientWidth - menuW - pad, Math.max(pad, left));
      top = Math.min(stage.clientHeight - menuH - pad, Math.max(pad, top));
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
    },
    close,
    onPick(handler) {
      pick = handler;
    },
  };
}