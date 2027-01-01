/** Wall-clock milliseconds per simulated hour during day playback. */
export const PLAYBACK_MS_PER_HOUR = {
  normal: 1000,
  slow: 2000,
  fast: 375,
} as const;

export type PlaybackMsPerHour =
  (typeof PLAYBACK_MS_PER_HOUR)[keyof typeof PLAYBACK_MS_PER_HOUR];