export interface Shell {
  readonly canvas: HTMLCanvasElement;
}

export function mountShell(root: HTMLElement): Shell {
  root.replaceChildren();

  const frame = document.createElement("div");
  frame.className = "frame";

  const header = document.createElement("header");
  header.className = "header";
  const title = document.createElement("h1");
  title.textContent = "The Shop Floor";
  header.append(title);

  const canvas = document.createElement("canvas");
  canvas.className = "floor";
  canvas.setAttribute("aria-label", "Factory floor");

  frame.append(header, canvas);
  root.append(frame);
  return { canvas };
}
