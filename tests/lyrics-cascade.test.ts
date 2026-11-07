import { describe, expect, it } from "vitest";
import { getLyricsCascadeDelay, getLyricsCenteredScrollOffset, getLyricsEdgePadding, LYRICS_CASCADE_RISE_PX } from "../lib/lyrics-cascade";

describe("staggered lyrics entrance", () => {
  it("delays each upcoming line more than the one before it", () => {
    const delays = [1, 2, 3, 4, 5, 6, 7].map((distance) => getLyricsCascadeDelay(10 + distance, 10));
    expect(delays).toEqual([90, 180, 270, 360, 450, 540, 630]);
    expect(delays.every((delay, index) => index === 0 || delay > delays[index - 1])).toBe(true);
  });

  it("does not delay the active/past lines or lines outside the short cascade window", () => {
    expect(getLyricsCascadeDelay(10, 10)).toBe(0);
    expect(getLyricsCascadeDelay(9, 10)).toBe(0);
    expect(getLyricsCascadeDelay(18, 10)).toBe(0);
    expect(getLyricsCascadeDelay(-1, 10)).toBe(0);
    expect(LYRICS_CASCADE_RISE_PX).toBe(14);
  });

  it("compensates for the upward row motion while keeping the active lyric centered", () => {
    const viewportHeight = 500;
    const lineCenter = 700;
    const scrollOffset = getLyricsCenteredScrollOffset(lineCenter, viewportHeight, 900);
    expect(scrollOffset).toBe(472);
    const visualLineCenter = lineCenter - LYRICS_CASCADE_RISE_PX - scrollOffset;
    expect(visualLineCenter).toBe(214);
    expect(visualLineCenter).toBeLessThan(viewportHeight / 2);
  });

  it("clamps centering at the beginning and end of the lyric list", () => {
    expect(getLyricsCenteredScrollOffset(100, 500, 900)).toBe(0);
    expect(getLyricsCenteredScrollOffset(1200, 500, 700)).toBe(700);
  });

  it("adds enough top and bottom room to center the first and last compact lines", () => {
    expect(getLyricsEdgePadding(500)).toEqual({ paddingTop: 176, paddingBottom: 220 });
    expect(getLyricsEdgePadding(0)).toEqual({ paddingTop: 8, paddingBottom: 40 });
  });
});
