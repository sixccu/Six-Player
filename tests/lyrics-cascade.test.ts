import { describe, expect, it } from "vitest";
import { getLyricsCenteredScrollOffset, getLyricsEdgePadding, getLyricsScrollTarget, getLyricsTextInset, getLyricsTopClip, LYRICS_COMPACT_ROW_HEIGHT, LYRICS_LINE_PADDING_H, LYRICS_PANEL_PADDING_H } from "../lib/lyrics-cascade";
import { LYRICS_FOCUS_RATIO } from "../lib/lyrics-motion";

describe("stable lyrics focus and scroll", () => {
  it("keeps the active lyric at a stable top focus point", () => {
    expect(LYRICS_FOCUS_RATIO).toBe(0.08);
    const viewportHeight = 500;
    const lineCenter = 700;
    const scrollOffset = getLyricsCenteredScrollOffset(lineCenter, viewportHeight, 900);
    expect(scrollOffset).toBe(660);
    expect(lineCenter - scrollOffset).toBe(40);
  });

  it("clamps the active lyric to the available content at both edges", () => {
    expect(getLyricsCenteredScrollOffset(30, 500, 900)).toBe(0);
    expect(getLyricsCenteredScrollOffset(1200, 500, 700)).toBe(700);
    expect(getLyricsCenteredScrollOffset(Number.NaN, 500, 700)).toBe(0);
  });

  it("never reverses automatic forward scrolling but allows a backward seek", () => {
    expect(getLyricsScrollTarget(240, 300, 315, 900, false)).toBe(315);
    expect(getLyricsScrollTarget(240, 300, 315, 900, true)).toBe(240);
    expect(getLyricsScrollTarget(340, 300, 315, 900, false)).toBe(340);
  });

  it("adds only the padding needed for the first and last row to reach focus", () => {
    expect(getLyricsEdgePadding(500)).toEqual({ paddingTop: 8, paddingBottom: 408 });
    expect(getLyricsEdgePadding(0)).toEqual({ paddingTop: 8, paddingBottom: 40 });
  });

  it("clips the top of the panel so the previous line never shows", () => {
    // O recorte superior calculado foi removido para não criar uma faixa grande.
    expect(getLyricsTopClip(500)).toBe(0);
    expect(getLyricsTopClip(0)).toBe(0);
    expect(getLyricsTopClip(1200)).toBe(0);
  });

  it("keeps a comfortable lateral inset so letters never touch the scroll edges", () => {
    expect(LYRICS_COMPACT_ROW_HEIGHT).toBe(104);
    expect(LYRICS_PANEL_PADDING_H).toBe(8);
    expect(LYRICS_LINE_PADDING_H).toBeGreaterThanOrEqual(14);
    const inset = getLyricsTextInset();
    expect(inset).toBe(22);
    expect(inset).toBeGreaterThanOrEqual(16);
    expect(inset).toBeLessThanOrEqual(22);
  });
});
