import { describe, expect, it, vi } from "vitest";

import { applyPitchPreservingPlaybackRate } from "../lib/playback-rate";

describe("applyPitchPreservingPlaybackRate", () => {
  it("preserves pitch while applying the normalized playback rate", () => {
    const player = {
      shouldCorrectPitch: false,
      setPlaybackRate: vi.fn(),
    };

    const appliedRate = applyPitchPreservingPlaybackRate(player, 1.756);

    expect(appliedRate).toBe(1.76);
    expect(player.shouldCorrectPitch).toBe(true);
    expect(player.setPlaybackRate).toHaveBeenCalledWith(1.76, "high");
  });

  it("clamps unsupported values before applying them", () => {
    const player = {
      shouldCorrectPitch: false,
      setPlaybackRate: vi.fn(),
    };

    expect(applyPitchPreservingPlaybackRate(player, 4)).toBe(2);
    expect(player.setPlaybackRate).toHaveBeenCalledWith(2, "high");
  });
});
