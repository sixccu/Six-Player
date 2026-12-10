import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getNextQueueIndex } from "../lib/playback-controls";
import { cyclePlaybackMode, getTrackEndAction } from "../lib/playback-modes";

const playerSource = readFileSync(join(process.cwd(), "app", "(tabs)", "index.tsx"), "utf8");

describe("play mode controls", () => {
  it("removes shuffle and keeps queue skips in normal order", () => {
    expect(playerSource).not.toContain("shuffleEnabled");
    expect(playerSource).not.toContain('name="shuffle"');
    expect(playerSource).toContain("getNextQueueIndex(safeIndex, availableTracks.length, direction, false)");
  });

  it("repeats only in repeat mode, advances only in auto mode, and stops in off mode", () => {
    expect(getTrackEndAction("off", true)).toBe("stop");
    expect(getTrackEndAction("off", false)).toBe("stop");
    expect(getTrackEndAction("auto", true)).toBe("next");
    expect(getTrackEndAction("auto", false)).toBe("stop");
    expect(getTrackEndAction("repeat", true)).toBe("repeat");
    expect(getTrackEndAction("repeat", false)).toBe("repeat");
    expect(playerSource).toContain("getTrackEndAction(playMode, hasNextTrack)");
    expect(playerSource).toContain('<DpiScaledIcon name="repeat" size={19}');
    expect(playerSource).toContain('{playMode === "repeat" && <DpiScaledText style={[styles.repeatOneBadge');
    expect(playerSource).toContain(">1</DpiScaledText>");
    expect(playerSource).toContain("setPlayMode(cyclePlaybackMode)");
    expect(playerSource).toContain('accessibilityLabel={playMode === "off" ? "Repetição desligada" : playMode === "auto" ? "Reproduzir próxima faixa da playlist" : "Repetir faixa atual"}');
    expect(playerSource).toContain("selectedFolderRef.current?.tracks.length ? selectedFolderRef.current.tracks : tracks");
    expect(playerSource.indexOf("setPlayMode(cyclePlaybackMode)")).toBeLessThan(playerSource.indexOf('accessibilityLabel="Favoritar faixa"'));
  });

  it("cycles off → playlist next → repeat current track → off", () => {
    expect(cyclePlaybackMode("off")).toBe("auto");
    expect(cyclePlaybackMode("auto")).toBe("repeat");
    expect(cyclePlaybackMode("repeat")).toBe("off");
    expect(getTrackEndAction(cyclePlaybackMode("off"), true)).toBe("next");
    expect(getTrackEndAction(cyclePlaybackMode("off"), false)).toBe("stop");
    expect(getTrackEndAction(cyclePlaybackMode("auto"), true)).toBe("repeat");
  });

  it("restores a saved position only during explicit session resume", () => {
    expect(playerSource).toContain("resumePosition?: boolean;");
    expect(playerSource).toContain("resumePosition: true");
    expect(playerSource).toContain("options.resumePosition && playbackResumeRef.current?.trackId === track.id");
  });

  it("uses the same clean transition path for repeat and automatic next", () => {
    expect(playerSource).toContain('if (endAction === "repeat")');
    expect(playerSource).toContain('else if (endAction === "next")');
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
