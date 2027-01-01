/** Shared motion tokens for UI transitions (CSS vars mirror these). */
export const MOTION_MS = {
  press: 90,
  exit: 150,
  micro: 150,
  ui: 180,
  stepper: 300,
  panel: 220,
  zoom: 260,
  bar: 280,
  splitBar: 250,
  forecast: 400,
  count: 600,
  overtoneDim: 400,
  fastFill: 150,
} as const;

export const EASE_OUT = "cubic-bezier(0.2, 0.8, 0.2, 1)";
export const EASE_IN = "cubic-bezier(0.4, 0, 1, 1)";

const FRAME_MS = 16;

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function readLeadingInt(text: string): number | null {
  const match = text.match(/-?\d+/);
  if (!match) {
    return null;
  }
  const n = Number.parseInt(match[0], 10);
  return Number.isFinite(n) ? n : null;
}

export interface TweenHandle {
  cancel(): void;
  retarget(to: number, durationMs?: number): void;
}

function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

/** Retargetable number tween; mid-animation retarget starts from the current value. */
export function tweenNumber(
  from: number,
  to: number,
  durationMs: number,
  onFrame: (value: number) => void,
  onDone?: () => void,
  ease: (t: number) => number = easeOutCubic,
): TweenHandle {
  const noOp: TweenHandle = {
    cancel() {},
    retarget(to) {
      onFrame(to);
      onDone?.();
    },
  };

  if (durationMs <= 0 || from === to) {
    onFrame(to);
    onDone?.();
    return noOp;
  }
  if (prefersReducedMotion()) {
    onFrame(to);
    onDone?.();
    return noOp;
  }

  let start = from;
  let end = to;
  let dur = durationMs;
  let startTime = 0;
  let timer = 0;
  let cancelled = false;

  const tick = () => {
    if (cancelled) {
      return;
    }
    const now = performance.now();
    if (startTime === 0) {
      startTime = now;
    }
    const elapsed = now - startTime;
    const t = Math.min(1, elapsed / dur);
    const eased = ease(t);
    const value = start + (end - start) * eased;
    onFrame(t < 1 ? value : end);
    if (t < 1) {
      timer = globalThis.setTimeout(tick, FRAME_MS) as unknown as number;
    } else {
      onDone?.();
    }
  };

  timer = globalThis.setTimeout(tick, 0) as unknown as number;

  return {
    cancel() {
      cancelled = true;
      globalThis.clearTimeout(timer);
    },
    retarget(nextTo, nextDuration = durationMs) {
      if (nextTo === end && !cancelled) {
        return;
      }
      const now = performance.now();
      const elapsed = startTime === 0 ? 0 : now - startTime;
      const t = Math.min(1, elapsed / dur);
      const eased = ease(t);
      start = start + (end - start) * eased;
      end = nextTo;
      startTime = now;
      dur = nextDuration;
      cancelled = false;
      globalThis.clearTimeout(timer);
      timer = globalThis.setTimeout(tick, 0) as unknown as number;
    },
  };
}
