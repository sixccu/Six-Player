export const PLAYER_DISMISS_DISTANCE_THRESHOLD = 8;
export const PLAYER_DISMISS_VERTICAL_RATIO = 1.1;

export function isPlayerDismissGesture(dx: number, dy: number) {
  return dy >= PLAYER_DISMISS_DISTANCE_THRESHOLD && dy > Math.abs(dx) * PLAYER_DISMISS_VERTICAL_RATIO;
}
