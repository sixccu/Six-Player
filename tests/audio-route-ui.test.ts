import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");
const pluginSource = readFileSync("plugins/with-one-audio-metadata.cjs", "utf8");

describe("audio route and refinement safeguards", () => {
  it("uses native route events and pauses only after a connected route is removed", () => {
    expect(playerSource).toContain('DeviceEventEmitter.addListener("oneAudioRouteChanged"');
    expect(playerSource).toContain("if (!connected && wasConnected && statusRef.current.playing)");
    expect(playerSource).toContain("shouldPlayInBackground: true");
  });

  it("recognizes wired, Bluetooth, and USB headset outputs in the Android module", () => {
    expect(pluginSource).toContain("AudioDeviceInfo.TYPE_WIRED_HEADPHONES");
    expect(pluginSource).toContain("AudioDeviceInfo.TYPE_WIRED_HEADSET");
    expect(pluginSource).toContain("AudioDeviceInfo.TYPE_BLUETOOTH_A2DP");
    expect(pluginSource).toContain("AudioDeviceInfo.TYPE_BLUETOOTH_SCO");
    expect(pluginSource).toContain("AudioDeviceInfo.TYPE_USB_HEADSET");
    expect(pluginSource).toContain('"oneAudioRouteChanged"');
    expect(pluginSource).toContain("import android.media.AudioDeviceCallback");
    expect(pluginSource).toContain("private var audioDeviceCallback: AudioDeviceCallback? = null");
    expect(pluginSource).not.toContain("AudioManager.AudioDeviceCallback");
    expect(pluginSource).toContain("byte.toInt() and 0xff");
  });

  it("keeps the requested visual refinements in the main screen", () => {
    expect(playerSource).toContain("miniPlayer");
    expect(playerSource).toContain("const miniPlayerResponder = useMemo");
    expect(playerSource).toContain("if (offset < height * 0.5 || gesture.vy < -0.6) animatePlayerOpenRef.current();");
    expect(playerSource).toContain("styles.miniPlayerBar");
    // The player overlays the text and pause; only the detached mini cover stays above it.
    expect(playerSource).toContain('backgroundColor: "transparent", elevation: 0, shadowOpacity: 0, height: playerLayout.miniPlayerHeight');
    expect(playerSource).toContain("bottom: insets.bottom, left: 0, right: 0");
    expect(playerSource).toContain("miniPlayerCoverOverlayAnimatedStyle");
    expect(playerSource).toContain('{appWallpaper && <AppWallpaperLayer wallpaper={appWallpaper} onError={handleWallpaperRenderError} />}');
    expect(playerSource).not.toContain("appWallpaper && !isExpanded");
    expect(playerSource).toContain("playerLayer: { zIndex: 60, elevation: 9 }");
    expect(playerSource).toContain("styles.playerLayer, { elevation: 0, shadowOpacity: 0 }");
    expect(playerSource).toContain("miniPlayerCoverOverlay: { position: \"absolute\", zIndex: 70, elevation: 12");
    expect(playerSource).toContain('backgroundColor: "transparent", elevation: 0, shadowOpacity: 0, left: morphMiniX');
    expect(playerSource).toContain("miniPlayerCoverImage: { width: \"100%\", height: \"100%\" }");
    expect(playerSource).toContain("return { opacity: collapse >= 0.88 ? 1 : 0 }");
    expect(playerSource).not.toContain("miniPlayerBarAnimatedStyle");
    expect(playerSource).not.toContain("miniBarOffset");
    expect(playerSource).not.toContain('id: "player", title: "Player"');
    expect(playerSource).toContain("{...coverSwipeResponder.panHandlers}");
    expect(playerSource).not.toContain('accessibilityLabel="Recolher player"');
    expect(playerSource).toContain("backgroundColor: wallpaperTheme.accent");
    expect(playerSource).not.toContain("rgbaFromHex(wallpaperTheme.accent, 0.9)");
    expect(playerSource).toContain('artistLabel: { width: "100%"');
    expect(playerSource).toContain('playerTitleLine: { width: "100%"');
    expect(playerSource).toContain('backgroundColor: "#151515"');
  });
});
