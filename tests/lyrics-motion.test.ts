import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  getLyricsBottomPadding,
  getLyricsActiveOpacity,
  getLyricsCascadeDelay,
  getLyricsLineOpacity,
  getLyricsPastOpacity,
  getLyricsScrollTarget,
  getLyricsTransitionDuration,
  LYRICS_CASCADE_MAX_MS,
  LYRICS_CASCADE_STEP_MS,
  LYRICS_FOCUS_RATIO,
  LYRICS_KARAOKE_FILLED_COLOR,
  LYRICS_KARAOKE_WAITING_COLOR,
  LYRICS_MIN_LINE_OPACITY,
  LYRICS_PAST_LINE_OPACITY,
  LYRICS_OPACITY_ACTIVE,
  LYRICS_OPACITY_FAR,
  LYRICS_OPACITY_IDLE,
  LYRICS_OPACITY_MID,
  LYRICS_OPACITY_NEAR,
  LYRICS_OPACITY_UNSYNCED,
  LYRICS_TEXT_SHADOW_COLOR,
  LYRICS_TEXT_SHADOW_OFFSET,
  LYRICS_TEXT_SHADOW_RADIUS,
} from "../lib/lyrics-motion";
import { LYRICS_LINE_PADDING_H, getLyricsTextInset } from "../lib/lyrics-cascade";

describe("lyrics motion", () => {
  it("keeps the active line below the upper lyrics crop", () => {
    expect(LYRICS_FOCUS_RATIO).toBe(0.14);
    expect(getLyricsScrollTarget(400, 500, 1000)).toBe(330);
  });

  it("clamps the top-focused scroll target to content bounds", () => {
    expect(getLyricsScrollTarget(40, 500, 1000)).toBe(0);
    expect(getLyricsScrollTarget(2000, 500, 300)).toBe(300);
    expect(getLyricsScrollTarget(2000, 500, -20)).toBe(0);
  });

  it("reserves enough trailing scroll space for the final lyric to reach the same focus", () => {
    expect(getLyricsBottomPadding(500, 72)).toBeCloseTo(398);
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

describe("lyrics legibility over the animated wallpaper", () => {
  it("fades passed lyrics directionally while keeping them readable", () => {
    expect(LYRICS_OPACITY_ACTIVE).toBe(1);
    expect(LYRICS_OPACITY_NEAR).toBeCloseTo(0.2);
    expect(LYRICS_OPACITY_MID).toBeCloseTo(0.2);
    expect(LYRICS_OPACITY_FAR).toBeCloseTo(0.2);
    expect(LYRICS_MIN_LINE_OPACITY).toBeCloseTo(0);

    expect(getLyricsLineOpacity(3, 3, true)).toBe(1);
    expect(getLyricsLineOpacity(4, 3, true)).toBeCloseTo(0.2);
    expect(getLyricsLineOpacity(2, 3, true)).toBeCloseTo(LYRICS_PAST_LINE_OPACITY);
    expect(getLyricsLineOpacity(5, 3, true)).toBeCloseTo(0.2);
    expect(getLyricsLineOpacity(9, 3, true)).toBeCloseTo(0.2);
    expect(getLyricsLineOpacity(0, 40, true)).toBeGreaterThanOrEqual(LYRICS_MIN_LINE_OPACITY);
    expect(getLyricsActiveOpacity(0)).toBeCloseTo(0.6);
    expect(getLyricsActiveOpacity(0.5)).toBeCloseTo(0.8);
    expect(getLyricsActiveOpacity(1)).toBeCloseTo(1);
    expect(getLyricsActiveOpacity(Number.NaN)).toBeCloseTo(0.6);
    expect(getLyricsPastOpacity(0)).toBeCloseTo(0.2);
    expect(getLyricsPastOpacity(1)).toBeCloseTo(0.2);
    expect(getLyricsPastOpacity(2)).toBeCloseTo(0.2);
  });

  it("never dims any line below the floor, even outside the synced timeline", () => {
    const cases: Array<[number, number, boolean]> = [
      [0, -1, true],
      [5, -1, true],
      [0, Number.NaN, true],
      [0, Number.POSITIVE_INFINITY, true],
      [0, 0, false],
      [7, 2, false],
    ];
    for (const [index, activeIndex, synced] of cases) {
      expect(getLyricsLineOpacity(index, activeIndex, synced)).toBeGreaterThanOrEqual(LYRICS_MIN_LINE_OPACITY);
    }
    expect(LYRICS_OPACITY_IDLE).toBeGreaterThanOrEqual(LYRICS_MIN_LINE_OPACITY);
    expect(getLyricsLineOpacity(2, -1, false)).toBeCloseTo(LYRICS_OPACITY_UNSYNCED);
    expect(LYRICS_OPACITY_UNSYNCED).toBeCloseTo(0.2);
  });

  it("defines a dark text shadow and a more readable waiting karaoke color", () => {
    expect(LYRICS_TEXT_SHADOW_COLOR).toBe("rgba(0,0,0,0.55)");
    expect(LYRICS_TEXT_SHADOW_RADIUS).toBe(8);
    expect(LYRICS_TEXT_SHADOW_OFFSET).toEqual({ width: 0, height: 2 });
    expect(LYRICS_KARAOKE_FILLED_COLOR).toBe("#FFFFFF");
    expect(LYRICS_KARAOKE_WAITING_COLOR).toBe("rgba(255,255,255,0.62)");
  });

  it("keeps the Build #5 lyric motion scaled without clipping the scroll edges", () => {
    const source = readFileSync("components/player-lyrics.tsx", "utf8");
    expect(source).toContain("targetScale = 1");
    expect(source).toContain("scale: scale.value");
    expect(source).toContain("verticalOffset.value");
    expect(source).toContain("removeClippedSubviews={false}");
    expect(LYRICS_LINE_PADDING_H).toBeGreaterThanOrEqual(14);
    expect(getLyricsTextInset()).toBeGreaterThanOrEqual(16);
    expect(getLyricsTextInset()).toBeLessThanOrEqual(22);
  });

  it("keeps the clock input stable for non-active lines", () => {
    const source = readFileSync("components/player-lyrics.tsx", "utf8");
    expect(source).toContain("const nextTimes = useMemo");
    expect(source).toContain("const lineCurrentTime = index === activeIndex ? currentTime ?? 0 : 0");
    expect(source).not.toContain("lines.slice(index + 1).find");
  });
});
