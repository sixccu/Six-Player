import { describe, expect, it } from "vitest";
import { getLyricsCascadeDelay, getLyricsCenteredScrollOffset, getLyricsEdgePadding, getLyricsScrollTarget, LYRICS_CASCADE_RISE_PX, shouldStartLyricsCascadeEntrance } from "../lib/lyrics-cascade";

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

  it("starts an upcoming row once and does not restart it on every forward line", () => {
    expect(shouldStartLyricsCascadeEntrance(null, 10, false, true)).toBe(true);
    expect(shouldStartLyricsCascadeEntrance(10, 11, true, true)).toBe(false);
    expect(shouldStartLyricsCascadeEntrance(11, 10, true, true)).toBe(true);
    expect(shouldStartLyricsCascadeEntrance(10, 11, false, false)).toBe(false);
  });

  it("places the translated active lyric in the upper third rather than at mid-screen", () => {
    const viewportHeight = 500;
    const lineCenter = 700;
    const scrollOffset = getLyricsCenteredScrollOffset(lineCenter, viewportHeight, 900);
    expect(scrollOffset).toBe(546);
    const visualLineCenter = lineCenter - LYRICS_CASCADE_RISE_PX - scrollOffset;
    expect(visualLineCenter).toBe(140);
    expect(visualLineCenter / viewportHeight).toBe(0.28);
  });

  it("does not move the lyric down while playback advances, but permits a backward seek", () => {
    expect(getLyricsScrollTarget(240, 300, 315, 900, false)).toBe(315);
    expect(getLyricsScrollTarget(240, 300, 315, 900, true)).toBe(240);
  });

  it("clamps centering at the beginning and end of the lyric list", () => {
    expect(getLyricsCenteredScrollOffset(100, 500, 900)).toBe(0);
    expect(getLyricsCenteredScrollOffset(1200, 500, 700)).toBe(700);
  });

  it("adds enough edge room to place first and last compact lines at the raised target", () => {
    expect(getLyricsEdgePadding(500)).toEqual({ paddingTop: 102, paddingBottom: 294 });
    expect(getLyricsEdgePadding(0)).toEqual({ paddingTop: 8, paddingBottom: 40 });
  });
});
