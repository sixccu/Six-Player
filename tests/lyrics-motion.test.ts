import { describe, expect, it } from "vitest";
import { getLyricsBottomPadding, getLyricsCascadeDelay, getLyricsScrollTarget, getLyricsTransitionDuration, LYRICS_CASCADE_MAX_MS, LYRICS_CASCADE_STEP_MS, LYRICS_FOCUS_RATIO } from "../lib/lyrics-motion";

describe("lyrics motion", () => {
  it("keeps the active line near the very top of the lyrics viewport", () => {
    expect(LYRICS_FOCUS_RATIO).toBe(0.1);
    expect(getLyricsScrollTarget(400, 500, 1000)).toBe(350);
  });

  it("clamps the top-focused scroll target to content bounds", () => {
    expect(getLyricsScrollTarget(40, 500, 1000)).toBe(0);
    expect(getLyricsScrollTarget(2000, 500, 300)).toBe(300);
    expect(getLyricsScrollTarget(2000, 500, -20)).toBe(0);
  });

  it("reserves enough trailing scroll space for the final lyric to reach the same top focus", () => {
    expect(getLyricsBottomPadding(500, 72)).toBeCloseTo(418);
    expect(getLyricsBottomPadding(100, 72)).toBe(72);
  });

  it("makes each later lyric rise take a little longer, with a safe upper bound", () => {
    const durations = [0, 1, 2, 3].map(getLyricsTransitionDuration);
    expect(durations).toEqual([360, 392, 424, 456]);
    expect(durations.every((duration, index) => index === 0 || duration > durations[index - 1])).toBe(true);
    expect(getLyricsTransitionDuration(-1)).toBe(360);
    expect(getLyricsTransitionDuration(100)).toBe(900);
  });

  it("uses a visible stagger between lines without letting distant lines lag indefinitely", () => {
    expect(LYRICS_CASCADE_STEP_MS).toBeGreaterThanOrEqual(50);
    expect(getLyricsCascadeDelay(1)).toBe(60);
    expect(getLyricsCascadeDelay(3)).toBe(180);
    expect(getLyricsCascadeDelay(20)).toBe(LYRICS_CASCADE_MAX_MS);
    expect(LYRICS_CASCADE_MAX_MS).toBeLessThanOrEqual(420);
  });
});
