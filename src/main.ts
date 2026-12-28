import { floorLayout } from "./data/floor";
import { drawFloor } from "./render/floor";
import { mountDebug } from "./ui/debug";
import { mountShell } from "./ui/shell";
import "./style.css";

const root = document.querySelector("#app");
if (!(root instanceof HTMLElement)) {
  throw new Error("Missing #app");
}

const debug = new URLSearchParams(window.location.search).has("debug");
if (debug) {
  mountDebug(root);
} else {
  startFloor(root);
}

function startFloor(root: HTMLElement): void {
  const { canvas } = mountShell(root);
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Canvas 2D is unavailable");
  }
  const ctx: CanvasRenderingContext2D = context;

  function resize(): void {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function frame(timeMs: number): void {
    const rect = canvas.getBoundingClientRect();
    drawFloor(ctx, floorLayout, rect.width, rect.height, timeMs);
    requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener("resize", resize);
  requestAnimationFrame(frame);
}
