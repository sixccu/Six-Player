export const LYRICS_CASCADE_MAX_DISTANCE = 7;
export const LYRICS_CASCADE_STEP_MS = 90;
export const LYRICS_CASCADE_RISE_PX = 14;

/** Delay, in milliseconds, for an upcoming lyric row to begin its upward entrance. */
export function getLyricsCascadeDelay(lineIndex: number, activeIndex: number) {
  const distance = lineIndex - activeIndex;
  if (!Number.isInteger(lineIndex) || !Number.isInteger(activeIndex) || activeIndex < 0 || distance <= 0 || distance > LYRICS_CASCADE_MAX_DISTANCE) return 0;
  return distance * LYRICS_CASCADE_STEP_MS;
}

/** Scroll offset that centers the visually raised row, with normal edge clamping. */
export function getLyricsCenteredScrollOffset(lineCenter: number, viewportHeight: number, maxScroll: number) {
  const offset = lineCenter - LYRICS_CASCADE_RISE_PX - viewportHeight / 2;
  return Math.min(Math.max(0, maxScroll), Math.max(0, offset));
}
