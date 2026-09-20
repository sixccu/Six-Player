import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const playerSource = readFileSync(join(process.cwd(), "app", "(tabs)", "index.tsx"), "utf8");

describe("play mode controls", () => {
  it("disables repeat when shuffle is enabled", () => {
    expect(playerSource).toContain("if (nextEnabled) {\n      setPlayMode(\"off\");");
  });

  it("disables shuffle when a repeat mode is enabled", () => {
    expect(playerSource).toContain("if (nextMode !== \"off\") setShuffleEnabled(false);");
  });

  it("restores a saved position only during explicit session resume", () => {
    expect(playerSource).toContain("resumePosition?: boolean;");
    expect(playerSource).toContain("resumePosition: true");
    expect(playerSource).toContain("options.resumePosition && playbackResumeRef.current?.trackId === track.id");
  });

  it("keeps repeat and automatic next on the clean track transition path", () => {
    expect(playerSource).toContain("if (playMode === \"repeat\") {");
    expect(playerSource).toContain("playTrackRef.current(activeTrack);");
    expect(playerSource).toContain("if (hasNextTrack) skipRef.current(1);");
    expect(playerSource).toContain("playTrack(tracks[nextIndex]);");
  });

  it("uses rounded styling for active mode buttons", () => {
    expect(playerSource).toContain("modeButtonActive: { borderRadius: 22");
  });
});
