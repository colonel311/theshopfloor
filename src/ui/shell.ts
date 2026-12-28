export interface Shell {
  readonly canvas: HTMLCanvasElement;
  readonly stage: HTMLElement;
  readonly footer: HTMLElement;
}

export function mountShell(root: HTMLElement): Shell {
  root.replaceChildren();

  const frame = document.createElement("div");
  frame.className = "frame";

  const stage = document.createElement("div");
  stage.className = "stage";

  const canvas = document.createElement("canvas");
  canvas.className = "floor";
  canvas.setAttribute("aria-label", "Factory floor");

  const footer = document.createElement("footer");
  footer.className = "footer";

  stage.append(canvas);
  frame.append(stage, footer);
  root.append(frame);
  return { canvas, stage, footer };
}