import { normalizePlaybackSpeed, type PlaybackSpeed } from "./playback-speed";

export type PitchCorrectingAudioPlayer = {
  shouldCorrectPitch: boolean;
  setPlaybackRate: (rate: number, pitchCorrectionQuality?: "low" | "medium" | "high") => void;
};

/**
 * Applies a playback rate while keeping the original musical pitch.
 * Android uses `shouldCorrectPitch`/`preservesPitch`; Web and iOS also receive
 * the high-quality correction hint through the optional second argument.
 */
export function applyPitchPreservingPlaybackRate(
  player: PitchCorrectingAudioPlayer,
  rate: number,
): PlaybackSpeed {
  const normalizedRate = normalizePlaybackSpeed(rate);
  player.shouldCorrectPitch = true;
  player.setPlaybackRate(normalizedRate, "high");
  return normalizedRate;
}
