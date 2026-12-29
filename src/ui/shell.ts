export interface Shell {
  readonly canvas: HTMLCanvasElement;
  readonly stage: HTMLElement;
  readonly footer: HTMLElement;
  readonly crtGlass: HTMLElement;
}

export function mountShell(root: HTMLElement): Shell {
  root.replaceChildren();

  const bezel = document.createElement("div");
  bezel.className = "crt-bezel";

  const glass = document.createElement("div");
  glass.className = "crt-glass";

  const frame = document.createElement("div");
  frame.className = "frame";

  const stage = document.createElement("div");
  stage.className = "stage";

  const canvas = document.createElement("canvas");
  canvas.className = "floor";
  canvas.setAttribute("aria-label", "Factory floor");

  const scanlines = document.createElement("div");
  scanlines.className = "scanlines";
  scanlines.setAttribute("aria-hidden", "true");

  const vignette = document.createElement("div");
  vignette.className = "vignette";
  vignette.setAttribute("aria-hidden", "true");

  const footer = document.createElement("footer");
  footer.className = "footer";

  stage.append(canvas);
  glass.append(frame, scanlines, vignette);
  frame.append(stage, footer);
  bezel.append(glass);
  root.append(bezel);
  return { canvas, stage, footer, crtGlass: glass };
}