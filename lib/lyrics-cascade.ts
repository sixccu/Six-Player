export const LYRICS_CASCADE_MAX_DISTANCE = 5;
export const LYRICS_CASCADE_STEP_MS = 90;

/** Delay, in milliseconds, for an upcoming lyric row to begin its upward entrance. */
export function getLyricsCascadeDelay(lineIndex: number, activeIndex: number) {
  const distance = lineIndex - activeIndex;
  if (!Number.isInteger(lineIndex) || !Number.isInteger(activeIndex) || activeIndex < 0 || distance <= 0 || distance > LYRICS_CASCADE_MAX_DISTANCE) return 0;
  return distance * LYRICS_CASCADE_STEP_MS;
}
