export const MIN_PLAYBACK_SPEED = 0.65;
export const MAX_PLAYBACK_SPEED = 1.5;
export const PLAYBACK_SPEED_STEP = 0.01;
export const PLAYBACK_SPEED_OPTIONS = [0.75, 1.25, 1.5] as const;

export type PlaybackSpeed = number;

export function normalizePlaybackSpeed(value: number): PlaybackSpeed {
  if (!Number.isFinite(value)) return 1;
  const clamped = Math.max(MIN_PLAYBACK_SPEED, Math.min(MAX_PLAYBACK_SPEED, value));
  return Number((Math.round(clamped / PLAYBACK_SPEED_STEP) * PLAYBACK_SPEED_STEP).toFixed(2));
}

export function playbackSpeedFromOffset(offset: number, width: number): PlaybackSpeed {
  if (!Number.isFinite(offset) || !Number.isFinite(width) || width <= 0) return 1;
  const ratio = Math.max(0, Math.min(1, offset / width));
  return normalizePlaybackSpeed(MIN_PLAYBACK_SPEED + ratio * (MAX_PLAYBACK_SPEED - MIN_PLAYBACK_SPEED));
}

export function playbackSpeedProgress(value: number): number {
  return (normalizePlaybackSpeed(value) - MIN_PLAYBACK_SPEED) / (MAX_PLAYBACK_SPEED - MIN_PLAYBACK_SPEED);
}

export function formatPlaybackSpeed(value: number): string {
  const speed = normalizePlaybackSpeed(value);
  return `${speed.toFixed(2).replace(/\.00$/, "").replace(/0$/, "")}×`;
}
