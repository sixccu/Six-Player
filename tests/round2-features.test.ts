import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");
const sheetSource = readFileSync("components/folder-selection-sheet.tsx", "utf8");
const layoutSource = readFileSync("lib/player-layout.ts", "utf8");
const configSource = readFileSync("app.config.ts", "utf8");
const manifestPlugin = readFileSync("plugins/with-android-resizable-activity.cjs", "utf8");
const lyricsComponent = readFileSync("components/player-lyrics.tsx", "utf8");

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
    expect(playerSource).toContain("await openBackgroundPlaybackSettings();");
    expect(playerSource).toContain("currentTime={status?.currentTime ?? 0}");
    expect(playerSource).not.toContain("currentTime={displayedCurrentTime}");
  });

  it("renders visible loading feedback and karaoke fill without changing left alignment", () => {
    expect(lyricsComponent).toContain("getLyricKaraokeSegments");
    expect(lyricsComponent).toContain("Buscando letras no LRCLIB");
    expect(lyricsComponent).toContain('textAlign: "left"');
    // As cores do karaokê vivem em lib/lyrics-motion.ts: a parte cantada é
    // branca e a parte ainda por cantar fica em branco translúcido (0.62),
    // legível sobre o wallpaper colorido sem sumir.
    expect(lyricsComponent).toContain("LYRICS_KARAOKE_FILLED_COLOR : LYRICS_KARAOKE_WAITING_COLOR");
  });

  it("ships the +5 dB audio enhancement on the Media3 audio session", () => {
    const effectsSource = readFileSync("modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixAudioEffects.kt", "utf8");
    expect(effectsSource).toContain("LoudnessEnhancer");
    expect(effectsSource).toContain("setTargetGain(500)");
    expect(effectsSource).toContain("Equalizer");
  });
});
