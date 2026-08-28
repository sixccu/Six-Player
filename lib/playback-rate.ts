import { normalizePlaybackSpeed, type PlaybackSpeed } from "./playback-speed";

export type PitchCorrectingAudioPlayer = {
  shouldCorrectPitch: boolean;
  setPlaybackRate: (rate: number, pitchCorrectionQuality?: "low" | "medium" | "high") => void;
};

/**
 * Applies a playback rate with natural pitch shifting.
 * The pitch follows the rate, so voices become higher when accelerated and lower when slowed.
 */
export function applyPlaybackRateWithPitchShift(
  player: PitchCorrectingAudioPlayer,
  rate: number,
): PlaybackSpeed {
  const normalizedRate = normalizePlaybackSpeed(rate);
  player.shouldCorrectPitch = false;
  player.setPlaybackRate(normalizedRate);
  return normalizedRate;
}
