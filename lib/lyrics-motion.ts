export const LYRICS_FOCUS_RATIO = 0.18;

const FIRST_LINE_TRANSITION_MS = 360;
const PER_LINE_TRANSITION_INCREMENT_MS = 32;
const MAX_LINE_TRANSITION_MS = 900;

/** Place the active lyric near the top while keeping the scroll offset within content bounds. */
export function getLyricsScrollTarget(lineCenter: number, viewportHeight: number, maxScroll: number): number {
  const focusOffset = Math.max(0, maxScroll);
  const topFocusY = Math.max(0, viewportHeight) * LYRICS_FOCUS_RATIO;
  return Math.min(focusOffset, Math.max(0, lineCenter - topFocusY));
}

/** Reserve enough trailing room for the final line to reach the same upper focus position. */
export function getLyricsBottomPadding(viewportHeight: number, minimumPadding: number): number {
  const spaceNeededAfterLastLine = Math.max(0, viewportHeight) * (1 - LYRICS_FOCUS_RATIO) - 32;
  return Math.max(Math.max(0, minimumPadding), spaceNeededAfterLastLine);
}

/** Each following lyric gets a slightly longer rise, capped so a long song never becomes sluggish. */
export function getLyricsTransitionDuration(lineIndex: number): number {
  const safeIndex = Number.isFinite(lineIndex) ? Math.max(0, Math.floor(lineIndex)) : 0;
  return Math.min(FIRST_LINE_TRANSITION_MS + safeIndex * PER_LINE_TRANSITION_INCREMENT_MS, MAX_LINE_TRANSITION_MS);
}
