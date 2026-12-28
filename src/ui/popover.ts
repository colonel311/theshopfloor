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
    open(x, y, actions) {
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
      const maxX = stage.clientWidth - 160;
      const maxY = stage.clientHeight - 120;
      el.style.left = `${Math.min(maxX, Math.max(pad, x - 70))}px`;
      el.style.top = `${Math.min(maxY, Math.max(pad, y - 20))}px`;
      el.hidden = false;
    },
    close,
    onPick(handler) {
      pick = handler;
    },
  };
}