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
    // "auto" toca a playlist inteira em loop: a última faixa volta para a primeira.
    expect(getTrackEndAction("auto", false)).toBe("next");
    expect(getTrackEndAction("repeat", true)).toBe("repeat");
    expect(getTrackEndAction("repeat", false)).toBe("repeat");
    expect(playerSource).toContain("const nativeRepeatMode = getNativeRepeatMode(mode);");
    // A fila nativa sempre leva a pasta inteira (notificação com próxima/anterior
    // e metadados certos em segundo plano); o serviço pausa no fim no modo "off".
    expect(playerSource).toContain("const queueTracks = playlistTracks.length > 0 ? playlistTracks : [{ ...track, uri: resolvedUri }];");
    expect(playerSource).toContain("void audioPlayer.setRepeatMode(getNativeRepeatMode(playMode));");
    expect(playerSource).toContain('<DpiScaledIcon name="repeat" size={19}');
    expect(playerSource).toContain('{playMode === "repeat" && <DpiScaledText style={[styles.repeatOneBadge');
    expect(playerSource).toContain(">1</DpiScaledText>");
    expect(playerSource).toContain("setPlayMode(cyclePlaybackMode)");
    expect(playerSource).toContain("accessibilityLabel={getPlaybackModeLabel(playMode)}");
    expect(playerSource.indexOf("setPlayMode(cyclePlaybackMode)")).toBeLessThan(playerSource.indexOf('accessibilityLabel="Favoritar faixa"'));
  });

  it("cycles off → playlist next → repeat current track → off", () => {
    expect(cyclePlaybackMode("off")).toBe("auto");
    expect(cyclePlaybackMode("auto")).toBe("repeat");
    expect(cyclePlaybackMode("repeat")).toBe("off");
    expect(getTrackEndAction(cyclePlaybackMode("off"), true)).toBe("next");
    expect(getTrackEndAction(cyclePlaybackMode("off"), false)).toBe("next");
    expect(getTrackEndAction(cyclePlaybackMode("auto"), true)).toBe("repeat");
  });

  it("restores a saved position only during explicit session resume", () => {
    expect(playerSource).toContain("resumePosition?: boolean;");
    expect(playerSource).toContain("resumePosition: true");
    expect(playerSource).toContain("options.resumePosition && playbackResumeRef.current?.trackId === track.id");
  });

  it("delegates repeat and automatic next to the native Media3 queue", () => {
    expect(playerSource).toContain("setNativeQueue");
    expect(playerSource).toContain("const nativeRepeatMode = getNativeRepeatMode(mode);");
    expect(playerSource).toContain("nativeQueueConfiguredRef.current = true;");
    expect(playerSource).not.toContain("finishTrackRef");
  });

  it("keeps previous-track navigation reversible while shuffle avoids the current song", () => {
    expect(getNextQueueIndex(1, 4, 1, true, () => 0)).toBe(0);
    expect(getNextQueueIndex(1, 4, 1, true, () => 0.99)).toBe(3);
    expect(getNextQueueIndex(0, 4, -1, true)).toBe(3);
    expect(getNextQueueIndex(0, 1, 1, true)).toBe(0);
  });
});
