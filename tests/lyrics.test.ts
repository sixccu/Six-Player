import { describe, expect, it } from "vitest";
import { getActiveLyricIndex, parseLrc, parsePlainLyrics } from "../lib/lyrics-parser";

describe("lyrics parser", () => {
  it("parses and sorts timed LRC lines with repeated timestamps", () => {
    const lines = parseLrc("[00:04.50]Fim.\n[00:01.2][00:02.40]Começo.\n[ar:Artista]");
    expect(lines.map((line) => line.time)).toEqual([1.2, 2.4, 4.5]);
    expect(lines.map((line) => line.text)).toEqual(["Começo.", "Começo.", "Fim."]);
  });

  it("tracks the active line with a small synchronization tolerance", () => {
    const lines = parseLrc("[00:01.00]Um.\n[00:03.00]Dois.\n[00:05.00]Três.");
    expect(getActiveLyricIndex(lines, 0.9)).toBe(0);
    expect(getActiveLyricIndex(lines, 3.05)).toBe(1);
    expect(getActiveLyricIndex(lines, 5.1)).toBe(2);
  });

  it("splits multiple sentences in an LRC row without changing its timestamp", () => {
    const lines = parseLrc("[00:12.00]Uma frase! Outra frase? E uma terceira");
    expect(lines).toEqual([
      { time: 12, text: "Uma frase." },
      { time: 12, text: "Outra frase." },
      { time: 12, text: "E uma terceira." },
    ]);
    expect(getActiveLyricIndex(lines, 12.2)).toBe(0);
  });

  it("splits plain lyrics into one punctuated sentence per row", () => {
    expect(parsePlainLyrics("Primeira frase! Segunda frase?\nTerceira linha\n" )).toEqual([
      { time: -1, text: "Primeira frase." },
      { time: -1, text: "Segunda frase." },
      { time: -1, text: "Terceira linha." },
    ]);
  });
});
