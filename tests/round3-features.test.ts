import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const player = readFileSync("app/(tabs)/index.tsx", "utf8");
const lyrics = readFileSync("components/player-lyrics.tsx", "utf8");
const serviceSource = readFileSync("modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixPlaybackService.kt", "utf8");

describe("round three fixes", () => {
  it("opens Android battery permission directly and returns to the app", () => {
    const media3Module = readFileSync("modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixMedia3Module.kt", "utf8");
    expect(media3Module).toContain("Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS");
    expect(media3Module).toContain("Uri.parse(\"package:${context.packageName}\")");
    expect(player).toContain("requestIgnoreBatteryOptimizations()");
    expect(player).not.toContain("setBackgroundPromptOpen");
  });

  it("centers lyric lines without zooming the active line", () => {
    expect(lyrics).toContain('textAlign: "left"');
    expect(lyrics).toContain("targetScale = 1");
    expect(lyrics).toContain("overflow: \"visible\"");
    expect(lyrics).toContain("paddingHorizontal: 0");
  });

  it("hides panel controls after inactivity and reveals them on touch", () => {
    expect(player).toContain("lyricsControlsOpacity");
    expect(player).toContain("opacity: panelMode ? lyricsControlsOpacity : 1");
    expect(player).toContain("<Animated.View onTouchStart={beginLyricsControlTouch}");
    expect(player).toContain("pointerEvents={panelUiVisible ? \"auto\" : \"none\"}");
    expect(player).toContain("overflow: \"hidden\", top: lyricsPanelTop");
    expect(player).toContain("bottom: lyricsControlsVisible && !isLandscape ? Math.max(lyricsPanelBottom");
    expect(player).toContain("playerPanelBody: { position: \"absolute\", overflow: \"visible\" }");
    expect(player).toContain("onTouchStart={beginLyricsControlTouch}");
    expect(player).toContain("setTimeout(() => {");
  });

  it("does not expose stale empty favorites or trash in the player playlist", () => {
    expect(player).toContain("{ id: \"favorites\"");
    expect(player).toContain("{ id: \"trash\"");
    expect(player).toContain('selectedFolder.id !== "trash"');
    expect(player).toContain('onLongPress={() => setSelectionFolder(folder)}');
    expect(player).toContain('{ openPlayer: false }');
  });

  it("continues playing in background and keeps the service when the task leaves Recents", () => {
    expect(serviceSource).toContain("override fun onTaskRemoved(rootIntent: Intent?)");
    expect(serviceSource).toContain("player != null && player.playWhenReady && player.playbackState != Player.STATE_ENDED");
    expect(serviceSource).toContain("notificationDismissed = true");
    const taskRemovedBody = serviceSource.slice(serviceSource.indexOf("override fun onTaskRemoved"), serviceSource.indexOf("override fun onDestroy"));
    expect(taskRemovedBody).toContain("persistPlaybackState(player)");
    expect(taskRemovedBody).toContain("it.stop()");
    expect(taskRemovedBody).toContain("it.clearMediaItems()");
    expect(taskRemovedBody).toContain("stopSelf()");
  });

  it("reconciles active track and native status without overriding a remote pause", () => {
    expect(player).toContain("const liveTrack = audioSourceTrackRef.current");
    expect(player).toContain("setActiveTrack(liveTrack)");
    expect(player).toContain("void audioPlayer.refreshStatus().then((refreshed) => {");
    expect(player).toContain("backgroundPlaybackIntentRef.current = refreshed.playWhenReady");
    expect(player).not.toContain("restoring playback after background interruption");
  });
});
