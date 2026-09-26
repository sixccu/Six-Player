export const COVER_SWIPE_DISTANCE_THRESHOLD = 56;
export const COVER_SWIPE_VERTICAL_RATIO = 1.05;

export type CoverSwipeAction = "show-lyrics" | "collapse-player";

export function isVerticalCoverSwipe(dx: number, dy: number) {
  return Math.abs(dy) >= 6 && Math.abs(dy) > Math.abs(dx) * COVER_SWIPE_VERTICAL_RATIO;
}

export function getCoverSwipeAction(dx: number, dy: number, velocityY = 0): CoverSwipeAction | null {
  if (!isVerticalCoverSwipe(dx, dy)) return null;
  const passedDistance = Math.abs(dy) >= COVER_SWIPE_DISTANCE_THRESHOLD;
  const passedFlick = Math.abs(velocityY) >= 0.75 && Math.abs(dy) >= 18;
  if (!passedDistance && !passedFlick) return null;
  return dy < 0 ? "show-lyrics" : "collapse-player";
}
