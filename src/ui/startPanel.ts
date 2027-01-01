export interface StartPanel {
  readonly root: HTMLElement;
  show(options: { seed: number; canContinue: boolean }): void;
  hide(): void;
  onStart(handler: (seed: number) => void): void;
  onContinue(handler: () => void): void;
}

export function mountStartPanel(): StartPanel {
  const root = document.createElement("section");
  root.className = "panel start-panel";
  root.hidden = true;

  const title = document.createElement("p");
  title.textContent = "The Shop Floor";

  const seedLabel = document.createElement("label");
  seedLabel.htmlFor = "start-seed";
  seedLabel.textContent = "Seed";
  const seedInput = document.createElement("input");
  seedInput.id = "start-seed";
  seedInput.type = "number";
  seedInput.min = "0";
  seedInput.step = "1";
  seedInput.inputMode = "numeric";

  const startBtn = document.createElement("button");
  startBtn.type = "button";
  startBtn.className = "btn-primary";
  startBtn.textContent = "Start month";

  const continueBtn = document.createElement("button");
  continueBtn.type = "button";
  continueBtn.className = "btn-secondary";
  continueBtn.textContent = "Continue save";

  root.append(title, seedLabel, seedInput, startBtn, continueBtn);

  let onStartHandler: ((seed: number) => void) | null = null;
  let onContinueHandler: (() => void) | null = null;

  startBtn.addEventListener("click", () => {
    const seed = Number.parseInt(seedInput.value, 10);
    onStartHandler?.(Number.isFinite(seed) ? seed >>> 0 : 0);
  });

  continueBtn.addEventListener("click", () => {
    onContinueHandler?.();
  });

  return {
    root,
    show({ seed, canContinue }) {
      root.hidden = false;
      seedInput.value = String(seed);
      continueBtn.hidden = !canContinue;
    },
    hide() {
      root.hidden = true;
    },
    onStart(handler) {
      onStartHandler = handler;
    },
    onContinue(handler) {
      onContinueHandler = handler;
    },
  };
}