export const LYRICS_CASCADE_MAX_DISTANCE = 7;
export const LYRICS_CASCADE_STEP_MS = 90;
export const LYRICS_CASCADE_RISE_PX = 14;
export const LYRICS_CASCADE_PREPARE_PX = 18;
export const LYRICS_CENTER_BIAS_PX = 36;
export const LYRICS_COMPACT_ROW_HEIGHT = 104;

/** Delay, in milliseconds, for an upcoming lyric row to begin its upward entrance. */
export function getLyricsCascadeDelay(lineIndex: number, activeIndex: number) {
  const distance = lineIndex - activeIndex;
  if (!Number.isInteger(lineIndex) || !Number.isInteger(activeIndex) || activeIndex < 0 || distance <= 0 || distance > LYRICS_CASCADE_MAX_DISTANCE) return 0;
  return distance * LYRICS_CASCADE_STEP_MS;
}

/** Scroll offset that centers the visually raised row, with normal edge clamping. */
export function getLyricsCenteredScrollOffset(lineCenter: number, viewportHeight: number, maxScroll: number) {
  const centerBias = Math.min(LYRICS_CENTER_BIAS_PX, viewportHeight * 0.08);
  const desiredCenter = viewportHeight / 2 - centerBias;
  const offset = lineCenter - LYRICS_CASCADE_RISE_PX - desiredCenter;
  return Math.min(Math.max(0, maxScroll), Math.max(0, offset));
}

/** Extra breathing room lets the first and last lyric rows reach the same raised center. */
export function getLyricsEdgePadding(viewportHeight: number) {
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) return { paddingTop: 8, paddingBottom: 40 };
  const centerBias = Math.min(LYRICS_CENTER_BIAS_PX, viewportHeight * 0.08);
  const desiredCenter = viewportHeight / 2 - centerBias;
  return {
    paddingTop: Math.max(8, desiredCenter - LYRICS_COMPACT_ROW_HEIGHT / 2 + LYRICS_CASCADE_RISE_PX),
    paddingBottom: Math.max(40, viewportHeight - LYRICS_COMPACT_ROW_HEIGHT / 2 - LYRICS_CASCADE_RISE_PX - desiredCenter),
  };
}
