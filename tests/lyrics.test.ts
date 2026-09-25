import { describe, expect, it } from "vitest";
import { getActiveLyricIndex, parseLrc, parsePlainLyrics } from "../lib/lyrics-parser";

describe("lyrics parser", () => {
  it("parses and sorts timed LRC lines with repeated timestamps", () => {
    const lines = parseLrc("[00:04.50]Fim\n[00:01.2][00:02.40]Começo\n[ar:Artista]");
    expect(lines.map((line) => line.time)).toEqual([1.2, 2.4, 4.5]);
    expect(lines.map((line) => line.text)).toEqual(["Começo", "Começo", "Fim"]);
  });

  it("tracks the active line with a small synchronization tolerance", () => {
    const lines = parseLrc("[00:01.00]Um\n[00:03.00]Dois\n[00:05.00]Três");
    expect(getActiveLyricIndex(lines, 0.9)).toBe(0);
    expect(getActiveLyricIndex(lines, 3.05)).toBe(1);
    expect(getActiveLyricIndex(lines, 5.1)).toBe(2);
  });

  it("keeps plain lyrics readable when no timestamps exist", () => {
    expect(parsePlainLyrics("Primeira linha\n\nSegunda linha")).toEqual([
      { time: -1, text: "Primeira linha" },
      { time: -1, text: "Segunda linha" },
    ]);
  });
});
