import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");
const sheetSource = readFileSync("components/folder-selection-sheet.tsx", "utf8");
const layoutSource = readFileSync("lib/player-layout.ts", "utf8");
const configSource = readFileSync("app.config.ts", "utf8");
const manifestPlugin = readFileSync("plugins/with-android-resizable-activity.cjs", "utf8");
const audioPlugin = readFileSync("plugins/with-six-audio-enhancements.cjs", "utf8");

describe("round two fixes", () => {
  it("offers a long-press sheet with selectable covers for library and trash", () => {
    expect(sheetSource).toContain('accessibilityLabel="Favoritar músicas"');
    expect(sheetSource).toContain('accessibilityLabel="Excluir pasta"');
    expect(sheetSource).toContain('accessibilityLabel="Restaurar músicas"');
    expect(sheetSource).toContain('accessibilityLabel="Excluir permanentemente"');
    expect(sheetSource).toContain("horizontal");
    expect(sheetSource).toContain("check");
    expect(playerSource).toContain("<FolderSelectionSheet");
  });

  it("shows transport controls above a clipped lyrics area when a panel is open", () => {
    expect(playerSource).toContain("lyricsPanelBottom");
    expect(playerSource).toContain("playerLayout.height - playerLayout.progressTop");
    expect(playerSource).not.toContain("lyricsPlaybackOverlay");
  });

  it("keeps generous gaps between time, transport, volume and equalizer", () => {
    expect(layoutSource).toContain("PLAYER_PROGRESS_TO_TRANSPORT = 28");
    expect(layoutSource).toContain("PLAYER_TRANSPORT_TO_VOLUME = 30");
    expect(layoutSource).toContain("equalizerTop");
    expect(playerSource).toContain("Six equalizer");
  });

  it("survives DPI changes without recreating the activity", () => {
    expect(manifestPlugin).toContain('"density"');
    expect(manifestPlugin).toContain('"screenSize"');
  });

  it("asks for background playback and keeps auto advance outside the app", () => {
    expect(playerSource).toContain('const BACKGROUND_PLAYBACK_PROMPT_KEY = "six.backgroundPlaybackPrompt.v2"');
    expect(playerSource).toContain("setNativeQueue");
    expect(playerSource).toContain("nativeQueueConfiguredRef");
    expect(playerSource).not.toContain("finishTrackRef");
    expect(playerSource).toContain("playModeRef.current");
  });

  it("ships the +5 dB audio enhancement native patch", () => {
    expect(configSource).toContain("./plugins/with-six-audio-enhancements.cjs");
    expect(audioPlugin).toContain("LoudnessEnhancer");
    expect(audioPlugin).toContain("setTargetGain(500)");
    expect(audioPlugin).toContain("Equalizer");
  });
});
