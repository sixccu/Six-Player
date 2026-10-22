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
const settingsSource = readFileSync("components/player-settings.tsx", "utf8");

describe("player visual motion", () => {
  it("keeps the smaller ambient lights mounted while the player moves", () => {
    expect(ambientSource).toContain("styles.ambientOne");
    expect(ambientSource).toContain("styles.ambientTwo");
    expect(ambientSource).not.toContain("styles.ambientThree");
    expect(ambientSource).toContain("width: 350, height: 350");
    expect(ambientSource).toContain("width: 320, height: 320");
    expect(playerSource).toContain('{!removeBalls && !ultraBatterySaver && <AmbientLights color={wallpaperTheme.accent} active={appState === "active"} />}');
    expect(playerSource).not.toContain('active={!isExpanded && appState === "active"}');
    expect(ambientSource).toContain("if (!active)");
    expect(ambientSource).toContain("driftAnimation.stop()");
    expect(playerSource).not.toContain("!isExpanded && <AmbientLights");
    // The player is an in-window layer (no Modal window that dims the lights).
    expect(playerSource).not.toContain("<Modal visible={isExpanded}");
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
    expect(playerSource).toContain('animationEnabled={isExpanded && appState === "active" && !ultraBatterySaver}');
    expect(nativeViewSource).toContain("onWindowVisibilityChanged");
    expect(nativeViewSource).toContain("onVisibilityChanged");
    expect(nativeViewSource).toContain("stopFrameLoop()");
    expect(nativeViewSource).toContain("Executors.newSingleThreadExecutor");
    expect(nativeViewSource).toContain("prepareAlbum(decoded, blurPasses = 8)");
    expect(nativeViewSource).toContain("renderer.prepareImage(decoded, blurIntensity = 60)");
  });

  it("positions transport controls responsively and prevents Android lyric glyph clipping", () => {
    expect(playerSource).toContain("styles.appleTransportRow, isLandscape && styles.desktopTransportRow");
    expect(playerSource).toContain("styles.playerBottomActions, isLandscape && styles.desktopBottomActions");
    expect(playerSource).toContain("styles.playerMetaBlock, { top: playerLayout.metaTop");
    // Lyrics and Playlist share one header that receives the shrinking cover.
    expect(playerSource).toContain("const panelMode = showLyrics || Boolean(playerListMode)");
    expect(playerSource).toContain("styles.playerPanelHeaderBar, { top: playerLayout.headerTop");
    expect(playerSource).not.toContain("setPlayerListHeaderLayout");
    expect(playerSource).toContain('playerBottomAction: { flex: 0, width: 42, height: 42');
    expect(playerSource).toContain('name="chat-bubble-outline"');
    expect(playerSource).toContain('name="reorder"');
    expect(playerSource).toContain('name="headphones"');
    expect(playerSource).toContain('applePlayButton: { width: 64, height: 64');
    expect(playerSource).toContain('gap: 24 }');
    expect(playerSource).toContain('width="10.5" height="34" rx="2" fill="#fff"');
    expect(lyricsSource).toContain("const maxScroll = Math.max(0, contentHeight.current - viewportHeight.current)");
    expect(lyricsSource).toContain("compactLines: { paddingTop: 0, paddingBottom: 24 }");
    expect(lyricsSource).toContain("lineCenter - viewportHeight.current / 2");
    expect(lyricsSource).toContain('isActive && { color: "#fff"');
    expect(lyricsSource).toContain("compactLineButton: { minHeight: 68");
    expect(lyricsSource).toContain("activeLineTranslateY");
    expect(lyricsSource).toContain("compactContainer: { paddingHorizontal: 12");
    expect(lyricsSource).toContain("includeFontPadding: false");
    expect(lyricsSource).toContain('textBreakStrategy="simple"');
    expect(lyricsSource).toContain("lineHeight: 32");
    expect(lyricsSource).toContain("lineHeight: 38");
  });
  it("keeps touch-only playback, cover gestures, search, and landscape layout", () => {
    expect(playerSource).toContain("sourceTransitionQueueRef");
    expect(playerSource).toContain("const coverMorphAnimatedStyle = useAnimatedStyle");
    expect(playerSource).toContain("const x = expandedX + (morphMiniX - expandedX) * collapse;");
    expect(playerSource).toContain("borderRadius: radius / scale");
    expect(playerSource).not.toContain("setCoverLayout");
    expect(playerSource).toContain("const searchWidth = Math.min(190");
    expect(playerSource).toContain("setSettingsOpen");
    expect(playerSource).toContain("!searchOpen && <Animated.View");
    expect(playerSource).toContain('width: 42');
    expect(playerSource).toContain('opacity: searchReveal.interpolate({ inputRange: [0, 1], outputRange: [1, 0] })');
    expect(playerSource).toContain("one.removeBalls.v1");
    expect(playerSource).toContain("one.ultraEconomy.v1");
    expect(playerSource).toContain("one.desktopMode.v1");
    expect(playerSource).toContain("ScreenOrientation.OrientationLock.LANDSCAPE");
    expect(playerSource).toContain("computeDesktopPlayerLayout");
    expect(playerSource).toContain("styles.desktopTrackInfo");
    expect(playerSource).toContain("styles.desktopProgressArea");
    expect(settingsSource).toContain('label="Modo desktop (paisagem)"');
    expect(settingsSource).toContain("https://www.instagram.com/onexxe?xtok=MWxjYjB2Z3lmYTE2MA==");
    expect(settingsSource).toContain("⚠️ O app está recebendo atualizações importantes.");
    expect(settingsSource).toContain("Versão {version}");
    expect(playerSource).toContain("updateInterval: 200");
    expect(playerSource).toContain("miniPlayer");
    expect(playerSource).not.toContain('id: "player", title: "Player"');
    expect(playerSource).toContain("styles.miniPlayerBar");
    expect(playerSource).toContain("miniPlayerContentAnimatedStyle");
    expect(playerSource).toContain("miniPlayerBarAnimatedStyle");
    expect(playerSource).toContain('backgroundColor: "rgba(255,255,255,0.07)"');
    expect(playerSource).toContain("const miniPlayerResponder = useMemo");
    expect(playerSource).toContain("if (offset < height * 0.5 || gesture.vy < -0.6) animatePlayerOpenRef.current();");
    expect(playerSource).toContain("appleTransportRow");
    expect(playerSource).toContain("const isLandscape = desktopMode && (playerFrame?.width ?? windowWidth) > (playerFrame?.height ?? windowHeight)");
    expect(playerSource).toContain("{...coverSwipeResponder.panHandlers}");
    expect(playerSource).toContain("playerBottomActions");
    expect(playerSource).toContain("playerListMode");
    expect(playerSource).toContain("{playerListMode && <Animated.View pointerEvents=\"auto\"");
    expect(playerSource).toContain("playerMusicPanel: { paddingTop: 4, paddingHorizontal: 12");
    expect(playerSource).not.toContain("lyricsSwipeResponder");
    expect(playerSource).not.toContain('accessibilityLabel="Recolher player"');
    expect(playerSource).toContain('name="keyboard-arrow-down"');
    expect(playerSource).toContain('name="chat-bubble-outline"');
    expect(playerSource).toContain("playerBottomActions");
    expect(playerSource).toContain('pointerEvents={isExpanded && !panelMode ? "auto" : "none"}');
    expect(playerSource).toContain("top: playerLayout.headerTop");
    expect(playerSource).toContain("Image.prefetch");
    expect(playerSource).not.toContain("trackSwitchProgress");
    expect(playerSource).toContain("const stateScale = 1 + (coverPlayScale.value - 1) * (1 - collapse) * (1 - panel);");
    expect(playerSource).toContain("visualPlaying ? 1 : 0.94");
    expect(playerSource).toContain("actionSheetEntrance");
    expect(playerSource).toContain("searchReveal");
    expect(playerSource).not.toContain("measureInWindow");
    expect(playerSource).toContain("bottom: 0");
    expect(playerSource).toContain("onMoveShouldSetPanResponderCapture: (_, gesture) => isExpandedRef.current && !isPlayerPanelTouch(touchStartYRef.current) && gesture.dy > 8");
    expect(playerSource).toContain("onStartShouldSetPanResponder: (event) => isExpandedRef.current && !isPlayerPanelTouch(event.nativeEvent.pageY)");
    expect(playerSource).toContain("playerDismissOffset.value = 0;");
    expect(playerSource).toContain("appleTransportButton: { width: 52, height: 64");
    expect(playerSource).not.toContain("playerDismissGesture");
    expect(playerSource).toContain("(isLandscape ? computeDesktopPlayerLayout : computePlayerLayout)({");
    expect(playerSource).toContain("const remainingTime = Math.max(0, progressDuration - displayedCurrentTime)");
    expect(playerSource).toContain("-{formatTime(remainingTime)}");
    expect(playerSource).not.toContain("const lyricsProgressTop");
    expect(lyricsSource).toContain("getActiveLyricIndex");
    expect(lyricsSource).toContain("compactLineButton");
    expect(lyricsSource).toContain("LRCLIB");
    expect(lyricsSource).toContain("Tentar novamente");
    expect(lyricsSource).not.toContain("ARQUIVO");
  });
});
