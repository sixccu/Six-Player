import { describe, expect, it } from "vitest";
import { getActiveLyricIndex, getActiveLyricWordIndex, getLyricKaraokeSegments, getLyricProgress, getNextLyricTimestamp, parseLrc, parsePlainLyrics } from "../lib/lyrics-parser";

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
  it("follows the native audio positions at slow, normal and fast playback rates", () => {
    const lines = parseLrc("[00:01.00]One\n[00:03.00]Two\n[00:05.00]Three");
    const clockSamples = [
      { rate: 0.75, positions: [1, 1.75, 2.5, 3], expected: [0, 0, 0, 1] },
      { rate: 1, positions: [1, 2, 3, 5], expected: [0, 0, 1, 2] },
      { rate: 1.5, positions: [1, 2.5, 4, 5.5], expected: [0, 0, 1, 2] },
      { rate: 2, positions: [1, 3, 5, 7], expected: [0, 1, 2, 2] },
    ];
    for (const sample of clockSamples) {
      expect(sample.positions.map((time) => getActiveLyricIndex(lines, time)), `${sample.rate}x`).toEqual(sample.expected);
    }
    expect([5, 5, 5].map((time) => getActiveLyricIndex(lines, time))).toEqual([2, 2, 2]);
    expect(getActiveLyricIndex(lines, 2)).toBe(0);
    const nextTrack = parseLrc("[00:02.00]New track");
    expect(getActiveLyricIndex(nextTrack, 0.5)).toBe(-1);
  });
  it("parses Enhanced LRC word timestamps and selects the exact word from playback time", () => {
    const lines = parseLrc("[00:01.00]<00:01.00>Never <00:01.42>gonna <00:01.88>give\n[00:03.00]you up");
    expect(lines[0].text).toBe("Never gonna give");
    expect(lines[0].words).toEqual([
      { time: 1, text: "Never " },
      { time: 1.42, text: "gonna " },
      { time: 1.88, text: "give" },
    ]);
    expect(getActiveLyricWordIndex(lines[0].words ?? [], 0.99)).toBe(-1);
    expect(getActiveLyricWordIndex(lines[0].words ?? [], 1.41)).toBe(0);
    expect(getActiveLyricWordIndex(lines[0].words ?? [], 1.42)).toBe(1);
    expect(getActiveLyricWordIndex(lines[0].words ?? [], 1.88)).toBe(2);
  });
  it("does not invent word timings for ordinary line-synced LRC", () => {
    const [line] = parseLrc("[00:12.00]A frase sem marcação de palavra.");
    expect(line.words).toBeUndefined();
    expect(getActiveLyricWordIndex(line.words ?? [], 13)).toBe(-1);
  });
  it("keeps invalid inline markers as literal text while honoring only valid word cues", () => {
    const [line] = parseLrc("[00:01.00]Intro <00:99.00>literal <00:02.00>voice");
    expect(line.text).toBe("Intro <00:99.00>literal voice");
    expect(line.words).toEqual([
      { time: 1, text: "Intro <00:99.00>literal " },
      { time: 2, text: "voice" },
    ]);
  });
  it("returns only actual next lyric timestamps for line-level fallback progress", () => {
    const lines = parseLrc("[00:01.00]A\n[00:01.00]B\n[00:03.50]C");
    expect(lines).toEqual([
      { time: 1, text: "A. B." },
      { time: 3.5, text: "C." },
    ]);
    expect(getNextLyricTimestamp(lines, 0)).toBe(3.5);
    expect(getNextLyricTimestamp(lines, 1)).toBeNull();
  });
  it("calculates line progress only between real lyric timestamps", () => {
    const lines = parseLrc("[00:01.00]Um.\n[00:03.00]Dois.\n[00:05.00]Três.");
    expect(getLyricProgress(lines, 0, 1)).toBe(0);
    expect(getLyricProgress(lines, 0, 2)).toBe(0.5);
    expect(getLyricProgress(lines, 0, 4)).toBe(1);
    expect(getLyricProgress(lines, 2, 6)).toBe(0);
    expect(getLyricProgress(lines, -1, 2)).toBe(0);
  });
  it("fills Enhanced LRC segments from actual word cues using the playback clock", () => {
    const lines = parseLrc("[00:01.00]<00:01.00>Never <00:01.42>gonna <00:01.88>give\n[00:03.00]you up");
    const halfwayThroughFirstWord = getLyricKaraokeSegments(lines, 0, 1.21);
    expect(halfwayThroughFirstWord[0].progress).toBeCloseTo(0.5);
    expect(halfwayThroughFirstWord[1].progress).toBe(0);
    const halfwayThroughSecondWord = getLyricKaraokeSegments(lines, 0, 1.65);
    expect(halfwayThroughSecondWord.map((segment) => segment.progress)).toEqual([1, 0.5, 0]);
  });
  it("estimates word timings inside the real line interval when word cues are absent", () => {
    const lines = parseLrc("[00:01.00]A line without word cues\n[00:03.00]The next line");
    const segments = getLyricKaraokeSegments(lines, 0, 2);
    // O branco acompanha as palavras, distribuídas por tamanho entre 1 s e 3 s.
    expect(segments.map((segment) => segment.text)).toEqual(["A ", "line ", "without ", "word ", "cues."]);
    expect(segments[0].progress).toBe(1);
    expect(segments[1].progress).toBe(1);
    expect(segments[2].progress).toBeGreaterThan(0);
    expect(segments[2].progress).toBeLessThan(1);
    expect(segments[3].progress).toBe(0);
    expect(segments[4].progress).toBe(0);
    expect(lines[0].words).toBeUndefined();
  });
  it("does not fabricate a fill interval after the final timestamp", () => {
    const lines = parseLrc("[00:01.00]Last lyric");
    expect(getLyricKaraokeSegments(lines, 0, 4)).toEqual([{ text: "Last lyric.", progress: 0 }]);
  });
  it("splits multiple sentences in an LRC row without changing its timestamp", () => {
    const lines = parseLrc("[00:12.00]Uma frase! Outra frase? E uma terceira");
    expect(lines).toEqual([
      { time: 12, text: "Uma frase. Outra frase. E uma terceira." },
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
