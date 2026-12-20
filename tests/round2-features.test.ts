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

  it("shows folder actions in a compact centered card in both orientations", () => {
    expect(sheetSource).toContain('animationType="fade"');
    expect(sheetSource).toContain('justifyContent: "center"');
    expect(sheetSource).toContain('Math.min(windowWidth - 32, 460 * dpiScale)');
    expect(sheetSource).toContain('borderRadius: 24');
    expect(sheetSource).not.toContain("sheetLandscape");
  });

  it("keeps transport controls above a fixed lyrics viewport when a panel is open", () => {
    expect(playerSource).toContain("lyricsPanelBottom");
    expect(playerSource).toContain("const lyricsPanelBottom = playerLayout.panelBottom;");
    expect(playerSource).toContain("geometria não depende da opacidade dos controles");
    expect(playerSource).not.toContain("lyricsPlaybackOverlay");
  });

  it("keeps generous gaps between time, transport and volume", () => {
    expect(layoutSource).toContain("PLAYER_PROGRESS_TO_TRANSPORT = 28");
    expect(layoutSource).toContain("PLAYER_TRANSPORT_TO_VOLUME = 30");
    expect(playerSource).not.toContain("Six equalizer");
    expect(playerSource).not.toContain("EQUALIZER_SYMBOL");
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
    expect(playerSource).toContain("currentTime={displayedCurrentTime}");
  });

  it("renders visible loading feedback and centered white active lyric", () => {
    expect(lyricsComponent).toContain("Buscando letras no LRCLIB");
    expect(lyricsComponent).toContain('textAlign: "left"');
    expect(lyricsComponent).toContain("O destaque é aplicado à linha central inteira");
    expect(lyricsComponent).toContain("function LyricText");
    expect(lyricsComponent).toContain("function lyricActiveColor(progress: number)");
    expect(lyricsComponent).toContain('syncedMode && index === activeIndex ? lyricActiveColor(progress) : "rgba(0,0,0,0.10)"');
    expect(lyricsComponent).toContain("revealAllLines ? (index === activeIndex ? 1 : 0.82)");
    expect(lyricsComponent).toContain("setRevealAllLines(true)");
    expect(lyricsComponent).toContain("getLyricsPastOpacity(secondsAfterLine)");
    expect(lyricsComponent).toContain('return "#fff";');
    expect(lyricsComponent).toContain("duration: targetOpacity === 1 ? 0 : 140");
  });

  it("allows the app to follow portrait and landscape orientation", () => {
    expect(configSource).toContain('orientation: "default"');
    expect(configSource).toContain("UIInterfaceOrientationLandscapeLeft");
    expect(configSource).toContain("UIInterfaceOrientationLandscapeRight");
  });

  it("ships the +5 dB audio enhancement on the Media3 audio session", () => {
    const effectsSource = readFileSync("modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixAudioEffects.kt", "utf8");
    expect(effectsSource).toContain("LoudnessEnhancer");
    expect(effectsSource).toContain("setTargetGain(500)");
    expect(effectsSource).toContain("Equalizer");
  });
});
