import { describe, expect, it } from "vitest";
import { planLyricsClockTransition, type LyricsClockSample } from "../lib/lyrics-clock";

const previous: LyricsClockSample = { trackId: "track-a", time: 10, wallTime: 1_000 };

describe("native-clock lyrics interpolation", () => {
  it("uses the elapsed time between real native samples at slow, normal and fast rates", () => {
    for (const rate of [0.75, 1, 1.5, 2]) {
      const next = { trackId: "track-a", time: 10 + 0.2 * rate, wallTime: 1_200 };
      expect(planLyricsClockTransition(previous, next, true, false, rate)).toEqual({
        sample: next,
        shouldAnimate: true,
        durationMs: 200,
      });
    }
  });

  it("snaps to the native clock immediately while paused or seeking", () => {
    const next = { trackId: "track-a", time: 11, wallTime: 1_200 };
    expect(planLyricsClockTransition(previous, next, false, false, 1)).toEqual({ sample: next, shouldAnimate: false, durationMs: 0 });
    expect(planLyricsClockTransition(previous, next, true, true, 1)).toEqual({ sample: next, shouldAnimate: false, durationMs: 0 });
  });

  it("snaps on track changes and backward or discontinuous forward seeks", () => {
    expect(planLyricsClockTransition(previous, { trackId: "track-b", time: 0, wallTime: 1_200 }, true, false, 1).shouldAnimate).toBe(false);
    expect(planLyricsClockTransition(previous, { trackId: "track-a", time: 9, wallTime: 1_200 }, true, false, 1).shouldAnimate).toBe(false);
    expect(planLyricsClockTransition(previous, { trackId: "track-a", time: 11.5, wallTime: 1_200 }, true, false, 1).shouldAnimate).toBe(false);
  });

  it("snaps instead of extrapolating after a delayed or out-of-order status event", () => {
    expect(planLyricsClockTransition(previous, { trackId: "track-a", time: 10.5, wallTime: 1_500 }, true, false, 1).shouldAnimate).toBe(false);
    expect(planLyricsClockTransition(previous, { trackId: "track-a", time: 10.01, wallTime: 1_010 }, true, false, 1).shouldAnimate).toBe(false);
  });
});
