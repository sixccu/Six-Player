export const COVER_SWIPE_DISTANCE_THRESHOLD = 56;
export const COVER_SWIPE_VERTICAL_RATIO = 1.05;
export const COVER_SWIPE_HORIZONTAL_RATIO = 1.1;

export type CoverSwipeAction = "show-lyrics" | "collapse-player" | "next-track" | "previous-track";

export function isVerticalCoverSwipe(dx: number, dy: number) {
  return Math.abs(dy) >= 6 && Math.abs(dy) > Math.abs(dx) * COVER_SWIPE_VERTICAL_RATIO;
}

export function isHorizontalCoverSwipe(dx: number, dy: number) {
  return Math.abs(dx) >= 6 && Math.abs(dx) > Math.abs(dy) * COVER_SWIPE_HORIZONTAL_RATIO;
}

export function getCoverSwipeAction(dx: number, dy: number, velocityXOrY = 0, velocityY?: number): CoverSwipeAction | null {
  // Keep the old three-argument vertical call valid while accepting vx/vy for
  // the player responder's horizontal gestures.
  const velocityX = velocityY === undefined && dx === 0 ? 0 : velocityXOrY;
  const effectiveVelocityY = velocityY === undefined && dx === 0 ? velocityXOrY : velocityY ?? 0;
  if (isHorizontalCoverSwipe(dx, dy)) {
    const passedDistance = Math.abs(dx) >= COVER_SWIPE_DISTANCE_THRESHOLD;
    const passedFlick = Math.abs(velocityX) >= 0.75 && Math.abs(dx) >= 18;
    if (passedDistance || passedFlick) return dx < 0 ? "next-track" : "previous-track";
  }
  if (!isVerticalCoverSwipe(dx, dy)) return null;
  const passedDistance = Math.abs(dy) >= COVER_SWIPE_DISTANCE_THRESHOLD;
  const passedFlick = Math.abs(effectiveVelocityY) >= 0.75 && Math.abs(dy) >= 18;
  if (!passedDistance && !passedFlick) return null;
  return dy < 0 ? "show-lyrics" : "collapse-player";
}
