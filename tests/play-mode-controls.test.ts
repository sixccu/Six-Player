import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getNextQueueIndex } from "../lib/playback-controls";

const playerSource = readFileSync(join(process.cwd(), "app", "(tabs)", "index.tsx"), "utf8");

describe("play mode controls", () => {
  it("removes shuffle and keeps queue skips in normal order", () => {
    expect(playerSource).not.toContain("shuffleEnabled");
    expect(playerSource).not.toContain('name="shuffle"');
    expect(playerSource).toContain("getNextQueueIndex(safeIndex, availableTracks.length, direction, false)");
  });

  it("repeats the current track when repeat is active or there is no real queue", () => {
    expect(playerSource).toContain("status?.didJustFinish === true");
    expect(playerSource).toContain("playbackQueue.length <= 1");
    expect(playerSource).toContain("playTrackRef.current(activeTrack, { openPlayer: false, autoPlay: true })");
    expect(playerSource).toContain('name="repeat"');
    expect(playerSource).toContain('setPlayMode((mode) => mode === "repeat" ? "off" : "repeat")');
    expect(playerSource.indexOf('accessibilityLabel="Repetir faixa"')).toBeLessThan(playerSource.indexOf('accessibilityLabel="Favoritar faixa"'));
  });

  it("restores a saved position only during explicit session resume", () => {
    expect(playerSource).toContain("resumePosition?: boolean;");
    expect(playerSource).toContain("resumePosition: true");
    expect(playerSource).toContain("options.resumePosition && playbackResumeRef.current?.trackId === track.id");
  });

  it("keeps repeat and automatic next on the clean track transition path", () => {
    expect(playerSource).toContain("playMode === \"repeat\" || playbackQueue.length <= 1");
    expect(playerSource).toContain("void skipRef.current(1, false)");
    expect(playerSource).toContain("activeTrackRef.current = nextTrack;");
  });

  it("keeps previous-track navigation reversible while shuffle avoids the current song", () => {
    expect(getNextQueueIndex(1, 4, 1, true, () => 0)).toBe(0);
    expect(getNextQueueIndex(1, 4, 1, true, () => 0.99)).toBe(3);
    expect(getNextQueueIndex(0, 4, -1, true)).toBe(3);
    expect(getNextQueueIndex(0, 1, 1, true)).toBe(0);
  });
});
