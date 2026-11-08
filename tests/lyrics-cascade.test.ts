import { describe, expect, it } from "vitest";
import { getLyricsCenteredScrollOffset, getLyricsEdgePadding, getLyricsInterpolatedScrollOffset } from "../lib/lyrics-cascade";
import { LYRICS_FOCUS_RATIO } from "../lib/lyrics-motion";

describe("continuous lyrics focus and scroll", () => {
  it("keeps the active lyric close to the top at a single 10% focus point", () => {
    expect(LYRICS_FOCUS_RATIO).toBe(0.1);
    const viewportHeight = 500;
    const lineCenter = 700;
    const scrollOffset = getLyricsCenteredScrollOffset(lineCenter, viewportHeight, 900);
    expect(scrollOffset).toBe(650);
    expect(lineCenter - scrollOffset).toBe(50);
  });

  it("clamps the active lyric to available content at both edges", () => {
    expect(getLyricsCenteredScrollOffset(30, 500, 900)).toBe(0);
    expect(getLyricsCenteredScrollOffset(1200, 500, 700)).toBe(700);
    expect(getLyricsCenteredScrollOffset(Number.NaN, 500, 700)).toBe(0);
  });

  it("moves the complete lyric list continuously between two LRCLIB timestamps", () => {
    expect(getLyricsInterpolatedScrollOffset(100, 220, 10, 12, 10)).toBe(100);
    expect(getLyricsInterpolatedScrollOffset(100, 220, 10, 12, 11)).toBe(160);
    expect(getLyricsInterpolatedScrollOffset(100, 220, 10, 12, 12)).toBe(220);
    expect(getLyricsInterpolatedScrollOffset(100, 220, 10, 12, 15)).toBe(220);
  });

  it("holds the current position when timestamps are invalid or identical", () => {
    expect(getLyricsInterpolatedScrollOffset(40, 80, 5, 5, 5)).toBe(40);
    expect(getLyricsInterpolatedScrollOffset(40, 80, 5, 7, Number.NaN)).toBe(40);
  });

  it("adds only the padding needed for the first and last row to reach focus", () => {
    expect(getLyricsEdgePadding(500)).toEqual({ paddingTop: 8, paddingBottom: 398 });
    expect(getLyricsEdgePadding(0)).toEqual({ paddingTop: 8, paddingBottom: 40 });
  });
});
