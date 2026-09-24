import { describe, expect, it, vi } from "vitest";

import { applyPlaybackRateWithPitchShift } from "../lib/playback-rate";

describe("applyPlaybackRateWithPitchShift", () => {
  it("shifts pitch while applying the normalized playback rate", () => {
    const player = {
      shouldCorrectPitch: false,
      setPlaybackRate: vi.fn(),
    };

    const appliedRate = applyPlaybackRateWithPitchShift(player, 1.756);

    expect(appliedRate).toBe(1.5);
    expect(player.shouldCorrectPitch).toBe(false);
    expect(player.setPlaybackRate).toHaveBeenCalledWith(1.5);
  });

  it("clamps unsupported values before applying them", () => {
    const player = {
      shouldCorrectPitch: false,
      setPlaybackRate: vi.fn(),
    };

    expect(applyPlaybackRateWithPitchShift(player, 4)).toBe(1.5);
    expect(player.setPlaybackRate).toHaveBeenCalledWith(1.5);
  });
});
