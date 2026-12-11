import type { AudioSample } from "./media3-player";

const MAX_ANALYSIS_FRAMES = 512;
const MIN_NORMALIZED_SIGNAL = 0.035;
const BASS_BIN_START = 1;
const BASS_BIN_END = 5;

type NumericSample = Pick<AudioSample, "channels">;

export type AudioReactivityState = {
  rmsFloor: number;
  rmsPeak: number;
  bassFloor: number;
  bassPeak: number;
  previousRms: number;
  previousBass: number;
  pulse: number;
  beatDirection: 1 | -1;
};

export type AudioReactivityMetrics = {
  rms: number;
  bassRms: number;
  normalizedRms: number;
  normalizedBass: number;
  attack: number;
  pulse: number;
  motion: number;
  signedMotion: number;
  hasSignal: boolean;
};

export function createAudioReactivityState(): AudioReactivityState {
  return {
    rmsFloor: 0.004,
    rmsPeak: 0.08,
    bassFloor: 0.002,
    bassPeak: 0.05,
    previousRms: 0,
    previousBass: 0,
    pulse: 0,
    beatDirection: 1,
  };
}

function clamp(value: number, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

function normalize(value: number, floor: number, peak: number) {
  return clamp((value - floor) / Math.max(peak - floor, 0.01));
}

function toMonoFrames(sample: NumericSample) {
  const channels = sample.channels
    .map((channel) => channel.frames)
    .filter((frames): frames is number[] => Array.isArray(frames) && frames.length > 0);
  if (channels.length === 0) return [];

  const frameCount = Math.min(...channels.map((frames) => frames.length));
  const stride = Math.max(1, Math.ceil(frameCount / MAX_ANALYSIS_FRAMES));
  const mono: number[] = [];
  for (let index = 0; index < frameCount; index += stride) {
    let sum = 0;
    for (const channel of channels) sum += Number.isFinite(channel[index]) ? channel[index] : 0;
    mono.push(sum / channels.length);
  }
  return mono;
}

function calculateRms(frames: number[]) {
  if (frames.length === 0) return 0;
  let mean = 0;
  for (const frame of frames) mean += frame;
  mean /= frames.length;

  let squareSum = 0;
  for (const frame of frames) {
    const centered = frame - mean;
    squareSum += centered * centered;
  }
  return Math.sqrt(squareSum / frames.length);
}

/**
 * Returns low-frequency energy from the real PCM waveform.
 * The Android expo-audio event exposes waveform samples, not FFT bins, so a
 * short real DFT over the first five bins is used for approximately 40-220 Hz
 * at the usual 44.1/48 kHz capture rates.
 */
function calculateBassRms(frames: number[]) {
  const length = frames.length;
  if (length < 16) return 0;

  let mean = 0;
  for (const frame of frames) mean += frame;
  mean /= length;

  let windowSum = 0;
  for (let index = 0; index < length; index += 1) {
    windowSum += 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / (length - 1));
  }
  if (windowSum <= 0) return 0;

  let powerSum = 0;
  let binCount = 0;
  const maxBin = Math.min(BASS_BIN_END, Math.floor(length / 2) - 1);
  for (let bin = BASS_BIN_START; bin <= maxBin; bin += 1) {
    let real = 0;
    let imaginary = 0;
    for (let index = 0; index < length; index += 1) {
      const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / (length - 1));
      const centered = frames[index] - mean;
      const angle = (2 * Math.PI * bin * index) / length;
      real += centered * window * Math.cos(angle);
      imaginary -= centered * window * Math.sin(angle);
    }
    const magnitude = (2 * Math.sqrt(real * real + imaginary * imaginary)) / windowSum;
    powerSum += magnitude * magnitude;
    binCount += 1;
  }
  return binCount > 0 ? Math.sqrt(powerSum / binCount) : 0;
}

export function analyzeAudioSample(
  sample: NumericSample,
  state: AudioReactivityState,
): AudioReactivityMetrics {
  const frames = toMonoFrames(sample);
  if (frames.length < 16) {
    state.pulse *= 0.82;
    return {
      rms: 0,
      bassRms: 0,
      normalizedRms: 0,
      normalizedBass: 0,
      attack: 0,
      pulse: state.pulse,
      motion: state.pulse * 0.7,
      signedMotion: state.beatDirection * state.pulse * 0.7,
      hasSignal: false,
    };
  }

  const rms = calculateRms(frames);
  const bassRms = calculateBassRms(frames);

  state.rmsFloor = state.rmsFloor * 0.995 + Math.min(rms, state.rmsFloor) * 0.005;
  state.rmsPeak = Math.max(rms, state.rmsPeak * 0.995, state.rmsFloor + 0.025);
  state.bassFloor = state.bassFloor * 0.992 + Math.min(bassRms, state.bassFloor) * 0.008;
  state.bassPeak = Math.max(bassRms, state.bassPeak * 0.992, state.bassFloor + 0.015);

  const normalizedRms = normalize(rms, state.rmsFloor, state.rmsPeak);
  const normalizedBass = normalize(bassRms, state.bassFloor, state.bassPeak);
  const rmsRise = Math.max(0, normalizedRms - state.previousRms);
  const bassRise = Math.max(0, normalizedBass - state.previousBass);
  const attack = clamp(bassRise * 3.2 + rmsRise * 0.9);
  const hasSignal = normalizedRms >= MIN_NORMALIZED_SIGNAL || normalizedBass >= MIN_NORMALIZED_SIGNAL;
  const isBeat = hasSignal && attack >= 0.035 && (normalizedBass >= 0.06 || normalizedRms >= 0.14);

  if (isBeat) {
    state.beatDirection = state.beatDirection === 1 ? -1 : 1;
    const targetPulse = clamp(0.24 + attack * 0.9 + normalizedBass * 0.18);
    state.pulse = Math.max(state.pulse * 0.72, targetPulse);
  } else {
    state.pulse *= 0.86;
  }

  state.previousRms = normalizedRms;
  state.previousBass = normalizedBass;
  const motion = clamp(state.pulse * 0.8 + normalizedBass * 0.1);
  return {
    rms,
    bassRms,
    normalizedRms,
    normalizedBass,
    attack,
    pulse: state.pulse,
    motion,
    signedMotion: state.beatDirection * motion,
    hasSignal,
  };
}
