export interface PlaybackBar {
  readonly root: HTMLElement;
  onPause(handler: () => void): void;
  onPlay(handler: () => void): void;
  onSpeed(handler: (msPerDay: number) => void): void;
  setPlaying(playing: boolean): void;
}

export function mountPlaybackBar(): PlaybackBar {
  const root = document.createElement("div");
  root.className = "playback";

  const play = document.createElement("button");
  play.type = "button";
  play.className = "btn-primary playback-play";
  play.textContent = "Pause";

  const slow = document.createElement("button");
  slow.type = "button";
  slow.className = "btn-secondary";
  slow.textContent = "Slow";

  const fast = document.createElement("button");
  fast.type = "button";
  fast.className = "btn-secondary";
  fast.textContent = "Fast";

  root.append(play, slow, fast);

  let playing = true;
  let onPauseFn: (() => void) | null = null;
  let onPlayFn: (() => void) | null = null;
  let onSpeedFn: ((ms: number) => void) | null = null;

  play.addEventListener("click", () => {
    if (playing) {
      onPauseFn?.();
      playing = false;
      play.textContent = "Play";
    } else {
      onPlayFn?.();
      playing = true;
      play.textContent = "Pause";
    }
  });

  slow.addEventListener("click", () => onSpeedFn?.(1200));
  fast.addEventListener("click", () => onSpeedFn?.(350));

  return {
    root,
    onPause(fn) {
      onPauseFn = fn;
    },
    onPlay(fn) {
      onPlayFn = fn;
    },
    onSpeed(fn) {
      onSpeedFn = fn;
    },
    setPlaying(p) {
      playing = p;
      play.textContent = p ? "Pause" : "Play";
    },
  };
}