import { describe, expect, it } from "vitest";
import { getActiveLyricIndex, getLyricProgress, parseLrc, parsePlainLyrics } from "../lib/lyrics-parser";

describe("lyrics parser", () => {
  it("parses and sorts timed LRC lines with repeated timestamps", () => {
    const lines = parseLrc("[00:04.50]Fim.\n[00:01.2][00:02.40]Começo.\n[ar:Artista]");
    expect(lines.map((line) => line.time)).toEqual([1.2, 2.4, 4.5]);
    expect(lines.map((line) => line.text)).toEqual(["Começo.", "Começo.", "Fim."]);
  });
  it("does not highlight a lyric before its timestamp and follows the exact track clock", () => {
    const lines = parseLrc("[00:01.00]Um.\n[00:03.00]Dois.\n[00:05.00]Três.");
    expect(getActiveLyricIndex(lines, 0.9)).toBe(-1);
    expect(getActiveLyricIndex(lines, 1)).toBe(0);
    expect(getActiveLyricIndex(lines, 3)).toBe(1);
    expect(getActiveLyricIndex(lines, 5)).toBe(2);
  });
  it("recomputes correctly after pauses, resumes and forward/backward seeks from the audio clock", () => {
    const lines = parseLrc("[00:01.00]One\n[00:02.25]Two\n[00:04.50]Three");
    const playbackClockSamples = [0.99, 1, 2.24, 2.25, 2.25, 4.5, 1.4, 0.99];
    expect(playbackClockSamples.map((time) => getActiveLyricIndex(lines, time))).toEqual([-1, 0, 0, 1, 1, 2, 0, -1]);
  });
  it("calculates a clamped progress fraction to the next lyric timestamp", () => {
    const lines = parseLrc("[00:01.00]Um.\n[00:03.00]Dois.\n[00:05.00]Três.");
    expect(getLyricProgress(lines, 0, 1)).toBe(0);
    expect(getLyricProgress(lines, 0, 2)).toBe(0.5);
    expect(getLyricProgress(lines, 0, 4)).toBe(1);
    expect(getLyricProgress(lines, -1, 2)).toBe(0);
  });
  it("splits multiple sentences in an LRC row without changing its timestamp", () => {
    const lines = parseLrc("[00:12.00]Uma frase! Outra frase? E uma terceira");
    expect(lines).toEqual([
      { time: 12, text: "Uma frase." },
      { time: 12, text: "Outra frase." },
      { time: 12, text: "E uma terceira." },
    ]);
    expect(getActiveLyricIndex(lines, 12)).toBe(0);
  });
  it("splits plain lyrics into one punctuated sentence per row", () => {
    expect(parsePlainLyrics("Primeira frase! Segunda frase?\nTerceira linha\n")).toEqual([
      { time: -1, text: "Primeira frase." },
      { time: -1, text: "Segunda frase." },
      { time: -1, text: "Terceira linha." },
    ]);
  });
});
