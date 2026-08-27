import { describe, expect, it } from "vitest";
import { analyzeAudioSample, createAudioReactivityState } from "../lib/audio-reactivity";

function sineWave(bin: number, length = 128, amplitude = 0.6) {
  return Array.from({ length }, (_, index) => amplitude * Math.sin((2 * Math.PI * bin * index) / length));
}

function sample(frames: number[], timestamp: number) {
  return { channels: [{ frames }], timestamp };
}

describe("audio reactivity", () => {
  it("measures more bass energy for a low-frequency waveform than for a high-frequency waveform", () => {
    const lowState = createAudioReactivityState();
    const highState = createAudioReactivityState();
    const low = analyzeAudioSample(sample(sineWave(2), 0), lowState);
    const high = analyzeAudioSample(sample(sineWave(20), 0), highState);

    expect(low.bassRms).toBeGreaterThan(high.bassRms * 3);
  });

  it("creates a stronger pulse from a real bass attack and decays on silence", () => {
    const state = createAudioReactivityState();
    analyzeAudioSample(sample(new Array(128).fill(0), 0), state);
    const hit = analyzeAudioSample(sample(sineWave(2, 128, 0.9), 0.02), state);
    const quiet = analyzeAudioSample(sample(new Array(128).fill(0), 0.04), state);

    expect(hit.hasSignal).toBe(true);
    expect(hit.attack).toBeGreaterThan(0);
    expect(hit.pulse).toBeGreaterThanOrEqual(0.24);
    expect(quiet.pulse).toBeLessThan(hit.pulse);
  });
});
