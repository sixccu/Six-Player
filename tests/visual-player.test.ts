import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const ambientSource = readFileSync("components/ambient-lights.tsx", "utf8");
const nativeBackgroundSource = readFileSync("components/spicy-dynamic-background.tsx", "utf8");
const nativeViewSource = readFileSync("native/android/SpicyDynamicBackgroundView.kt", "utf8");
const kawarpSource = readFileSync("native/android/KawarpBackground.kt", "utf8");
const rendererSource = readFileSync("native/android/DynamicBackgroundRenderer.kt", "utf8");
const pluginSource = readFileSync("plugins/with-one-audio-metadata.cjs", "utf8");
const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");
const lyricsSource = readFileSync("components/player-lyrics.tsx", "utf8");

describe("player visual motion", () => {
  it("keeps ambient lights outside the expanded player", () => {
    expect(ambientSource).toContain("styles.ambientOne");
    expect(ambientSource).toContain("styles.ambientTwo");
    expect(ambientSource).not.toContain("styles.ambientThree");
    expect(playerSource).toContain("!isExpanded && <AmbientLights");
  });

  it("uses the original Spicy Android renderer behind the existing player", () => {
    expect(playerSource).toContain("<SpicyDynamicBackground");
    expect(playerSource).toContain("StyleSheet.absoluteFillObject");
    expect(playerSource).toContain('backgroundColor: "#000"');
    expect(playerSource).not.toContain("PlayerFluidBackground");
    expect(playerSource).not.toContain("fluidBaseColor");
    expect(nativeBackgroundSource).toContain('requireNativeComponent<NativeProps>(VIEW_NAME)');
    expect(nativeBackgroundSource).toContain('Platform.OS === "android"');
    expect(kawarpSource).toContain("RuntimeShader(KAWARP_FUSED_AGSL)");
    expect(kawarpSource).toContain('shader.setInputShader("texCur"');
    expect(kawarpSource).toContain('shader.setInputShader("texNext"');
    expect(rendererSource).toContain("ROTATION_SPEED");
    expect(rendererSource).toContain("StackBlur.blur");
    expect(pluginSource).toContain('"SpicyDynamicBackgroundManager.kt"');
    expect(pluginSource).toContain('"KawarpBackground.kt"');
  });

  it("exposes album preparation from the renderer's single companion object", () => {
    expect(kawarpSource.match(/companion object/g)).toHaveLength(1);
    expect(kawarpSource).toContain("fun prepareAlbum(source: Bitmap, blurPasses: Int = 8)");
    expect(nativeViewSource).toContain("KawarpBackground.prepareAlbum(decoded, blurPasses = 8)");
  });

  it("uses the current cover and stops rendering while the player is not visible", () => {
    expect(playerSource).toContain("coverUri={activeTrack?.coverUri ?? APP_LOGO_URI}");
    expect(playerSource).toContain('animationEnabled={isExpanded && appState === "active"}');
    expect(nativeViewSource).toContain("onWindowVisibilityChanged");
    expect(nativeViewSource).toContain("onVisibilityChanged");
    expect(nativeViewSource).toContain("stopFrameLoop()");
    expect(nativeViewSource).toContain("Executors.newSingleThreadExecutor");
    expect(nativeViewSource).toContain("prepareAlbum(decoded, blurPasses = 8)");
    expect(nativeViewSource).toContain("renderer.prepareImage(decoded, blurIntensity = 60)");
  });

  it("keeps touch-only playback, cover gestures, search, and landscape layout", () => {
    expect(playerSource).toContain("sourceTransitionQueueRef");
    expect(playerSource).toContain("const miniCoverSize = 36");
    expect(playerSource).toContain("const actualCoverSize = Math.min(playerCoverSize, coverLayout.width, coverLayout.height)");
    expect(playerSource).toContain("onLayout={(event) => setCoverLayout(event.nativeEvent.layout)}");
    expect(playerSource).toContain("onLayout={(event) => setLyricsHeaderLayout(event.nativeEvent.layout)}");
    expect(playerSource).toContain("const searchWidth = Math.min(250");
    expect(playerSource).toContain("miniPlayer");
    expect(playerSource).toContain("miniPlayerResponder");
    expect(playerSource).toContain("appleTransportRow");
    expect(playerSource).not.toContain("isLandscape = windowWidth > windowHeight");
    expect(playerSource).toContain("{...coverSwipeResponder.panHandlers}");
    expect(playerSource).toContain("onStartShouldSetPanResponder: () => true");
    expect(playerSource).toContain("Math.abs(gesture.dx) < 12 && Math.abs(gesture.dy) < 12");
    expect(playerSource).toContain("ignoreCoverTapUntilRef");
    expect(playerSource).toContain("lyricsSwipeResponder");
    expect(playerSource).not.toContain('accessibilityLabel="Recolher player"');
    expect(playerSource).not.toContain('name="keyboard-arrow-down"');
    expect(playerSource).not.toContain('name="lyrics"');
    expect(playerSource).not.toContain("playerBottomActions");
    expect(playerSource).toContain("styles.playerContentRowLandscape");
    expect(playerSource).toContain("styles.playerDetailsColumnLandscape");
    expect(playerSource).toContain('zIndex: showLyrics ? 1 : 5');
    expect(playerSource).toContain('alignSelf: "stretch", minHeight: 0, maxWidth: 520');
    expect(playerSource).toContain("top: insets.top + 4 - 48");
    expect(playerSource).toContain('justifyContent: "space-between", gap: 24, paddingHorizontal: 20');
    expect(playerSource).toContain("Image.prefetch");
    expect(playerSource).toContain("trackSwitchProgress");
    expect(playerSource).toContain("actionSheetEntrance");
    expect(playerSource).toContain("searchReveal");
    expect(playerSource).not.toContain("measureInWindow");
    expect(playerSource).toContain("bottom: 0");
    expect(playerSource).toContain("getCoverSwipeAction(gesture.dx, gesture.dy, gesture.vx, gesture.vy)");
    expect(playerSource).toContain("isHorizontalCoverSwipe");
    expect(playerSource).toContain('if (action === "show-lyrics") setShowLyrics(true)');
    expect(playerSource).toContain('if (action === "collapse-player")');
    expect(playerSource).not.toContain("playerDismissGesture");
    expect(playerSource).toContain("Math.min(compactAvailableWidth, Math.max(152");
    expect(playerSource).toContain("const lyricsProgressTop");
    expect(playerSource).toContain('accessibilityHint={showLyrics ? "Deslize para baixo para recolher o player." : "Deslize para cima para abrir as letras ou para baixo para recolher o player."}');
    expect(playerSource).toContain('else if (action === "collapse-player") collapsePlayer();');
    expect(playerSource).toContain('if (action === "next-track") skipRef.current(1, false);');
    expect(playerSource).toContain('if (action === "previous-track") skipRef.current(-1, false);');
    expect(playerSource).toContain("styles.timeRowLandscape");
    expect(playerSource).toContain("styles.timeTextLandscape");
    expect(lyricsSource).toContain("getActiveLyricIndex");
    expect(lyricsSource).toContain("compactLineButton");
    expect(lyricsSource).toContain("LRCLIB");
    expect(lyricsSource).toContain("Tentar novamente");
    expect(lyricsSource).not.toContain("ARQUIVO");
  });
});
