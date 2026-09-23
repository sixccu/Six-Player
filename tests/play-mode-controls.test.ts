import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const playerSource = readFileSync(join(process.cwd(), "app", "(tabs)", "index.tsx"), "utf8");

describe("play mode controls", () => {
  it("does not expose shuffle in the player", () => {
    expect(playerSource).not.toContain("shuffleEnabled");
    expect(playerSource).not.toContain("toggleShuffle");
    expect(playerSource).not.toContain("ShuffleModeIcon");
  });

  it("repeats the current track when there is no real queue", () => {
    expect(playerSource).toContain("status?.didJustFinish === true");
    expect(playerSource).toContain("playbackQueue.length <= 1");
    expect(playerSource).toContain("playTrackRef.current(activeTrack, { openPlayer: false, autoPlay: true })");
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

  it("uses rounded styling for active mode buttons", () => {
    expect(playerSource).toContain("modeButtonActive: { borderRadius: 22");
  });
});
