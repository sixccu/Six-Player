import { LYRICS_FOCUS_RATIO } from "./lyrics-motion";

export const LYRICS_COMPACT_ROW_HEIGHT = 104;

/** Scroll offset that places the active row at one stable upper focus point. */
export function getLyricsCenteredScrollOffset(lineCenter: number, viewportHeight: number, maxScroll: number) {
  const desiredCenter = Math.max(0, viewportHeight) * LYRICS_FOCUS_RATIO;
  const safeOffset = Number.isFinite(lineCenter) ? lineCenter - desiredCenter : 0;
  const safeMax = Number.isFinite(maxScroll) ? Math.max(0, maxScroll) : 0;
  return Math.min(safeMax, Math.max(0, safeOffset));
}

/** Interpolate the whole lyric list between consecutive LRCLIB line timestamps. */
export function getLyricsInterpolatedScrollOffset(startOffset: number, endOffset: number, startTime: number, endTime: number, currentTime: number) {
  "worklet";
  const safeStart = Number.isFinite(startOffset) ? startOffset : 0;
  const safeEnd = Number.isFinite(endOffset) ? endOffset : safeStart;
  const progress = Number.isFinite(currentTime) && Number.isFinite(startTime) && Number.isFinite(endTime) && endTime > startTime
    ? Math.min(1, Math.max(0, (currentTime - startTime) / (endTime - startTime)))
    : 0;
  return safeStart + (safeEnd - safeStart) * progress;
}

/** Edge room lets the first and last rows reach the same upper focus position. */
export function getLyricsEdgePadding(viewportHeight: number) {
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) return { paddingTop: 8, paddingBottom: 40 };
  const desiredCenter = viewportHeight * LYRICS_FOCUS_RATIO;
  const halfRow = LYRICS_COMPACT_ROW_HEIGHT / 2;
  return {
    paddingTop: Math.max(8, desiredCenter - halfRow),
    paddingBottom: Math.max(40, viewportHeight - desiredCenter - halfRow),
  };
}

/** Keeps forward playback moving upward while allowing an intentional backward seek. */
export function getLyricsScrollTarget(desiredOffset: number, currentOffset: number, animatedOffset: number, maxScroll: number, allowBackward: boolean) {
  const safeMax = Number.isFinite(maxScroll) ? Math.max(0, maxScroll) : 0;
  const safeDesired = Number.isFinite(desiredOffset) ? Math.max(0, desiredOffset) : 0;
  const boundedDesired = Math.min(safeMax, safeDesired);
  if (allowBackward) return boundedDesired;
  const safeCurrent = Number.isFinite(currentOffset) ? Math.max(0, currentOffset) : 0;
  const safeAnimated = Number.isFinite(animatedOffset) ? Math.max(0, animatedOffset) : 0;
  return Math.min(safeMax, Math.max(boundedDesired, safeCurrent, safeAnimated));
}
