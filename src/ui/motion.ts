/** Shared motion tokens for UI transitions (CSS vars mirror these). */
export const MOTION_MS = {
  press: 90,
  exit: 150,
  micro: 150,
  ui: 180,
  panel: 220,
  zoom: 260,
  bar: 280,
  forecast: 250,
  count: 600,
} as const;

export const EASE_OUT = "cubic-bezier(0.2, 0.8, 0.2, 1)";
export const EASE_IN = "cubic-bezier(0.4, 0, 1, 1)";

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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
  let raf = 0;
  let cancelled = false;

  const tick = (now: number) => {
    if (cancelled) {
      return;
    }
    if (startTime === 0) {
      startTime = now;
    }
    const elapsed = now - startTime;
    const t = Math.min(1, elapsed / dur);
    const eased = easeOutCubic(t);
    const value = start + (end - start) * eased;
    onFrame(t < 1 ? value : end);
    if (t < 1) {
      raf = requestAnimationFrame(tick);
    } else {
      onDone?.();
    }
  };

  raf = requestAnimationFrame(tick);

  return {
    cancel() {
      cancelled = true;
      cancelAnimationFrame(raf);
    },
    retarget(nextTo, nextDuration = durationMs) {
      if (nextTo === end && !cancelled) {
        return;
      }
      const now = performance.now();
      const elapsed = startTime === 0 ? 0 : now - startTime;
      const t = Math.min(1, elapsed / dur);
      const eased = easeOutCubic(t);
      start = start + (end - start) * eased;
      end = nextTo;
      startTime = now;
      dur = nextDuration;
      cancelled = false;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    },
  };
}