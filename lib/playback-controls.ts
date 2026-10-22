export type SkipDirection = 1 | -1;

/**
 * Chooses the next queue index. Shuffle applies to forward skips and avoids
 * immediately choosing the currently playing item; previous remains reversible.
 */
export function getNextQueueIndex(
  currentIndex: number,
  queueLength: number,
  direction: SkipDirection,
  shuffleEnabled: boolean,
  random: () => number = Math.random,
): number {
  if (!Number.isFinite(queueLength) || queueLength <= 0) return -1;
  const length = Math.floor(queueLength);
  const normalizedCurrent = ((Math.floor(currentIndex) % length) + length) % length;
  if (length === 1) return 0;
  if (shuffleEnabled && direction === 1) {
    const candidates = Array.from({ length }, (_, index) => index).filter((index) => index !== normalizedCurrent);
    const sample = Math.max(0, Math.min(0.999999999, random()));
    return candidates[Math.floor(sample * candidates.length)] ?? normalizedCurrent;
  }
  return (normalizedCurrent + direction + length) % length;
}
