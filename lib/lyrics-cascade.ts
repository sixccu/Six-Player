export const LYRICS_CASCADE_MAX_DISTANCE = 7;
export const LYRICS_CASCADE_STEP_MS = 90;
export const LYRICS_CASCADE_RISE_PX = 14;
export const LYRICS_CASCADE_PREPARE_PX = 18;
export const LYRICS_CENTER_BIAS_PX = 190;
export const LYRICS_COMPACT_ROW_HEIGHT = 104;

/** Delay, in milliseconds, for an upcoming lyric row to begin its upward entrance. */
export function getLyricsCascadeDelay(lineIndex: number, activeIndex: number) {
  const distance = lineIndex - activeIndex;
  if (!Number.isInteger(lineIndex) || !Number.isInteger(activeIndex) || activeIndex < 0 || distance <= 0 || distance > LYRICS_CASCADE_MAX_DISTANCE) return 0;
  return distance * LYRICS_CASCADE_STEP_MS;
}

/** True only when a row newly enters the delayed cascade or playback seeks backward. */
export function shouldStartLyricsCascadeEntrance(previousActiveIndex: number | null, activeIndex: number, wasUpcoming: boolean, isUpcoming: boolean) {
  const movedBackward = previousActiveIndex !== null && activeIndex < previousActiveIndex;
  return isUpcoming && (!wasUpcoming || movedBackward);
}

/** Keeps automatic scrolling from reversing while playback advances; backward seeks may recenter freely. */
export function getLyricsScrollTarget(desiredOffset: number, currentOffset: number, animatedOffset: number, maxScroll: number, allowBackward: boolean) {
  const safeMax = Number.isFinite(maxScroll) ? Math.max(0, maxScroll) : 0;
  const safeDesired = Number.isFinite(desiredOffset) ? Math.max(0, desiredOffset) : 0;
  const boundedDesired = Math.min(safeMax, safeDesired);
  if (allowBackward) return boundedDesired;
  const safeCurrent = Number.isFinite(currentOffset) ? Math.max(0, currentOffset) : 0;
  const safeAnimated = Number.isFinite(animatedOffset) ? Math.max(0, animatedOffset) : 0;
  return Math.min(safeMax, Math.max(boundedDesired, safeCurrent, safeAnimated));
}

/** Scroll offset that places the translated active row near the upper third of the lyrics panel. */
export function getLyricsCenteredScrollOffset(lineCenter: number, viewportHeight: number, maxScroll: number) {
  const centerBias = Math.min(LYRICS_CENTER_BIAS_PX, viewportHeight * 0.22);
  const desiredCenter = viewportHeight / 2 - centerBias;
  const offset = lineCenter - LYRICS_CASCADE_RISE_PX - desiredCenter;
  return Math.min(Math.max(0, maxScroll), Math.max(0, offset));
}

/** Extra breathing room lets the first and last compact lyric rows reach the raised target. */
export function getLyricsEdgePadding(viewportHeight: number) {
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) return { paddingTop: 8, paddingBottom: 40 };
  const centerBias = Math.min(LYRICS_CENTER_BIAS_PX, viewportHeight * 0.22);
  const desiredCenter = viewportHeight / 2 - centerBias;
  return {
    paddingTop: Math.max(8, desiredCenter - LYRICS_COMPACT_ROW_HEIGHT / 2 + LYRICS_CASCADE_RISE_PX),
    paddingBottom: Math.max(40, viewportHeight - LYRICS_COMPACT_ROW_HEIGHT / 2 - LYRICS_CASCADE_RISE_PX - desiredCenter),
  };
}
